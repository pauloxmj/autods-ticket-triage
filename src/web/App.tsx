import { summarizeBugIncidents } from "@/core/resolver.js";
import type { TriageOutput } from "@/core/schemas.js";
import { FilterBar, type QueueFilters } from "@/web/components/FilterBar";
import { HeaderBar } from "@/web/components/HeaderBar";
import { KpiStrip } from "@/web/components/KpiStrip";
import { TicketDetail } from "@/web/components/TicketDetail";
import { TicketList } from "@/web/components/TicketList";
import { Card } from "@/web/components/ui/card";
import {
  type DashboardRole,
  dashboardKpis,
  ticketsForRole,
  visibleTickets,
} from "@/web/filters";
import { useEffect, useMemo, useState } from "react";
import dashboardData from "../../output/triage_results.json" with {
  type: "json",
};
const dashboard = dashboardData as TriageOutput;
export function App() {
  const [role, setRole] = useState<DashboardRole>("Team Lead");
  const [filters, setFilters] = useState<QueueFilters>({
    search: "",
    issueType: "",
    whoActs: "",
  });
  const roleTickets = useMemo(
    () => ticketsForRole(dashboard.tickets, role),
    [role],
  );
  const shownTickets = useMemo(
    () => visibleTickets(dashboard.tickets, role, filters),
    [role, filters],
  );
  const [openedId, setOpenedId] = useState(
    dashboard.tickets[0]?.ticket_id ?? "",
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!shownTickets.some((ticket) => ticket.ticket_id === openedId))
      setOpenedId(shownTickets[0]?.ticket_id ?? "");
  }, [openedId, shownTickets]);
  const opened = shownTickets.find((ticket) => ticket.ticket_id === openedId);
  const summary = summarizeBugIncidents(roleTickets);
  return (
    <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 md:px-8">
      <HeaderBar
        role={role}
        total={dashboard.tickets.length}
        onRoleChange={setRole}
      />
      <KpiStrip
        kpis={dashboardKpis(roleTickets)}
        bugs={summary}
        onFilterBugs={() =>
          setFilters({ search: "", issueType: "platform_bug", whoActs: "" })
        }
      />
      <FilterBar filters={filters} onChange={setFilters} />
      <Card className="grid min-h-162.5 overflow-hidden lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
        <section className="max-h-[80vh] overflow-y-auto border-b lg:border-b-0 lg:border-r">
          <div className="sticky top-0 z-10 border-b bg-card/95 px-4 py-3 text-sm font-semibold">
            Showing {shownTickets.length} of {roleTickets.length}
          </div>
          <TicketList
            tickets={shownTickets}
            openedId={openedId}
            showAgent={role === "Team Lead"}
            onOpen={setOpenedId}
          />
          {shownTickets.length === 0 && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No tickets match these filters.
            </p>
          )}
        </section>
        <section className="min-w-0">
          {opened ? (
            <TicketDetail
              key={opened.ticket_id}
              ticket={opened}
              bugs={summary}
              draft={drafts[opened.ticket_id] ?? opened.draftReply}
              onDraftChange={(value) =>
                setDrafts((prev) => ({ ...prev, [opened.ticket_id]: value }))
              }
            />
          ) : (
            <p className="p-8 text-muted-foreground">
              Select a ticket to review.
            </p>
          )}
        </section>
      </Card>
    </main>
  );
}
