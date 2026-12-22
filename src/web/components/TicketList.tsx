import { Badge } from "@/web/components/ui/badge";
import { issueLabel, ownerLabel } from "@/web/filters";
import { ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import type { DashboardTicket } from "../filters.js";
const ownerVariant = {
  dev: "dev",
  agent: "agent",
  billing_team: "billing",
  customer: "customer",
} as const;
export function TicketList({
  tickets,
  openedId,
  showAgent,
  onOpen,
}: {
  tickets: DashboardTicket[];
  openedId: string;
  showAgent: boolean;
  onOpen: (id: string) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (openedId) activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [openedId]);
  return (
    <div className="divide-y divide-border">
      {tickets.map((ticket) => {
        const active = ticket.ticket_id === openedId;
        return (
          <button
            type="button"
            key={ticket.ticket_id}
            ref={active ? activeRef : undefined}
            aria-current={active ? "true" : undefined}
            onClick={() => onOpen(ticket.ticket_id)}
            className={`block w-full min-w-0 cursor-pointer p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${active ? "border-l-[3px] border-l-ring bg-accent/80" : "border-l-[3px] border-l-transparent hover:bg-muted/70"}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 font-mono text-xs font-semibold text-foreground">
                {ticket.ticket_id}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs tabular-nums text-muted-foreground">
                {ticket.created_at}
              </span>
              {ticket.redactions_applied.length > 0 && (
                <ShieldCheck
                  aria-label="Sensitive content scrubbed"
                  className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
              )}
              <Badge
                className="shrink-0"
                variant={
                  ownerVariant[ticket.whoActs as keyof typeof ownerVariant] ??
                  "secondary"
                }
              >
                {ownerLabel(ticket.whoActs)}
              </Badge>
            </div>
            <div className="mt-2 flex min-w-0 items-center gap-2">
              <span className="min-w-0 truncate text-sm font-medium">
                {ticket.store_name}
              </span>
              <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                {ticket.platform}
              </span>
              {showAgent && (
                <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">
                  {ticket.assigned_agent}
                </span>
              )}
            </div>
            <p className="mt-2 truncate text-xs text-muted-foreground">
              {ticket.sanitized_message}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ticket.issueTypes.map((issue) => (
                <Badge
                  key={issue}
                  variant="secondary"
                  className="px-2 py-0.5 text-[11px]"
                >
                  {issueLabel(issue)}
                </Badge>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}
