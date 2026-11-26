export type Role = "ADMIN" | "AGENT" | "REQUESTER";
export type Status = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type Category = "HARDWARE" | "SOFTWARE" | "NETWORK" | "ACCESS" | "OTHER";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt?: string;
}

export interface ManagedUser extends User {
  isActive: boolean;
  createdAt: string;
}

export interface Branding {
  companyName: string;
  logoUrl: string | null;
  logoMime: string | null;
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface Ticket {
  id: string;
  number: number;
  reference: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  category: Category;
  dueAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: UserSummary;
  assignedTo: UserSummary | null;
}

export interface Comment {
  id: string;
  ticketId: string;
  body: string;
  createdAt: string;
  author: User;
}

export type ActivityAction =
  | "TICKET_CREATED"
  | "STATUS_CHANGED"
  | "PRIORITY_CHANGED"
  | "ASSIGNED"
  | "COMMENT_ADDED"
  | "TICKET_UPDATED";

export interface Activity {
  id: string;
  ticketId: string;
  action: ActivityAction;
  fromValue: string | null;
  toValue: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: User;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface TicketFilters {
  page?: number;
  pageSize?: number;
  status?: Status;
  priority?: Priority;
  category?: Category;
  assignedToId?: string;
  q?: string;
  sort?: "createdAt" | "updatedAt" | "dueAt" | "number";
  order?: "asc" | "desc";
}

export interface CreateTicketInput {
  title: string;
  description: string;
  priority: Priority;
  category: Category;
}

export interface UpdateTicketInput {
  status?: Status;
  priority?: Priority;
  assignedToId?: string | null;
  title?: string;
  description?: string;
  category?: Category;
}

export interface Stats {
  total: number;
  byStatus: Record<Status, number>;
  overdue: number;
  avgResolutionHours: number | null;
}
