import type { LlmModifiers } from "./schemas.js";
import type { TechSignal } from "./signals.js";
const lines: Record<TechSignal, string> = {
  store_disconnected: "Store disconnected: Settings > Stores > Reconnect.",
  supplier_removed: "Supplier removed: change supplier or hide the product.",
  variant_limit: "Variant limit: split the listing or remove variants.",
  plan_limit:
    "Plan limit: remove monitored products or upgrade in Settings > Plan.",
  platform_bug:
    "Platform bug: acknowledge the issue and escalate through a human agent.",
};
export function resolveTriage(signals: TechSignal[], m: LlmModifiers) {
  const issueTypes = signals.length
    ? [...signals]
    : [m.isBilling ? "not_tech_billing" : "unclear_needs_info"];
  const whoActs = signals.includes("platform_bug")
    ? "dev"
    : signals.includes("store_disconnected") && m.reconnectAttemptsExhausted
      ? "agent"
      : signals.length
        ? "customer"
        : m.isBilling
          ? "billing_team"
          : "agent";
  return {
    issueTypes,
    issueTypeKey: issueTypes.join("+"),
    whoActs,
    guideLinesUsed: signals.length
      ? signals.map((s) =>
          s === "store_disconnected" && whoActs === "agent"
            ? "Store disconnected: escalate to a human agent after 2 failed reconnect attempts (do not resend reconnect steps)."
            : lines[s],
        )
      : [
          m.isBilling
            ? "Not a Tech ticket: route charges, refunds, or invoices to the Billing team."
            : "Always: check account data first; if still unclear, ask one short clarifying question.",
        ],
  };
}
export function summarizeBugIncidents(
  records: {
    issueTypes: string[];
    created_at: string;
    error_shown: string | null;
    ticket_id: string;
  }[],
) {
  const bugs = records.filter((r) => r.issueTypes.includes("platform_bug"));
  const errorCounts: Record<string, number> = {};
  for (const r of bugs) {
    const e = (r.error_shown ?? "unknown").replace(
      /for \d+ products/gi,
      "for N products",
    );
    errorCounts[e] = (errorCounts[e] ?? 0) + 1;
  }
  return {
    count: bugs.length,
    earliestCreatedAt: bugs.map((b) => b.created_at).sort()[0] ?? null,
    errorCounts,
    sampleTicketIds: bugs.slice(0, 2).map((b) => b.ticket_id),
  };
}
