import type { Prisma, Role } from "@prisma/client";
import nodemailer from "nodemailer";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import { logger } from "../infra/logger.js";
import { decryptSecret, encryptSecret } from "../infra/secret-crypto.js";
import { BadGatewayError, UnprocessableError } from "../http/errors.js";
import { formatTicketNumber } from "../domain/sla.js";
import type { EmailSettingsInput } from "../http/schemas/email.js";

const EMAIL_SELECT = {
  id: true,
  companyName: true,
  smtpHost: true,
  smtpPort: true,
  smtpSecure: true,
  smtpUser: true,
  smtpPasswordEncrypted: true,
  smtpFromName: true,
  smtpFromEmail: true,
  smtpReplyTo: true,
  emailNotificationsEnabled: true,
  smtpLastTestAt: true,
  smtpLastTestOk: true,
  smtpLastTestError: true,
} satisfies Prisma.AppSettingsSelect;

type EmailSettingsRow = Prisma.AppSettingsGetPayload<{ select: typeof EMAIL_SELECT }>;

export interface EmailSettingsView {
  enabled: boolean;
  host: string;
  port: number;
  secure: "starttls" | "ssl" | "none";
  username: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  passwordConfigured: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
}

export interface EmailActor {
  id: string;
  role: Role;
}

const MAX_ATTEMPTS = 5;
const WORKER_INTERVAL_MS = 15_000;
const DEFAULT_PORT = 587;

function ensureSettings(): Promise<EmailSettingsRow> {
  return prisma.appSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, companyName: "SistemaTickets" },
    select: EMAIL_SELECT,
  });
}

function normalizeSecure(value: string | null): "starttls" | "ssl" | "none" {
  return value === "ssl" || value === "none" ? value : "starttls";
}

function toView(settings: EmailSettingsRow): EmailSettingsView {
  return {
    enabled: settings.emailNotificationsEnabled,
    host: settings.smtpHost ?? "",
    port: settings.smtpPort ?? DEFAULT_PORT,
    secure: normalizeSecure(settings.smtpSecure),
    username: settings.smtpUser ?? "",
    fromName: settings.smtpFromName ?? settings.companyName,
    fromEmail: settings.smtpFromEmail ?? "",
    replyTo: settings.smtpReplyTo ?? "",
    passwordConfigured: Boolean(settings.smtpPasswordEncrypted),
    lastTestAt: settings.smtpLastTestAt?.toISOString() ?? null,
    lastTestOk: settings.smtpLastTestOk,
    lastTestError: settings.smtpLastTestError,
  };
}

export async function getEmailSettings(): Promise<EmailSettingsView> {
  return toView(await ensureSettings());
}

export async function saveEmailSettings(input: EmailSettingsInput): Promise<EmailSettingsView> {
  const current = await ensureSettings();
  const password = input.password?.length ? input.password : null;
  const encryptedPassword = input.clearPassword
    ? null
    : password
      ? encryptSecret(password)
      : current.smtpPasswordEncrypted;

  if (input.enabled && input.username && !encryptedPassword) {
    throw new UnprocessableError("Enter the SMTP password before enabling notifications");
  }
  if (!input.username && encryptedPassword && !input.clearPassword) {
    throw new UnprocessableError("Enter the SMTP username or clear the saved password");
  }
  if (password && !input.username) {
    throw new UnprocessableError("Enter the SMTP username before setting a password");
  }
  if (input.enabled && !input.host) {
    throw new UnprocessableError("SMTP host is required");
  }
  if (input.enabled && !input.fromName) {
    throw new UnprocessableError("Sender name is required");
  }
  if (input.enabled && !input.fromEmail) {
    throw new UnprocessableError("Sender email is required");
  }

  const updated = await prisma.appSettings.update({
    where: { id: 1 },
    data: {
      emailNotificationsEnabled: input.enabled,
      smtpHost: input.host || null,
      smtpPort: input.port,
      smtpSecure: input.secure,
      smtpUser: input.username || null,
      smtpPasswordEncrypted: encryptedPassword,
      smtpFromName: input.fromName || null,
      smtpFromEmail: input.fromEmail || null,
      smtpReplyTo: input.replyTo || null,
      smtpLastTestAt: null,
      smtpLastTestOk: null,
      smtpLastTestError: null,
    },
    select: EMAIL_SELECT,
  });

  return toView(updated);
}

interface ConnectionSettings {
  host: string;
  port: number;
  secure: "starttls" | "ssl" | "none";
  user: string | null;
  password: string | null;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
}

async function getConnectionSettings(): Promise<ConnectionSettings> {
  const settings = await ensureSettings();
  if (!settings.smtpHost || !settings.smtpFromName || !settings.smtpFromEmail) {
    throw new UnprocessableError("Configure the SMTP server before sending email");
  }

  const password = decryptSecret(settings.smtpPasswordEncrypted);
  if (settings.smtpUser && !password) {
    throw new UnprocessableError("The SMTP password could not be decrypted; enter it again");
  }

  return {
    host: settings.smtpHost,
    port: settings.smtpPort ?? DEFAULT_PORT,
    secure: normalizeSecure(settings.smtpSecure),
    user: settings.smtpUser,
    password,
    fromName: settings.smtpFromName,
    fromEmail: settings.smtpFromEmail,
    replyTo: settings.smtpReplyTo,
  };
}

function fromAddress(connection: ConnectionSettings): string {
  const name = connection.fromName.replace(/["<>]/g, "").trim();
  return name ? `"${name}" <${connection.fromEmail}>` : connection.fromEmail;
}

function createTransport(connection: ConnectionSettings) {
  return nodemailer.createTransport({
    host: connection.host,
    port: connection.port,
    secure: connection.secure === "ssl",
    requireTLS: connection.secure === "starttls",
    ignoreTLS: connection.secure === "none",
    ...(connection.user
      ? { auth: { user: connection.user, pass: connection.password ?? "" } }
      : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, " ").slice(0, 500);
}

export async function sendTestEmail(to: string): Promise<{ messageId: string; to: string }> {
  try {
    const connection = await getConnectionSettings();
    const transporter = createTransport(connection);
    const info = await transporter.sendMail({
      from: fromAddress(connection),
      to,
      replyTo: connection.replyTo ?? undefined,
      subject: "SistemaTickets SMTP test",
      text: "Your SMTP settings are working. This test was sent from the admin settings page.",
      html: "<p>Your SMTP settings are working.</p><p>This test was sent from the admin settings page.</p>",
    });

    await prisma.appSettings.update({
      where: { id: 1 },
      data: { smtpLastTestAt: new Date(), smtpLastTestOk: true, smtpLastTestError: null },
    });

    return { messageId: info.messageId, to };
  } catch (error) {
    const message = safeErrorMessage(error);
    await prisma.appSettings
      .update({
        where: { id: 1 },
        data: { smtpLastTestAt: new Date(), smtpLastTestOk: false, smtpLastTestError: message },
      })
      .catch(() => undefined);
    throw new BadGatewayError(`SMTP test failed: ${message}`);
  }
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function enqueueEmail(message: EmailMessage): Promise<string | null> {
  const settings = await ensureSettings();
  if (!settings.emailNotificationsEnabled) return null;

  const row = await prisma.emailOutbox.create({
    data: message,
    select: { id: true },
  });
  return row.id;
}

export async function processEmailOutbox(limit = 10): Promise<number> {
  const settings = await ensureSettings();
  if (!settings.emailNotificationsEnabled) return 0;

  const rows = await prisma.emailOutbox.findMany({
    where: { status: "PENDING", nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  if (rows.length === 0) return 0;

  let connection: ConnectionSettings;
  try {
    connection = await getConnectionSettings();
  } catch (error) {
    logger.warn({ err: error }, "Email worker cannot connect; leaving messages pending");
    return 0;
  }

  const transporter = createTransport(connection);
  let sent = 0;

  for (const row of rows) {
    try {
      await transporter.sendMail({
        from: fromAddress(connection),
        to: row.to,
        replyTo: connection.replyTo ?? undefined,
        subject: row.subject,
        text: row.text,
        html: row.html,
      });
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: { status: "SENT", sentAt: new Date(), attempts: row.attempts + 1, lastError: null },
      });
      sent += 1;
    } catch (error) {
      const attempts = row.attempts + 1;
      const failed = attempts >= MAX_ATTEMPTS;
      await prisma.emailOutbox.update({
        where: { id: row.id },
        data: {
          attempts,
          status: failed ? "FAILED" : "PENDING",
          lastError: safeErrorMessage(error),
          nextAttemptAt: new Date(Date.now() + Math.min(2 ** attempts, 60) * 60_000),
        },
      });
      logger.warn({ err: error, outboxId: row.id, attempts }, "Email delivery failed");
    }
  }

  return sent;
}

let worker: NodeJS.Timeout | null = null;

export function startEmailWorker(): void {
  if (worker) return;
  const run = () => {
    void processEmailOutbox().catch((error) => {
      logger.error({ err: error }, "Email worker tick failed");
    });
  };
  run();
  worker = setInterval(run, WORKER_INTERVAL_MS);
  worker.unref();
}

export function stopEmailWorker(): void {
  if (!worker) return;
  clearInterval(worker);
  worker = null;
}

export function formatTicketEmailReference(number: number): string {
  return formatTicketNumber(number);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function ticketLink(ticketId: string): string {
  return `${config.appBaseUrl}/tickets/${ticketId}`;
}

function emailHtml(input: {
  companyName: string;
  greeting: string;
  paragraphs: string[];
  link: string;
  linkLabel: string;
}): string {
  return [
    `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;line-height:1.5">`,
    `<p>${escapeHtml(input.greeting)}</p>`,
    ...input.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    `<p><a href="${escapeHtml(input.link)}">${escapeHtml(input.linkLabel)}</a></p>`,
    `<p style="color:#64748b;font-size:12px">${escapeHtml(input.companyName)}</p>`,
    `</div>`,
  ].join("");
}

function emailText(input: {
  companyName: string;
  greeting: string;
  paragraphs: string[];
  link: string;
}): string {
  return [
    input.greeting,
    "",
    ...input.paragraphs,
    "",
    input.link,
    "",
    input.companyName,
  ].join("\n");
}

async function getBrandingName(): Promise<string> {
  return (await ensureSettings()).companyName;
}

async function getTicketForEmail(ticketId: string) {
  return prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      number: true,
      title: true,
      status: true,
      priority: true,
      createdById: true,
      assignedToId: true,
      createdBy: { select: { id: true, name: true, email: true, role: true, isActive: true } },
      assignedTo: { select: { id: true, name: true, email: true, role: true, isActive: true } },
    },
  });
}

export async function notifyTicketCreated(ticketId: string): Promise<void> {
  const ticket = await getTicketForEmail(ticketId);
  if (!ticket || ticket.createdBy.role !== "REQUESTER" || !ticket.createdBy.isActive) return;

  const companyName = await getBrandingName();
  const reference = formatTicketEmailReference(ticket.number);
  const link = ticketLink(ticket.id);
  const subject = `[${reference}] We received your ticket`;
  const paragraphs = [
    `Your ticket "${ticket.title}" has been received.`,
    "Our team will follow up as soon as possible.",
  ];

  await enqueueEmail({
    to: ticket.createdBy.email,
    subject,
    text: emailText({
      companyName,
      greeting: `Hello ${ticket.createdBy.name},`,
      paragraphs,
      link,
    }),
    html: emailHtml({
      companyName,
      greeting: `Hello ${ticket.createdBy.name},`,
      paragraphs,
      link,
      linkLabel: `Open ${reference}`,
    }),
  });
}

export async function notifyCommentAdded(
  ticketId: string,
  commentId: string,
  actor: EmailActor,
): Promise<void> {
  const [ticket, comment] = await Promise.all([
    getTicketForEmail(ticketId),
    prisma.comment.findUnique({
      where: { id: commentId },
      select: { body: true, author: { select: { id: true, name: true } } },
    }),
  ]);
  if (!ticket || !comment) return;

  const recipients = new Map<string, string>();
  if (ticket.createdBy.id !== actor.id && ticket.createdBy.isActive) {
    recipients.set(ticket.createdBy.id, ticket.createdBy.email);
  }
  if (ticket.assignedTo && ticket.assignedTo.id !== actor.id && ticket.assignedTo.isActive) {
    recipients.set(ticket.assignedTo.id, ticket.assignedTo.email);
  }

  // An unassigned requester comment should still reach the support team.
  if (actor.role === "REQUESTER" && !ticket.assignedToId) {
    const staff = await prisma.user.findMany({
      where: { isActive: true, role: { in: ["ADMIN", "AGENT"] }, id: { not: actor.id } },
      select: { id: true, email: true },
    });
    for (const user of staff) recipients.set(user.id, user.email);
  }

  if (recipients.size === 0) return;

  const companyName = await getBrandingName();
  const reference = formatTicketEmailReference(ticket.number);
  const link = ticketLink(ticket.id);
  const excerpt = comment.body.length > 500 ? `${comment.body.slice(0, 500)}…` : comment.body;
  const subject = `[${reference}] New comment on ${ticket.title}`;
  const paragraphs = [
    `${comment.author.name} wrote a new comment on ticket "${ticket.title}".`,
    excerpt,
    "Open the ticket to reply. Attachments, if any, remain protected in the system.",
  ];

  await Promise.all(
    [...recipients.values()].map((to) =>
      enqueueEmail({
        to,
        subject,
        text: emailText({ companyName, greeting: "Hello,", paragraphs, link }),
        html: emailHtml({
          companyName,
          greeting: "Hello,",
          paragraphs,
          link,
          linkLabel: `Open ${reference}`,
        }),
      }),
    ),
  );
}

export async function notifyTicketUpdated(
  ticketId: string,
  actor: EmailActor,
  changes: {
    status?: { from: string; to: string };
    assignedToId?: string | null;
  },
): Promise<void> {
  const ticket = await getTicketForEmail(ticketId);
  if (!ticket) return;

  const companyName = await getBrandingName();
  const reference = formatTicketEmailReference(ticket.number);
  const link = ticketLink(ticket.id);

  if (changes.status && actor.id !== ticket.createdBy.id && ticket.createdBy.isActive) {
    const subject = `[${reference}] Status updated: ${changes.status.to.replaceAll("_", " ")}`;
    const paragraphs = [
      `The status of ticket "${ticket.title}" changed from ${changes.status.from.replaceAll("_", " ")} to ${changes.status.to.replaceAll("_", " ")}.`,
    ];
    await enqueueEmail({
      to: ticket.createdBy.email,
      subject,
      text: emailText({
        companyName,
        greeting: `Hello ${ticket.createdBy.name},`,
        paragraphs,
        link,
      }),
      html: emailHtml({
        companyName,
        greeting: `Hello ${ticket.createdBy.name},`,
        paragraphs,
        link,
        linkLabel: `Open ${reference}`,
      }),
    });
  }

  if (
    changes.assignedToId &&
    ticket.assignedTo &&
    ticket.assignedTo.id !== actor.id &&
    ticket.assignedTo.isActive
  ) {
    const subject = `[${reference}] Assigned to you`;
    const paragraphs = [`Ticket "${ticket.title}" is now assigned to you.`];
    await enqueueEmail({
      to: ticket.assignedTo.email,
      subject,
      text: emailText({
        companyName,
        greeting: `Hello ${ticket.assignedTo.name},`,
        paragraphs,
        link,
      }),
      html: emailHtml({
        companyName,
        greeting: `Hello ${ticket.assignedTo.name},`,
        paragraphs,
        link,
        linkLabel: `Open ${reference}`,
      }),
    });
  }
}

export async function getEmailOutboxCount(): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([
    prisma.emailOutbox.count({ where: { status: "PENDING" } }),
    prisma.emailOutbox.count({ where: { status: "FAILED" } }),
  ]);
  return { pending, failed };
}
