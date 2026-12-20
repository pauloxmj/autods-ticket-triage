import { summarizeBugIncidents } from "@/core/resolver.js";
import type { TriageOutput } from "@/core/schemas.js";
import { FilterBar, type QueueFilters } from "@/web/components/FilterBar";
import { HeaderBar } from "@/web/components/HeaderBar";
import { type KpiAction, KpiStrip } from "@/web/components/KpiStrip";
import { TicketDetail } from "@/web/components/TicketDetail";
import { TicketList } from "@/web/components/TicketList";
import { Alert, AlertDescription, AlertTitle } from "@/web/components/ui/alert";
import { Button } from "@/web/components/ui/button";
import { Card } from "@/web/components/ui/card";
import {
  type DashboardRole,
  dashboardKpis,
  ticketsForRole,
  visibleTickets,
} from "@/web/filters";
import { parseUploadedFile } from "@/web/lib/importData";
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import dashboardData from "../../output/triage_results.json" with {
  type: "json",
};

const dashboard = dashboardData as TriageOutput;
type MobileView = "list" | "detail";
type DataSource = {
  kind: "committed" | "csv" | "json";
  fileName?: string;
};
export function App() {
  const [activeData, setActiveData] = useState<TriageOutput>(dashboard);
  const [dataSource, setDataSource] = useState<DataSource>({
    kind: "committed",
  });
  const [importError, setImportError] = useState("");
  const [showCsvInfo, setShowCsvInfo] = useState(true);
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
    () => ticketsForRole(activeData.tickets, role),
    [activeData, role],
  );
  const shownTickets = useMemo(
    () => visibleTickets(activeData.tickets, role, filters),
    [activeData, role, filters],
  );
  const [openedId, setOpenedId] = useState(
    activeData.tickets[0]?.ticket_id ?? "",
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
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat
      )
        return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [role='combobox'], [role='listbox'], [role='option'], [contenteditable]:not([contenteditable='false'])",
        )
      )
        return;
      const key = event.key.toLowerCase();
      const offset =
        key === "j" || key === "arrowdown"
          ? 1
          : key === "k" || key === "arrowup"
            ? -1
            : 0;
      if (!offset) return;
      const nextTicket = shownTickets[activeIndex + offset];
      if (!nextTicket) return;
      event.preventDefault();
      setOpenedId(nextTicket.ticket_id);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeIndex, shownTickets]);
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
  async function handleFileUpload(file: File) {
    try {
      const result = await parseUploadedFile(file.name, await file.text());
      setActiveData(result.data);
      setDataSource({ kind: result.source, fileName: file.name });
      setImportError("");
      setShowCsvInfo(result.source === "csv");
      setRole("Team Lead");
      setFilters({
        search: "",
        issueType: "",
        whoActs: "",
        redactedOnly: false,
      });
      setDrafts({});
      setMobileView("list");
      setOpenedId(result.data.tickets[0]?.ticket_id ?? "");
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Unable to load this file.",
      );
    }
  }
  function resetData() {
    setActiveData(dashboard);
    setDataSource({ kind: "committed" });
    setImportError("");
    setShowCsvInfo(true);
    setRole("Team Lead");
    setFilters({ search: "", issueType: "", whoActs: "", redactedOnly: false });
    setDrafts({});
    setMobileView("list");
    setOpenedId(dashboard.tickets[0]?.ticket_id ?? "");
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
    if (action === "total") {
      changeFilters({ ...base, search: "" });
      return;
    }
    if (action === "customer")
      base.whoActs = filters.whoActs === "customer" ? "" : "customer";
    if (action === "agent")
      base.whoActs = filters.whoActs === "agent" ? "" : "agent";
    if (action === "dev")
      base.issueType =
        filters.issueType === "platform_bug" ? "" : "platform_bug";
    if (action === "billing")
      base.whoActs = filters.whoActs === "billing_team" ? "" : "billing_team";
    changeFilters(base);
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-5 px-4 py-5 md:px-8 lg:h-dvh lg:min-h-0 lg:overflow-hidden">
      <HeaderBar
        role={role}
        roleCount={roleTickets.length}
        total={activeData.tickets.length}
        model={activeData.meta.model}
        sourceLabel={
          dataSource.kind === "committed"
            ? undefined
            : `${dataSource.kind.toUpperCase()}: ${dataSource.fileName}`
        }
        onFileUpload={handleFileUpload}
        onResetData={dataSource.kind === "committed" ? undefined : resetData}
        onRoleChange={changeRole}
      />
      {importError && (
        <Alert variant="destructive">
          <div className="flex items-start justify-between gap-3">
            <div>
              <AlertTitle>Unable to load file</AlertTitle>
              <AlertDescription>{importError}</AlertDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Dismiss file error"
              onClick={() => setImportError("")}
            >
              <X className="size-4" />
            </Button>
          </div>
        </Alert>
      )}
      {dataSource.kind === "csv" && showCsvInfo && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-50 p-3 text-sm text-sky-950 dark:bg-sky-950/30 dark:text-sky-100">
          <div>
            <p className="font-medium">CSV triaged locally in this browser.</p>
            <p className="mt-1 text-xs text-sky-900/80 dark:text-sky-100/80">
              Sensitive values were redacted in memory. Deterministic account
              rules and offline stub drafts were used. For live Claude/Gemini
              drafts, run <code>pnpm triage -- --in &lt;file.csv&gt;</code> and
              load the resulting JSON here.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Dismiss CSV information"
            onClick={() => setShowCsvInfo(false)}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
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
      <Card className="grid grid-rows-1 overflow-clip lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
        <section
          className={`border-b border-border lg:flex lg:min-h-0 lg:flex-col lg:border-b-0 lg:border-r ${mobileView === "list" ? "flex flex-col" : "hidden"}`}
        >
          <div className="sticky top-0 z-10 border-b border-border bg-card/95 px-4 py-3 text-sm font-semibold">
            Showing {shownTickets.length} of {roleTickets.length}
          </div>
          <div className="workbench-scroll max-h-[65dvh] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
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
          className={`${mobileView === "detail" ? "block" : "hidden"} lg:min-h-0 lg:block`}
        >
          {opened ? (
            <div
              key={opened.ticket_id}
              className="workbench-scroll lg:h-full lg:overflow-y-auto"
            >
              <TicketDetail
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
                position={activeIndex + 1}
                totalCount={shownTickets.length}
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
