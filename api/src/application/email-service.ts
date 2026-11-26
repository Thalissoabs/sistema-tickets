import type { Prisma, Role } from "@prisma/client";
import nodemailer from "nodemailer";
import { prisma } from "../infra/db.js";
import { config } from "../infra/config.js";
import { logger } from "../infra/logger.js";
import { decryptSecret, encryptSecret } from "../infra/secret-crypto.js";
import { BadGatewayError, UnprocessableError } from "../http/errors.js";
import { formatTicketNumber } from "../domain/sla.js";
import { normalizeLocale, type SupportedLocale } from "../domain/locale.js";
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

/**
 * Returns SMTP settings without ever exposing the stored password.
 */
export async function getEmailSettings(): Promise<EmailSettingsView> {
  return toView(await ensureSettings());
}

/**
 * Validates SMTP consistency, encrypts a new password and clears test status.
 */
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

/**
 * Sends a synchronous test email for an admin and records the result.
 */
export async function sendTestEmail(to: string, locale: string = "en"): Promise<{ messageId: string; to: string }> {
  try {
    const connection = await getConnectionSettings();
    const copy = emailCopy(locale);
    const transporter = createTransport(connection);
    const info = await transporter.sendMail({
      from: fromAddress(connection),
      to,
      replyTo: connection.replyTo ?? undefined,
      subject: copy.testSubject,
      text: copy.testText,
      html: copy.testHtml,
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

/**
 * Persists a notification in the outbox before any network delivery.
 */
export async function enqueueEmail(
  message: EmailMessage,
  options: { transactional?: boolean } = {},
): Promise<string | null> {
  const settings = await ensureSettings();
  // Transactional mail (password reset) is still delivered when ticket
  // notifications are switched off, provided SMTP is configured.
  if (!options.transactional && !settings.emailNotificationsEnabled) return null;
  if (!settings.smtpHost || !settings.smtpFromName || !settings.smtpFromEmail) return null;

  const row = await prisma.emailOutbox.create({
    data: message,
    select: { id: true },
  });
  return row.id;
}

/**
 * Claims due rows, sends them and schedules retries with bounded attempts.
 */
export async function processEmailOutbox(limit = 10): Promise<number> {
  await ensureSettings();

  // This is a small, single-worker queue: rows are selected PENDING, sent and
  // updated individually. A crash after send but before the status update can
  // duplicate a message, which is preferable to silently losing a reset link.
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

/**
 * Starts the single in-process worker; safe to call once at boot.
 */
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

/**
 * Stops the worker timer so shutdown can close cleanly.
 */
export function stopEmailWorker(): void {
  if (!worker) return;
  clearInterval(worker);
  worker = null;
}

/**
 * Formats a ticket reference for email subjects and bodies.
 */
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
      createdBy: { select: { id: true, name: true, email: true, role: true, isActive: true, locale: true } },
      assignedTo: { select: { id: true, name: true, email: true, role: true, isActive: true, locale: true } },
    },
  });
}

interface EmailCopy {
  hello: (name: string) => string;
  helloGeneric: string;
  openReference: (reference: string) => string;
  ticketReceivedSubject: (reference: string) => string;
  ticketReceivedParagraphs: (title: string) => string[];
  commentSubject: (reference: string, title: string) => string;
  commentParagraphs: (author: string, title: string, excerpt: string) => string[];
  statusSubject: (reference: string, status: string) => string;
  statusParagraphs: (title: string, from: string, to: string) => string[];
  assignedSubject: (reference: string) => string;
  assignedParagraphs: (title: string) => string[];
  statusLabel: (status: string) => string;
  resetSubject: (companyName: string) => string;
  resetParagraphs: string[];
  resetLinkLabel: string;
  emailChangeSubject: (companyName: string) => string;
  emailChangeParagraphs: string[];
  emailChangeLinkLabel: string;
  emailChangeNoticeSubject: (companyName: string) => string;
  emailChangeNoticeParagraphs: (newEmail: string) => string[];
  openApp: string;
  testSubject: string;
  testText: string;
  testHtml: string;
}

function emailCopy(locale: string): EmailCopy {
  const pt = normalizeLocale(locale) === "pt-BR";
  if (pt) {
    return {
      hello: (name) => `Olá ${name},`,
      helloGeneric: "Olá,",
      openReference: (reference) => `Abrir ${reference}`,
      ticketReceivedSubject: (reference) => `[${reference}] Recebemos seu chamado`,
      ticketReceivedParagraphs: (title) => [
        `Seu chamado "${title}" foi recebido.`,
        "Nossa equipe entrará em contato o quanto antes.",
      ],
      commentSubject: (reference, title) => `[${reference}] Novo comentário em ${title}`,
      commentParagraphs: (author, title, excerpt) => [
        `${author} escreveu um novo comentário no chamado "${title}".`,
        excerpt,
        "Abra o chamado para responder. Anexos, se houver, continuam protegidos no sistema.",
      ],
      statusSubject: (reference, status) => `[${reference}] Status atualizado: ${status}`,
      statusParagraphs: (title, from, to) => [
        `O status do chamado "${title}" mudou de ${from} para ${to}.`,
      ],
      assignedSubject: (reference) => `[${reference}] Chamado atribuído a você`,
      assignedParagraphs: (title) => [`O chamado "${title}" agora está atribuído a você.`],
      statusLabel: (status) =>
        ({ OPEN: "Aberto", IN_PROGRESS: "Em andamento", RESOLVED: "Resolvido", CLOSED: "Fechado" })[
          status
        ] ?? status,
      resetSubject: (companyName) => `Redefina sua senha do ${companyName}`,
      resetParagraphs: [
        "Recebemos uma solicitação para redefinir sua senha.",
        "Este link expira em 30 minutos e pode ser usado uma vez.",
        "Se você não solicitou isso, ignore esta mensagem. Sua senha não será alterada.",
      ],
      resetLinkLabel: "Escolher uma nova senha",
      emailChangeSubject: (companyName) => `Confirme seu novo e-mail do ${companyName}`,
      emailChangeParagraphs: [
        "Recebemos uma solicitação para alterar o e-mail da sua conta.",
        "Este link expira em 30 minutos e pode ser usado uma vez.",
        "Se você não solicitou isso, ignore esta mensagem. Seu e-mail atual não será alterado.",
      ],
      emailChangeLinkLabel: "Confirmar novo e-mail",
      emailChangeNoticeSubject: (companyName) => `Seu e-mail do ${companyName} foi alterado`,
      emailChangeNoticeParagraphs: (newEmail) => [
        `O e-mail da sua conta foi alterado para ${newEmail}.`,
        "Se você não reconhece esta alteração, entre em contato com o suporte imediatamente.",
      ],
      openApp: "Abrir o SistemaTickets",
      testSubject: "Teste SMTP do SistemaTickets",
      testText: "Suas configurações SMTP estão funcionando. Este teste foi enviado pela página de configurações do administrador.",
      testHtml: "<p>Suas configurações SMTP estão funcionando.</p><p>Este teste foi enviado pela página de configurações do administrador.</p>",
    };
  }

  return {
    hello: (name) => `Hello ${name},`,
    helloGeneric: "Hello,",
    openReference: (reference) => `Open ${reference}`,
    ticketReceivedSubject: (reference) => `[${reference}] We received your ticket`,
    ticketReceivedParagraphs: (title) => [
      `Your ticket "${title}" has been received.`,
      "Our team will follow up as soon as possible.",
    ],
    commentSubject: (reference, title) => `[${reference}] New comment on ${title}`,
    commentParagraphs: (author, title, excerpt) => [
      `${author} wrote a new comment on ticket "${title}".`,
      excerpt,
      "Open the ticket to reply. Attachments, if any, remain protected in the system.",
    ],
    statusSubject: (reference, status) => `[${reference}] Status updated: ${status}`,
    statusParagraphs: (title, from, to) => [
      `The status of ticket "${title}" changed from ${from} to ${to}.`,
    ],
    assignedSubject: (reference) => `[${reference}] Assigned to you`,
    assignedParagraphs: (title) => [`Ticket "${title}" is now assigned to you.`],
    statusLabel: (status) =>
      ({ OPEN: "Open", IN_PROGRESS: "In progress", RESOLVED: "Resolved", CLOSED: "Closed" })[
        status
      ] ?? status,
    resetSubject: (companyName) => `Reset your ${companyName} password`,
    resetParagraphs: [
      "We received a request to reset your password.",
      "This link expires in 30 minutes and can be used once.",
      "If you did not request this, you can ignore this message. Your password will not change.",
    ],
    resetLinkLabel: "Choose a new password",
    emailChangeSubject: (companyName) => `Confirm your new ${companyName} email`,
    emailChangeParagraphs: [
      "We received a request to change the email address on your account.",
      "This link expires in 30 minutes and can be used once.",
      "If you did not request this, ignore this message. Your current email will not change.",
    ],
    emailChangeLinkLabel: "Confirm new email",
    emailChangeNoticeSubject: (companyName) => `Your ${companyName} email was changed`,
    emailChangeNoticeParagraphs: (newEmail) => [
      `The email address on your account was changed to ${newEmail}.`,
      "If you do not recognize this change, contact support immediately.",
    ],
    openApp: "Open SistemaTickets",
    testSubject: "SistemaTickets SMTP test",
    testText: "Your SMTP settings are working. This test was sent from the admin settings page.",
    testHtml: "<p>Your SMTP settings are working.</p><p>This test was sent from the admin settings page.</p>",
  };
}

/**
 * Queues a localized reset link using the recipient locale.
 */
export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  token: string;
  locale?: SupportedLocale;
}): Promise<boolean> {
  const companyName = await getBrandingName();
  const copy = emailCopy(input.locale ?? "en");
  const link = `${config.appBaseUrl}/reset-password?token=${encodeURIComponent(input.token)}`;
  const subject = copy.resetSubject(companyName);
  const paragraphs = copy.resetParagraphs;

  const outboxId = await enqueueEmail(
    {
      to: input.to,
      subject,
      text: emailText({ companyName, greeting: copy.hello(input.name), paragraphs, link }),
      html: emailHtml({
        companyName,
        greeting: copy.hello(input.name),
        paragraphs,
        link,
        linkLabel: copy.resetLinkLabel,
      }),
    },
    { transactional: true },
  );

  return outboxId !== null;
}

/**
 * Queues the verification link to the new address only.
 */
export async function sendEmailChangeVerification(input: {
  to: string;
  name: string;
  token: string;
  locale?: SupportedLocale;
}): Promise<boolean> {
  const companyName = await getBrandingName();
  const copy = emailCopy(input.locale ?? "en");
  const link = `${config.appBaseUrl}/confirm-email?token=${encodeURIComponent(input.token)}`;
  const subject = copy.emailChangeSubject(companyName);
  const paragraphs = copy.emailChangeParagraphs;

  const outboxId = await enqueueEmail(
    {
      to: input.to,
      subject,
      text: emailText({ companyName, greeting: copy.hello(input.name), paragraphs, link }),
      html: emailHtml({
        companyName,
        greeting: copy.hello(input.name),
        paragraphs,
        link,
        linkLabel: copy.emailChangeLinkLabel,
      }),
    },
    { transactional: true },
  );

  return outboxId !== null;
}

/**
 * Queues a post-change alert to the old address after commit.
 */
export async function sendEmailChangeNotice(input: {
  to: string;
  name: string;
  newEmail: string;
  locale?: SupportedLocale;
}): Promise<boolean> {
  const companyName = await getBrandingName();
  const copy = emailCopy(input.locale ?? "en");
  const link = `${config.appBaseUrl}/login`;
  const subject = copy.emailChangeNoticeSubject(companyName);
  const paragraphs = copy.emailChangeNoticeParagraphs(input.newEmail);

  const outboxId = await enqueueEmail(
    {
      to: input.to,
      subject,
      text: emailText({ companyName, greeting: copy.hello(input.name), paragraphs, link }),
      html: emailHtml({
        companyName,
        greeting: copy.hello(input.name),
        paragraphs,
        link,
        linkLabel: copy.openApp,
      }),
    },
    { transactional: true },
  );

  return outboxId !== null;
}

/**
 * Queues ticket-created notifications according to the recipient role.
 */
export async function notifyTicketCreated(ticketId: string): Promise<void> {
  const ticket = await getTicketForEmail(ticketId);
  if (!ticket || ticket.createdBy.role !== "REQUESTER" || !ticket.createdBy.isActive) return;

  const companyName = await getBrandingName();
  const copy = emailCopy(ticket.createdBy.locale);
  const reference = formatTicketEmailReference(ticket.number);
  const link = ticketLink(ticket.id);
  const subject = copy.ticketReceivedSubject(reference);
  const paragraphs = copy.ticketReceivedParagraphs(ticket.title);

  await enqueueEmail({
    to: ticket.createdBy.email,
    subject,
    text: emailText({
      companyName,
      greeting: copy.hello(ticket.createdBy.name),
      paragraphs,
      link,
    }),
    html: emailHtml({
      companyName,
      greeting: copy.hello(ticket.createdBy.name),
      paragraphs,
      link,
      linkLabel: copy.openReference(reference),
    }),
  });
}

/**
 * Queues comment notifications without blocking the comment transaction.
 */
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

  const recipients = new Map<string, { email: string; locale: string }>();
  if (ticket.createdBy.id !== actor.id && ticket.createdBy.isActive) {
    recipients.set(ticket.createdBy.id, { email: ticket.createdBy.email, locale: ticket.createdBy.locale });
  }
  if (ticket.assignedTo && ticket.assignedTo.id !== actor.id && ticket.assignedTo.isActive) {
    recipients.set(ticket.assignedTo.id, { email: ticket.assignedTo.email, locale: ticket.assignedTo.locale });
  }

  // An unassigned requester comment should still reach the support team.
  if (actor.role === "REQUESTER" && !ticket.assignedToId) {
    const staff = await prisma.user.findMany({
      where: { isActive: true, role: { in: ["ADMIN", "AGENT"] }, id: { not: actor.id } },
      select: { id: true, email: true, locale: true },
    });
    for (const user of staff) recipients.set(user.id, { email: user.email, locale: user.locale });
  }

  if (recipients.size === 0) return;

  const companyName = await getBrandingName();
  const reference = formatTicketEmailReference(ticket.number);
  const link = ticketLink(ticket.id);
  const excerpt = comment.body.length > 500 ? `${comment.body.slice(0, 500)}…` : comment.body;

  await Promise.all(
    [...recipients.values()].map((recipient) => {
      const copy = emailCopy(recipient.locale);
      return enqueueEmail({
        to: recipient.email,
        subject: copy.commentSubject(reference, ticket.title),
        text: emailText({
          companyName,
          greeting: copy.helloGeneric,
          paragraphs: copy.commentParagraphs(comment.author.name, ticket.title, excerpt),
          link,
        }),
        html: emailHtml({
          companyName,
          greeting: copy.helloGeneric,
          paragraphs: copy.commentParagraphs(comment.author.name, ticket.title, excerpt),
          link,
          linkLabel: copy.openReference(reference),
        }),
      });
    }),
  );
}

/**
 * Queues status/assignment notifications after a ticket update.
 */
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
    const copy = emailCopy(ticket.createdBy.locale);
    const from = copy.statusLabel(changes.status.from);
    const to = copy.statusLabel(changes.status.to);
    await enqueueEmail({
      to: ticket.createdBy.email,
      subject: copy.statusSubject(reference, to),
      text: emailText({
        companyName,
        greeting: copy.hello(ticket.createdBy.name),
        paragraphs: copy.statusParagraphs(ticket.title, from, to),
        link,
      }),
      html: emailHtml({
        companyName,
        greeting: copy.hello(ticket.createdBy.name),
        paragraphs: copy.statusParagraphs(ticket.title, from, to),
        link,
        linkLabel: copy.openReference(reference),
      }),
    });
  }

  if (
    changes.assignedToId &&
    ticket.assignedTo &&
    ticket.assignedTo.id !== actor.id &&
    ticket.assignedTo.isActive
  ) {
    const copy = emailCopy(ticket.assignedTo.locale);
    await enqueueEmail({
      to: ticket.assignedTo.email,
      subject: copy.assignedSubject(reference),
      text: emailText({
        companyName,
        greeting: copy.hello(ticket.assignedTo.name),
        paragraphs: copy.assignedParagraphs(ticket.title),
        link,
      }),
      html: emailHtml({
        companyName,
        greeting: copy.hello(ticket.assignedTo.name),
        paragraphs: copy.assignedParagraphs(ticket.title),
        link,
        linkLabel: copy.openReference(reference),
      }),
    });
  }
}

/**
 * Returns pending/failed counters for the admin email screen.
 */
export async function getEmailOutboxCount(): Promise<{ pending: number; failed: number }> {
  const [pending, failed] = await Promise.all([
    prisma.emailOutbox.count({ where: { status: "PENDING" } }),
    prisma.emailOutbox.count({ where: { status: "FAILED" } }),
  ]);
  return { pending, failed };
}
