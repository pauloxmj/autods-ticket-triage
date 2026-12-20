import type { TriageOutput } from "@/core/schemas.js";
import type { QueueFilters } from "@/web/components/FilterBar";
import { Alert, AlertDescription, AlertTitle } from "@/web/components/ui/alert";
import { Button } from "@/web/components/ui/button";
import { CardContent } from "@/web/components/ui/card";
import type { ReturnTypeKpis } from "@/web/filters";
import { AlertTriangle, ShieldCheck } from "lucide-react";
type BugSummary = TriageOutput["meta"]["bug_summary"];
export type KpiAction =
  | "total"
  | "customer"
  | "agent"
  | "dev"
  | "billing"
  | "scrubbed";
const accents: Record<KpiAction, string> = {
  total: "border-l-sky-500",
  customer: "border-l-sky-500",
  agent: "border-l-amber-500",
  dev: "border-l-rose-500",
  billing: "border-l-violet-500",
  scrubbed: "border-l-emerald-500",
};
export function KpiStrip({
  kpis,
  bugs,
  filters,
  onFilterBugs,
  onFilter,
}: {
  kpis: ReturnTypeKpis;
  bugs: BugSummary;
  filters: QueueFilters;
  onFilterBugs: () => void;
  onFilter: (action: KpiAction) => void;
}) {
  const items: {
    action: KpiAction;
    label: string;
    value: number;
    active: boolean;
  }[] = [
    {
      action: "total",
      label: "Total",
      value: kpis.total,
      active:
        !filters.search &&
        !filters.issueType &&
        !filters.whoActs &&
        !filters.redactedOnly,
    },
    {
      action: "customer",
      label: "Customer acts",
      value: kpis.customer,
      active: filters.whoActs === "customer",
    },
    {
      action: "agent",
      label: "Agent escalations",
      value: kpis.agent,
      active: filters.whoActs === "agent",
    },
    {
      action: "dev",
      label: "Dev (platform bug)",
      value: kpis.dev,
      active: filters.issueType === "platform_bug",
    },
    {
      action: "billing",
      label: "Billing route",
      value: kpis.billing,
      active: filters.whoActs === "billing_team",
    },
    {
      action: "scrubbed",
      label: "Secrets scrubbed",
      value: kpis.scrubbed,
      active: filters.redactedOnly,
    },
  ];
  return (
    <div className="space-y-3">
      {kpis.dev >= 3 && (
        <Alert
          variant="destructive"
          className="flex flex-wrap items-center gap-3 py-3"
        >
          <AlertTriangle className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>
              Active platform incident · {kpis.dev} reports
            </AlertTitle>
            <AlertDescription>
              Earliest {bugs.earliestCreatedAt ?? "—"} ·{" "}
              {Object.entries(bugs.errorCounts)
                .map(([error, count]) => `${error}: ${count}`)
                .join(" · ")}
            </AlertDescription>
          </div>
          <Button variant="destructive" onClick={onFilterBugs}>
            Filter Platform Bugs
          </Button>
        </Alert>
      )}
      <section
        aria-label="Queue metrics"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        {items.map(({ action, label, value, active }) => (
          <button
            key={action}
            type="button"
            aria-label={`${label}: ${value}; filter queue`}
            aria-pressed={active}
            onClick={() => onFilter(action)}
            className={`min-w-0 cursor-pointer rounded-xl border border-l-2 bg-card text-left text-card-foreground transition hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${accents[action]} ${active ? "border-ring/50 ring-2 ring-ring" : "border-border"}`}
          >
            <CardContent className="p-3.5">
              <p className="flex items-center gap-1.5 truncate text-xs font-medium text-muted-foreground">
                {action === "scrubbed" && (
                  <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                {label}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
            </CardContent>
          </button>
        ))}
      </section>
    </div>
  );
}
