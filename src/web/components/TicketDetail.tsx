import type { TriageOutput, TriageRecord } from "@/core/schemas.js";
import { Alert, AlertDescription, AlertTitle } from "@/web/components/ui/alert";
import { Badge } from "@/web/components/ui/badge";
import { Button } from "@/web/components/ui/button";
import { Card, CardContent } from "@/web/components/ui/card";
import { Textarea } from "@/web/components/ui/textarea";
import { issueLabel, ownerLabel } from "@/web/filters";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ShieldCheck,
} from "lucide-react";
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
}: {
  label: string;
  value: string | number;
  warning: boolean;
}) {
  return (
    <div
      className={`rounded-lg p-2.5 ${warning ? "border border-amber-500/35 bg-amber-500/12 text-amber-900 dark:text-amber-200" : "border border-border bg-muted/50"}`}
    >
      <span
        className={`text-xs ${warning ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground"}`}
      >
        {label}
      </span>
      <strong className="block break-words text-sm tabular-nums">
        {value}
      </strong>
    </div>
  );
}

export function TicketDetail({
  ticket,
  bugs,
  draft,
  onDraftChange,
  isEdited,
  onResetDraft,
  onBack,
  onPrevious,
  onNext,
  canPrevious,
  canNext,
  position,
  totalCount,
}: {
  ticket: TriageRecord;
  bugs: BugSummary;
  draft: string;
  onDraftChange: (value: string) => void;
  isEdited: boolean;
  onResetDraft: () => void;
  onBack: () => void;
  onPrevious: () => void;
  onNext: () => void;
  canPrevious: boolean;
  canNext: boolean;
  position: number;
  totalCount: number;
}) {
  const [copied, setCopied] = useState<"reply" | "dev" | null>(null);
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
  async function copyText(value: string, kind: "reply" | "dev") {
    try {
      await navigator.clipboard.writeText(value);
      setCopyError("");
      setCopied(kind);
      if (copiedTimeout.current !== null)
        window.clearTimeout(copiedTimeout.current);
      copiedTimeout.current = window.setTimeout(() => setCopied(null), 1400);
    } catch {
      setCopyError(
        "Clipboard access failed. Select and copy the text manually.",
      );
    }
  }
  const devPacket = [
    `Ticket: ${ticket.ticket_id}`,
    `Error: ${ticket.error_shown ?? "Unknown"}`,
    `Affected reports: ${bugs.count}`,
    `Earliest report: ${bugs.earliestCreatedAt ?? "Unknown"}`,
    `Sample ticket IDs: ${bugs.sampleTicketIds.join(", ") || "None"}`,
  ].join("\n");
  return (
    <article className="space-y-5 p-4 sm:p-5 lg:p-6">
      <header className="sticky top-0 z-10 -mx-4 -mt-4 space-y-3 border-b border-border bg-card/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mt-5 sm:px-5 lg:-mx-6 lg:-mt-6 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="lg:hidden"
            onClick={onBack}
          >
            <ArrowLeft className="size-4" /> Back to queue
          </Button>
          <div className="ml-auto flex items-center gap-1">
            <span className="px-1 text-xs tabular-nums text-muted-foreground">
              {position} / {totalCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label="Previous ticket"
              disabled={!canPrevious}
              onClick={onPrevious}
            >
              <ChevronLeft className="size-4" /> Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label="Next ticket"
              disabled={!canNext}
              onClick={onNext}
            >
              Next <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-xl font-bold sm:text-2xl">
            {ticket.ticket_id}
          </h2>
          <Badge
            variant={
              ownerVariant[ticket.whoActs as keyof typeof ownerVariant] ??
              "secondary"
            }
          >
            {ownerLabel(ticket.whoActs)}
          </Badge>
          <Badge variant="outline">{ticket.language}</Badge>
          {isEdited && <Badge variant="secondary">Edited</Badge>}
        </div>
        <p className="text-xs text-muted-foreground sm:text-sm">
          {ticket.store_name} · {ticket.platform} · {ticket.supplier} ·{" "}
          {ticket.assigned_agent} ·{" "}
          <span className="tabular-nums">{ticket.created_at}</span>
        </p>
      </header>

      <section aria-labelledby="telemetry-title" className="space-y-3">
        <h3 id="telemetry-title" className="text-sm font-semibold">
          Account telemetry
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_1fr_0.9fr_1.6fr]">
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
        </div>
      </section>

      <section
        aria-labelledby="diagnosis-title"
        className="space-y-3 rounded-xl border border-border bg-card p-4"
      >
        <h3 id="diagnosis-title" className="text-sm font-semibold">
          AI triage diagnosis
        </h3>
        <div className="flex flex-wrap gap-2">
          {ticket.issueTypes.map((issue) => (
            <Badge key={issue} variant="secondary">
              {issueLabel(issue)}
            </Badge>
          ))}
          {ticket.isVague && <Badge variant="outline">Vague message</Badge>}
          {ticket.reconnectAttemptsExhausted && (
            <Badge variant="agent">2x failed reconnect</Badge>
          )}
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {ticket.guideLinesUsed.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className="rounded-lg bg-muted/60 p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Internal note
          </p>
          <p className="text-sm">{ticket.internalNote}</p>
        </div>
        {ticket.issueTypes.includes("platform_bug") && (
          <Alert
            variant="destructive"
            className="flex flex-wrap items-start gap-3"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <AlertTitle>Dev Escalation Packet</AlertTitle>
              <AlertDescription>
                {bugs.count} reports · earliest {bugs.earliestCreatedAt ?? "—"}
                <br />
                {Object.entries(bugs.errorCounts)
                  .map(([error, count]) => `${error}: ${count}`)
                  .join(" · ")}
                <br />
                Examples: {bugs.sampleTicketIds.join(", ") || "—"}
              </AlertDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void copyText(devPacket, "dev")}
            >
              {copied === "dev" ? (
                <Check className="size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              {copied === "dev" ? "Copied" : "Copy Dev Packet"}
            </Button>
          </Alert>
        )}
      </section>

      <section aria-labelledby="message-title" className="space-y-2">
        <h3 id="message-title" className="text-sm font-semibold">
          Sanitized customer message
        </h3>
        <Card className="shadow-none">
          <CardContent className="whitespace-pre-line p-4 text-sm leading-7">
            {parts.map((part, index) =>
              part.startsWith("[REDACTED_") ? (
                <Badge
                  key={`${ticket.ticket_id}-${index}`}
                  variant="redacted"
                  className="mx-0.5 font-mono text-[11px]"
                >
                  {part}
                </Badge>
              ) : (
                part
              ),
            )}
          </CardContent>
        </Card>
        {ticket.redactions_applied.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-4" /> Sensitive details were scrubbed
            before processing.
          </p>
        )}
      </section>

      <section aria-labelledby="draft-title" className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <label
            id="draft-title"
            htmlFor="draft-reply-input"
            className="text-sm font-semibold"
          >
            Draft reply
          </label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {draft.length} characters
          </span>
        </div>
        <Textarea
          id="draft-reply-input"
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          className="min-h-36 bg-background"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void copyText(draft, "reply")}>
            {copied === "reply" ? (
              <Check className="size-4" />
            ) : (
              <Copy className="size-4" />
            )}
            {copied === "reply" ? "Copied!" : "Copy Reply"}
          </Button>
          {isEdited && (
            <Button variant="outline" onClick={onResetDraft}>
              Reset Draft
            </Button>
          )}
        </div>
        {copyError && (
          <output className="block text-sm text-destructive">
            {copyError}
          </output>
        )}
      </section>
    </article>
  );
}
