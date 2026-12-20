import { summarizeBugIncidents } from "@/core/resolver.js";
import type { TriageOutput } from "@/core/schemas.js";
import { FilterBar, type QueueFilters } from "@/web/components/FilterBar";
import { HeaderBar } from "@/web/components/HeaderBar";
import { type KpiAction, KpiStrip } from "@/web/components/KpiStrip";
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
type MobileView = "list" | "detail";
export function App() {
  const [role, setRole] = useState<DashboardRole>("Team Lead");
  const [filters, setFilters] = useState<QueueFilters>({
    search: "",
    issueType: "",
    whoActs: "",
    redactedOnly: false,
  });
  const [mobileView, setMobileView] = useState<MobileView>("list");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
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
  useEffect(() => {
    if (!shownTickets.some((ticket) => ticket.ticket_id === openedId))
      setOpenedId(shownTickets[0]?.ticket_id ?? "");
  }, [openedId, shownTickets]);
  const opened = shownTickets.find((ticket) => ticket.ticket_id === openedId);
  const summary = summarizeBugIncidents(roleTickets);
  const activeIndex = shownTickets.findIndex(
    (ticket) => ticket.ticket_id === openedId,
  );
  function changeRole(nextRole: DashboardRole) {
    setRole(nextRole);
    setMobileView("list");
  }
  function changeFilters(nextFilters: QueueFilters) {
    setFilters(nextFilters);
    setMobileView("list");
  }
  function selectTicket(ticketId: string) {
    setOpenedId(ticketId);
    setMobileView("detail");
  }
  function moveTicket(offset: number) {
    const nextTicket = shownTickets[activeIndex + offset];
    if (nextTicket) setOpenedId(nextTicket.ticket_id);
  }
  function filterFromKpi(action: KpiAction) {
    const base = {
      ...filters,
      issueType: "",
      whoActs: "",
      redactedOnly: false,
    };
    if (action === "scrubbed") {
      changeFilters({ ...base, redactedOnly: !filters.redactedOnly });
      return;
    }
    if (action === "customer") base.whoActs = "customer";
    if (action === "agent") base.whoActs = "agent";
    if (action === "dev") base.issueType = "platform_bug";
    if (action === "billing") base.whoActs = "billing_team";
    changeFilters(base);
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-5 px-4 py-5 md:px-8 lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <HeaderBar
        role={role}
        total={dashboard.tickets.length}
        model={dashboard.meta.model}
        onRoleChange={changeRole}
      />
      <KpiStrip
        kpis={dashboardKpis(roleTickets)}
        bugs={summary}
        filters={filters}
        onFilter={filterFromKpi}
        onFilterBugs={() =>
          changeFilters({
            ...filters,
            issueType: "platform_bug",
            whoActs: "",
            redactedOnly: false,
          })
        }
      />
      <FilterBar filters={filters} onChange={changeFilters} />
      <Card className="grid h-[calc(100dvh-22rem)] min-h-[320px] grid-rows-1 overflow-hidden lg:h-auto lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
        <section
          className={`min-h-0 border-b border-border lg:flex lg:flex-col lg:border-b-0 lg:border-r ${mobileView === "list" ? "flex flex-col" : "hidden"}`}
        >
          <div className="sticky top-0 z-10 border-b border-border bg-card/95 px-4 py-3 text-sm font-semibold">
            Showing {shownTickets.length} of {roleTickets.length}
          </div>
          <div className="workbench-scroll min-h-0 flex-1 overflow-y-auto">
            <TicketList
              tickets={shownTickets}
              openedId={openedId}
              showAgent={role === "Team Lead"}
              onOpen={selectTicket}
            />
            {shownTickets.length === 0 && (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No tickets match these filters.
              </p>
            )}
          </div>
        </section>
        <section
          className={`min-h-0 ${mobileView === "detail" ? "block" : "hidden"} lg:block`}
        >
          {opened ? (
            <div className="workbench-scroll h-full overflow-y-auto">
              <TicketDetail
                key={opened.ticket_id}
                ticket={opened}
                bugs={summary}
                draft={drafts[opened.ticket_id] ?? opened.draftReply}
                onDraftChange={(value) =>
                  setDrafts((previous) => ({
                    ...previous,
                    [opened.ticket_id]: value,
                  }))
                }
                isEdited={
                  drafts[opened.ticket_id] !== undefined &&
                  drafts[opened.ticket_id] !== opened.draftReply
                }
                onResetDraft={() =>
                  setDrafts((previous) => {
                    const next = { ...previous };
                    delete next[opened.ticket_id];
                    return next;
                  })
                }
                onBack={() => setMobileView("list")}
                onPrevious={() => moveTicket(-1)}
                onNext={() => moveTicket(1)}
                canPrevious={activeIndex > 0}
                canNext={
                  activeIndex >= 0 && activeIndex < shownTickets.length - 1
                }
              />
            </div>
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
