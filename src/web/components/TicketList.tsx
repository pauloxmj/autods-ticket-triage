import { Badge } from "@/web/components/ui/badge";
import { ShieldCheck } from "lucide-react";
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
  return (
    <div className="divide-y divide-border">
      {tickets.map((ticket) => (
        <button
          type="button"
          key={ticket.ticket_id}
          aria-current={ticket.ticket_id === openedId ? "true" : undefined}
          onClick={() => onOpen(ticket.ticket_id)}
          className={`w-full border-l-2 p-4 text-left text-foreground hover:bg-muted/50 ${ticket.ticket_id === openedId ? "border-l-ring bg-accent" : "border-l-transparent bg-card"}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              {ticket.ticket_id}{" "}
              <span className="font-normal text-muted-foreground">
                · {ticket.created_at}
              </span>
            </span>
            {ticket.redactions_applied.length > 0 && (
              <ShieldCheck
                aria-label="Sensitive content scrubbed"
                className="size-4 text-emerald-600"
              />
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{ticket.store_name}</span>
            <span className="text-muted-foreground">{ticket.platform}</span>
            {ticket.issueTypes.map((issue) => (
              <Badge key={issue} variant="secondary">
                {issue}
              </Badge>
            ))}
            <Badge
              variant={
                ownerVariant[ticket.whoActs as keyof typeof ownerVariant] ??
                "secondary"
              }
            >
              {ticket.whoActs}
            </Badge>
            {showAgent && (
              <span className="ml-auto text-xs text-muted-foreground">
                {ticket.assigned_agent}
              </span>
            )}
          </div>
          <p className="mt-2 truncate text-sm text-muted-foreground">
            {ticket.sanitized_message}
          </p>
        </button>
      ))}
    </div>
  );
}
