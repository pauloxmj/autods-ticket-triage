import type { TriageOutput } from "@/core/schemas.js";
import { Alert, AlertDescription, AlertTitle } from "@/web/components/ui/alert";
import { Button } from "@/web/components/ui/button";
import { Card, CardContent } from "@/web/components/ui/card";
import type { ReturnTypeKpis } from "@/web/filters";
import { AlertTriangle } from "lucide-react";
type BugSummary = TriageOutput["meta"]["bug_summary"];
export function KpiStrip({
  kpis,
  bugs,
  onFilterBugs,
}: { kpis: ReturnTypeKpis; bugs: BugSummary; onFilterBugs: () => void }) {
  const items = [
    ["Total", kpis.total],
    ["Customer acts", kpis.customer],
    ["Agent escalations", kpis.agent],
    ["Dev (platform bug)", kpis.dev],
    ["Billing route", kpis.billing],
    ["Secrets scrubbed", kpis.scrubbed],
  ] as const;
  return (
    <>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map(([label, value]) => (
          <Card key={label}>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {label}
              </p>
              <p className="mt-1 text-2xl font-bold">{value}</p>
            </CardContent>
          </Card>
        ))}
      </section>
      {kpis.dev >= 3 && (
        <Alert
          variant="destructive"
          className="mt-5 flex flex-wrap items-center justify-between gap-3"
        >
          <AlertTriangle className="size-5" />
          <div className="flex-1">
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
            Filter to Platform Bugs
          </Button>
        </Alert>
      )}
    </>
  );
}
