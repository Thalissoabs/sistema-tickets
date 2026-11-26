import type {
  Activity,
  Attachment,
  Branding,
  Comment,
  CreateTicketInput,
  EmailSettings,
  EmailSettingsInput,
  LoginResult,
  ManagedUser,
  MfaSetup,
  MfaStatus,
  Paginated,
  Role,
  Stats,
  Ticket,
  TicketFilters,
  UpdateTicketInput,
  User,
} from "../types";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001/api/v1";

let accessToken: string | null = null;
let refreshPromise: Promise<User | null> | null = null;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    return new ApiError(
      response.status,
      body.error?.code ?? "UNKNOWN",
      body.error?.message ?? `Request failed with ${response.status}`,
      body.error?.details,
    );
  } catch {
    return new ApiError(response.status, "UNKNOWN", `Request failed with ${response.status}`);
  }
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (init.body && !isFormData) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && retry && !path.startsWith("/auth/")) {
    const user = await refreshSession();
    if (user) return request<T>(path, init, false);
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const data = await request<{
    accessToken?: string;
    user?: User;
    mfaRequired?: boolean;
    challengeToken?: string;
  }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, false);

  if (data.mfaRequired && data.challengeToken) {
    return { mfaRequired: true, challengeToken: data.challengeToken };
  }
  if (!data.accessToken || !data.user) {
    throw new ApiError(500, "INVALID_LOGIN_RESPONSE", "The server returned an invalid login response");
  }
  accessToken = data.accessToken;
  return { mfaRequired: false, user: data.user };
}

export async function verifyMfa(challengeToken: string, code: string): Promise<User> {
  const data = await request<{ accessToken: string; user: User }>(
    "/auth/mfa/verify",
    { method: "POST", body: JSON.stringify({ challengeToken, code }) },
    false,
  );
  accessToken = data.accessToken;
  return data.user;
}

export async function getMe(): Promise<User> {
  const data = await request<{ user: User }>("/auth/me");
  return data.user;
}

export async function getMfaStatus(): Promise<MfaStatus> {
  const data = await request<{ mfa: MfaStatus }>("/auth/mfa");
  return data.mfa;
}

export async function setupMfa(): Promise<MfaSetup> {
  return request<MfaSetup>("/auth/mfa/setup", { method: "POST" });
}

export async function enableMfa(secret: string, code: string): Promise<string[]> {
  const data = await request<{ recoveryCodes: string[] }>("/auth/mfa/enable", {
    method: "POST",
    body: JSON.stringify({ secret, code }),
  });
  return data.recoveryCodes;
}

export async function disableMfa(password: string, code: string): Promise<void> {
  await request<void>("/auth/mfa/disable", {
    method: "POST",
    body: JSON.stringify({ password, code }),
  });
}

export async function regenerateRecoveryCodes(
  password: string,
  code: string,
): Promise<string[]> {
  const data = await request<{ recoveryCodes: string[] }>("/auth/mfa/recovery-codes", {
    method: "POST",
    body: JSON.stringify({ password, code }),
  });
  return data.recoveryCodes;
}

export async function requestPasswordReset(email: string, locale?: "en" | "pt-BR"): Promise<string> {
  const data = await request<{ message: string }>(
    "/auth/password-reset/request",
    { method: "POST", body: JSON.stringify({ email, ...(locale ? { locale } : {}) }) },
    false,
  );
  return data.message;
}

export async function updateMyLocale(locale: "en" | "pt-BR"): Promise<User> {
  const data = await request<{ user: User }>("/auth/me/locale", {
    method: "PATCH",
    body: JSON.stringify({ locale }),
  });
  return data.user;
}

export async function resetPassword(token: string, password: string): Promise<string> {
  const data = await request<{ message: string }>(
    "/auth/password-reset/confirm",
    { method: "POST", body: JSON.stringify({ token, password }) },
    false,
  );
  return data.message;
}

export async function requestEmailChange(newEmail: string, currentPassword: string): Promise<void> {
  await request<{ message: string }>("/auth/email-change/request", {
    method: "POST",
    body: JSON.stringify({ newEmail, currentPassword }),
  });
}

export async function confirmEmailChange(token: string): Promise<User> {
  const data = await request<{ user: User; message: string }>(
    "/auth/email-change/confirm",
    { method: "POST", body: JSON.stringify({ token }) },
    false,
  );
  setAccessToken(null);
  return data.user;
}

export async function refreshSession(): Promise<User | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const data = (await response.json()) as { accessToken: string; user: User };
      accessToken = data.accessToken;
      return data.user;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function logout(): Promise<void> {
  try {
    await request<void>("/auth/logout", { method: "POST" }, false);
  } finally {
    accessToken = null;
  }
}

export async function listTickets(filters: TicketFilters = {}): Promise<Paginated<Ticket>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  return request<Paginated<Ticket>>(`/tickets${query ? `?${query}` : ""}`);
}

export async function getTicket(id: string): Promise<Ticket> {
  const data = await request<{ ticket: Ticket }>(`/tickets/${id}`);
  return data.ticket;
}

export async function createTicket(input: CreateTicketInput): Promise<Ticket> {
  const data = await request<{ ticket: Ticket }>("/tickets", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.ticket;
}

export async function updateTicket(id: string, input: UpdateTicketInput): Promise<Ticket> {
  const data = await request<{ ticket: Ticket }>(`/tickets/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data.ticket;
}

export async function listComments(ticketId: string): Promise<Comment[]> {
  const data = await request<{ comments: Comment[] }>(`/tickets/${ticketId}/comments`);
  return data.comments;
}

export async function addComment(ticketId: string, body: string): Promise<Comment> {
  const data = await request<{ comment: Comment }>(`/tickets/${ticketId}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return data.comment;
}

export async function listActivity(ticketId: string): Promise<Activity[]> {
  const data = await request<{ activities: Activity[] }>(`/tickets/${ticketId}/activity`);
  return data.activities;
}

export async function uploadAttachments(
  ticketId: string,
  files: File[],
  commentId?: string,
): Promise<Attachment[]> {
  const formData = new FormData();
  for (const file of files) formData.append("files", file);
  if (commentId) formData.append("commentId", commentId);

  const data = await request<{ attachments: Attachment[] }>(`/tickets/${ticketId}/attachments`, {
    method: "POST",
    body: formData,
  });
  return data.attachments;
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const data = await request<{ email: EmailSettings }>("/email");
  return data.email;
}

export async function updateEmailSettings(input: EmailSettingsInput): Promise<EmailSettings> {
  const data = await request<{ email: EmailSettings }>("/email", {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return data.email;
}

export async function sendTestEmail(): Promise<{ messageId: string; to: string }> {
  return request<{ message: string; messageId: string; to: string }>("/email/test", {
    method: "POST",
  });
}

export async function listAssignableUsers(): Promise<User[]> {
  const data = await request<{ users: User[] }>("/users");
  return data.users.filter((user) => user.role === "AGENT" || user.role === "ADMIN");
}

export async function getStats(): Promise<Stats> {
  const data = await request<{ stats: Stats }>("/tickets/stats");
  return data.stats;
}

export function apiAssetUrl(path: string): string {
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}

function mapBranding(branding: Branding): Branding {
  return {
    ...branding,
    logoUrl: branding.logoUrl ? apiAssetUrl(branding.logoUrl) : null,
  };
}

export async function getBranding(): Promise<Branding> {
  const data = await request<{ branding: Branding }>("/branding");
  return mapBranding(data.branding);
}

export async function updateBranding(formData: FormData): Promise<Branding> {
  const data = await request<{ branding: Branding }>("/branding", {
    method: "PUT",
    body: formData,
  });
  return mapBranding(data.branding);
}

export async function removeBrandingLogo(): Promise<Branding> {
  const data = await request<{ branding: Branding }>("/branding/logo", { method: "DELETE" });
  return mapBranding(data.branding);
}

export async function listUsers(includeInactive = false): Promise<ManagedUser[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await request<{ users: ManagedUser[] }>(`/users${query}`);
  return data.users;
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
}): Promise<User> {
  const data = await request<{ user: User }>("/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function updateUser(
  id: string,
  input: { name?: string; role?: Role; isActive?: boolean },
): Promise<ManagedUser> {
  const data = await request<{ user: ManagedUser }>(`/users/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return data.user;
}

export async function resetUserPassword(id: string, password: string): Promise<void> {
  await request<void>(`/users/${id}/password`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}
