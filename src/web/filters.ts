import type { TriageRecord } from "@/core/schemas.js";
export type DashboardTicket = Pick<
  TriageRecord,
  | "ticket_id"
  | "created_at"
  | "store_name"
  | "platform"
  | "assigned_agent"
  | "sanitized_message"
  | "error_shown"
  | "issueTypes"
  | "whoActs"
  | "redactions_applied"
>;
export type DashboardRole =
  | "Team Lead"
  | "Agent A"
  | "Agent B"
  | "Agent C"
  | "Agent D";
const issueLabels: Record<string, string> = {
  store_disconnected: "Store disconnected",
  supplier_removed: "Supplier removed",
  variant_limit: "Variant limit",
  plan_limit: "Plan limit",
  platform_bug: "Platform bug",
  not_tech_billing: "Billing question",
  unclear_needs_info: "Needs more info",
};
export function issueLabel(value: string): string {
  return issueLabels[value] ?? value.replaceAll("_", " ");
}
export function ownerLabel(value: string): string {
  return value === "billing_team"
    ? "Billing team"
    : value.charAt(0).toUpperCase() + value.slice(1);
}
export type TicketFilters = {
  search: string;
  issueType: string;
  whoActs: string;
  redactedOnly?: boolean;
};
export function visibleTickets<T extends DashboardTicket>(
  tickets: T[],
  role: DashboardRole,
  filters: TicketFilters,
): T[] {
  const query = filters.search.trim().toLowerCase();
  return ticketsForRole(tickets, role).filter(
    (ticket) =>
      (!query ||
        [
          ticket.ticket_id,
          ticket.store_name,
          ticket.sanitized_message,
          ticket.error_shown ?? "",
        ].some((value) => value.toLowerCase().includes(query))) &&
      (!filters.issueType || ticket.issueTypes.includes(filters.issueType)) &&
      (!filters.whoActs || ticket.whoActs === filters.whoActs) &&
      (!filters.redactedOnly || ticket.redactions_applied.length > 0),
  );
}
export function ticketsForRole<T extends DashboardTicket>(
  tickets: T[],
  role: DashboardRole,
): T[] {
  return role === "Team Lead"
    ? tickets
    : tickets.filter((ticket) => ticket.assigned_agent === role);
}
export function dashboardKpis(tickets: DashboardTicket[]) {
  return {
    total: tickets.length,
    customer: tickets.filter((t) => t.whoActs === "customer").length,
    agent: tickets.filter((t) => t.whoActs === "agent").length,
    dev: tickets.filter((t) => t.issueTypes.includes("platform_bug")).length,
    billing: tickets.filter((t) => t.whoActs === "billing_team").length,
    scrubbed: tickets.filter((t) => t.redactions_applied.length > 0).length,
  };
}
export type ReturnTypeKpis = ReturnType<typeof dashboardKpis>;
