import type { TriageOutput, TriageRecord } from "@/core/schemas.js";
import { Alert, AlertDescription, AlertTitle } from "@/web/components/ui/alert";
import { Badge } from "@/web/components/ui/badge";
import { Button } from "@/web/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/web/components/ui/card";
import { Textarea } from "@/web/components/ui/textarea";
import { AlertTriangle, Check, Copy, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
type BugSummary = TriageOutput["meta"]["bug_summary"];
const ownerVariant = {
  dev: "dev",
  agent: "agent",
  billing_team: "billing",
  customer: "customer",
} as const;
function Field({
  label,
  value,
  warning,
}: { label: string; value: string | number; warning: boolean }) {
  return (
    <div
      className={`rounded-lg p-2 ${warning ? "bg-amber-100 text-amber-950" : "bg-muted/60"}`}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <strong className="block text-sm">{value}</strong>
    </div>
  );
}
export function TicketDetail({
  ticket,
  bugs,
  draft,
  onDraftChange,
}: {
  ticket: TriageRecord;
  bugs: BugSummary;
  draft: string;
  onDraftChange: (value: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const copiedTimeout = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (copiedTimeout.current !== null)
        window.clearTimeout(copiedTimeout.current);
    },
    [],
  );
  const parts = ticket.sanitized_message.split(/(\[REDACTED_[A-Z_]+\])/g);
  async function copyReply() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopyError("");
      setCopied(true);
      if (copiedTimeout.current !== null)
        window.clearTimeout(copiedTimeout.current);
      copiedTimeout.current = window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopyError(
        "Clipboard access failed. Select and copy the reply manually.",
      );
    }
  }
  return (
    <article className="space-y-5 p-5 md:p-7">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-bold">{ticket.ticket_id}</h2>
          <Badge
            variant={
              ownerVariant[ticket.whoActs as keyof typeof ownerVariant] ??
              "secondary"
            }
          >
            {ticket.whoActs}
          </Badge>
          <Badge variant="outline">{ticket.language}</Badge>
        </div>
        <p className="mt-1 text-muted-foreground">
          {ticket.store_name} · {ticket.platform} · {ticket.supplier} ·{" "}
          {ticket.created_at}
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Account telemetry</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2 pt-0 md:grid-cols-4">
          <Field
            label="Store status"
            value={ticket.store_status}
            warning={ticket.store_status === "disconnected"}
          />
          <Field
            label="Monitoring"
            value={`${ticket.products_in_monitoring} / ${ticket.plan_product_limit}`}
            warning={ticket.products_in_monitoring > ticket.plan_product_limit}
          />
          <Field
            label="Product variants"
            value={ticket.product_variants ?? "—"}
            warning={(ticket.product_variants ?? 0) > 100}
          />
          <Field
            label="Error"
            value={ticket.error_shown ?? "None"}
            warning={Boolean(ticket.error_shown)}
          />
        </CardContent>
      </Card>
      <section>
        <h3 className="mb-2 font-semibold">Sanitized customer message</h3>
        <p className="whitespace-pre-line rounded-xl border bg-card p-4 leading-7">
          {parts.map((part, idx) =>
            part.startsWith("[REDACTED_") ? (
              <Badge key={`${ticket.ticket_id}-${idx}`} variant="redacted">
                {part}
              </Badge>
            ) : (
              part
            ),
          )}
        </p>
        {ticket.redactions_applied.length > 0 && (
          <p className="mt-2 flex items-center gap-1 text-xs text-emerald-700">
            <ShieldCheck className="size-4" />
            Sensitive details were scrubbed before processing.
          </p>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">AI triage diagnosis</h3>
        <div className="mb-2 flex flex-wrap gap-2">
          {ticket.issueTypes.map((issue) => (
            <Badge key={issue} variant="secondary">
              {issue}
            </Badge>
          ))}
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {ticket.guideLinesUsed.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          {ticket.internalNote}
        </p>
        {ticket.issueTypes.includes("platform_bug") && (
          <Alert variant="destructive" className="mt-3 flex items-start gap-3">
            <AlertTriangle className="size-4 shrink-0" />
            <div className="min-w-0">
              <AlertTitle>Dev escalation packet</AlertTitle>
              <AlertDescription>
                {bugs.count} reports · earliest {bugs.earliestCreatedAt ?? "—"}
                <br />
                {Object.entries(bugs.errorCounts)
                  .map(([e, n]) => `${e}: ${n}`)
                  .join(" · ")}
                <br />
                Examples: {bugs.sampleTicketIds.join(", ")}
              </AlertDescription>
            </div>
          </Alert>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Draft reply</h3>
        <Textarea
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          className="min-h-32"
        />
        <Button className="mt-2" onClick={copyReply}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied!" : "Copy Reply"}
        </Button>
        {copyError && (
          <output className="mt-2 block text-sm text-destructive">
            {copyError}
          </output>
        )}
      </section>
    </article>
  );
}
