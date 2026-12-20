import { describe, expect, it } from "vitest";
import {
  type DashboardTicket,
  dashboardKpis,
  ticketsForRole,
  visibleTickets,
} from "../src/web/filters.js";
const tickets: DashboardTicket[] = [
  {
    ticket_id: "T1",
    created_at: "2027-01-01",
    store_name: "Blue Shop",
    platform: "Shopify",
    assigned_agent: "Agent A",
    sanitized_message: "Card scrubbed",
    error_shown: null,
    issueTypes: ["plan_limit"],
    whoActs: "customer",
    redactions_applied: ["card"],
  },
  {
    ticket_id: "T2",
    created_at: "2027-01-02",
    store_name: "Red Store",
    platform: "Wix",
    assigned_agent: "Agent B",
    sanitized_message: "Import failed",
    error_shown: "Unexpected error (500)",
    issueTypes: ["platform_bug"],
    whoActs: "dev",
    redactions_applied: [],
  },
  {
    ticket_id: "T3",
    created_at: "2027-01-03",
    store_name: "Third Shop",
    platform: "Shopify",
    assigned_agent: "Agent A",
    sanitized_message: "Store is disconnected",
    error_shown: null,
    issueTypes: ["store_disconnected"],
    whoActs: "customer",
    redactions_applied: [],
  },
];
describe("dashboard filters", () => {
  it("shows all tickets for lead and scopes every agent role", () => {
    expect(
      visibleTickets(tickets, "Team Lead", {
        search: "",
        issueType: "",
        whoActs: "",
      }),
    ).toHaveLength(3);
    for (const role of ["Agent A", "Agent B", "Agent C", "Agent D"] as const)
      expect(
        visibleTickets(tickets, role, {
          search: "",
          issueType: "",
          whoActs: "",
        }).every((ticket) => ticket.assigned_agent === role),
      ).toBe(true);
  });
  it("keeps morning KPIs stable when queue filters narrow results", () => {
    const roleTickets = ticketsForRole(tickets, "Agent A");
    const queue = visibleTickets(tickets, "Agent A", {
      search: "T1",
      issueType: "",
      whoActs: "",
    });
    expect(queue).toHaveLength(1);
    expect(dashboardKpis(roleTickets).total).toBe(2);
    expect(dashboardKpis(queue).total).toBe(1);
  });
  it("searches message, store, ticket, and error fields", () => {
    for (const query of ["T1", "Blue Shop", "Card scrubbed", "no-match"])
      expect(
        visibleTickets(tickets, "Team Lead", {
          search: query,
          issueType: "",
          whoActs: "",
        }).length,
      ).toBe(query === "no-match" ? 0 : 1);
    expect(
      visibleTickets(tickets, "Team Lead", {
        search: "500",
        issueType: "",
        whoActs: "",
      })[0]?.ticket_id,
    ).toBe("T2");
  });
  it("combines issue and owner filters and computes scoped KPIs", () => {
    const filtered = visibleTickets(tickets, "Team Lead", {
      search: "",
      issueType: "platform_bug",
      whoActs: "dev",
    });
    expect(filtered.map((ticket) => ticket.ticket_id)).toEqual(["T2"]);
    expect(dashboardKpis(filtered)).toMatchObject({
      total: 1,
      dev: 1,
      customer: 0,
      scrubbed: 0,
    });
  });
  it("filters to tickets with redactions", () => {
    const filtered = visibleTickets(tickets, "Team Lead", {
      search: "",
      issueType: "",
      whoActs: "",
      redactedOnly: true,
    });
    expect(filtered.map((ticket) => ticket.ticket_id)).toEqual(["T1"]);
  });
});
