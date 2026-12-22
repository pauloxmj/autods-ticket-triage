import { summarizeBugIncidents } from "@/core/resolver.js";
import type { TicketRow, TriageOutput } from "@/core/schemas.js";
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
import type { ImportProgress, LocalProviderConfig } from "@/web/lib/importData";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dashboardData from "../../output/triage_results.json" with {
  type: "json",
};

const dashboard = dashboardData as TriageOutput;
const isLocalDev = import.meta.env.DEV;
const loadImportData = isLocalDev
  ? () => import("@/web/lib/importData")
  : undefined;
type MobileView = "list" | "detail";
type DataSource = {
  kind: "committed" | "csv" | "json";
  fileName?: string;
};
type StagedCsv = { fileName: string; tickets: TicketRow[] };
type ImportStatus =
  | { state: "idle" }
  | {
      state: "loading";
      fileName: string;
      phase: ImportProgress["phase"];
      completed: number;
      total: number;
      currentTicketId?: string;
    }
  | {
      state: "done";
      source: "csv" | "json";
      fileName: string;
      ticketCount: number;
      scrubbedCount: number;
      elapsedMs: number;
      model: string;
      totalCostUsd: number;
    };
export function App() {
  const importController = useRef<AbortController | null>(null);
  const [activeData, setActiveData] = useState<TriageOutput>(dashboard);
  const [dataSource, setDataSource] = useState<DataSource>({
    kind: "committed",
  });
  const [importError, setImportError] = useState("");
  const [localConfig, setLocalConfig] = useState<LocalProviderConfig | null>(
    null,
  );
  const [localConfigError, setLocalConfigError] = useState("");
  const [stagedCsv, setStagedCsv] = useState<StagedCsv | null>(null);
  const [importStatus, setImportStatus] = useState<ImportStatus>({
    state: "idle",
  });
  const [role, setRole] = useState<DashboardRole>("Team Lead");
  const [filters, setFilters] = useState<QueueFilters>({
    search: "",
    issueType: "",
    whoActs: "",
    redactedOnly: false,
  });
  const [mobileView, setMobileView] = useState<MobileView>("list");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const agents = useMemo(
    () =>
      Array.from(
        new Set(activeData.tickets.map((ticket) => ticket.assigned_agent)),
      )
        .sort()
        .filter((agent) => agent !== "Team Lead"),
    [activeData],
  );
  const refreshLocalConfig = useCallback(async () => {
    if (!loadImportData) return null;
    try {
      const { fetchLocalProviderConfig } = await loadImportData();
      const config = await fetchLocalProviderConfig();
      setLocalConfig(config);
      setLocalConfigError("");
      return config;
    } catch (error) {
      setLocalConfig(null);
      const message =
        error instanceof Error
          ? error.message
          : "Local provider configuration is unavailable.";
      setLocalConfigError(message);
      return null;
    }
  }, []);
  useEffect(() => {
    if (isLocalDev) void refreshLocalConfig();
  }, [refreshLocalConfig]);
  useEffect(() => () => importController.current?.abort(), []);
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
  function activateDataset(
    data: TriageOutput,
    source: "csv" | "json",
    fileName: string,
    startedAt: number,
  ) {
    const scrubbedCount = data.tickets.filter(
      (ticket) => ticket.redactions_applied.length > 0,
    ).length;
    setActiveData(data);
    setDataSource({ kind: source, fileName });
    setImportError("");
    setImportStatus({
      state: "done",
      source,
      fileName,
      ticketCount: data.tickets.length,
      scrubbedCount,
      elapsedMs: Math.max(1, Math.round(performance.now() - startedAt)),
      model: data.meta.model,
      totalCostUsd: data.meta.total_cost_usd,
    });
    setRole("Team Lead");
    setFilters({ search: "", issueType: "", whoActs: "", redactedOnly: false });
    setDrafts({});
    setMobileView("list");
    setOpenedId(data.tickets[0]?.ticket_id ?? "");
  }
  async function handleFileUpload(file: File) {
    if (!loadImportData) return;
    importController.current?.abort();
    importController.current = null;
    const startedAt = performance.now();
    setImportError("");
    setImportStatus({ state: "idle" });
    setStagedCsv(null);
    try {
      const { parseCsvTickets, parseTriageJson } = await loadImportData();
      setImportStatus({
        state: "loading",
        fileName: file.name,
        phase: "reading",
        completed: 0,
        total: 0,
      });
      const content = await file.text();
      if (
        file.name.toLowerCase().endsWith(".json") ||
        content.trimStart().startsWith("{")
      ) {
        setImportStatus({
          state: "loading",
          fileName: file.name,
          phase: "parsing",
          completed: 0,
          total: 1,
        });
        activateDataset(parseTriageJson(content), "json", file.name, startedAt);
        return;
      }
      if (!isLocalDev)
        throw new Error("Static builds accept pre-triaged JSON files only.");
      setImportStatus({
        state: "loading",
        fileName: file.name,
        phase: "parsing",
        completed: 0,
        total: 0,
      });
      setStagedCsv({ fileName: file.name, tickets: parseCsvTickets(content) });
      setImportStatus({ state: "idle" });
      await refreshLocalConfig();
    } catch (error) {
      setImportStatus({ state: "idle" });
      setImportError(
        error instanceof Error ? error.message : "Unable to load this file.",
      );
    }
  }
  async function processStagedCsv() {
    if (!stagedCsv || !isLocalDev || !loadImportData) return;
    const config = await refreshLocalConfig();
    if (!config?.ready) {
      setImportError(
        config?.error ?? "Local provider configuration is unavailable.",
      );
      return;
    }
    const startedAt = performance.now();
    const controller = new AbortController();
    importController.current = controller;
    setImportError("");
    setImportStatus({
      state: "loading",
      fileName: stagedCsv.fileName,
      phase: "processing",
      completed: 0,
      total: stagedCsv.tickets.length,
    });
    try {
      const { runLocalLlmTriage } = await loadImportData();
      const data = await runLocalLlmTriage(
        stagedCsv.tickets,
        (progress) =>
          setImportStatus({
            state: "loading",
            fileName: stagedCsv.fileName,
            ...progress,
          }),
        undefined,
        controller.signal,
      );
      activateDataset(data, "csv", stagedCsv.fileName, startedAt);
      setStagedCsv(null);
    } catch (error) {
      setImportStatus({ state: "idle" });
      if (!controller.signal.aborted)
        setImportError(
          error instanceof Error ? error.message : "Local triage failed.",
        );
    } finally {
      if (importController.current === controller)
        importController.current = null;
    }
  }
  function cancelImport() {
    importController.current?.abort();
    importController.current = null;
    setImportStatus({ state: "idle" });
  }
  function downloadActiveJson() {
    const blob = new Blob([JSON.stringify(activeData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "triage_results.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function resetData() {
    setActiveData(dashboard);
    setDataSource({ kind: "committed" });
    setImportError("");
    setImportStatus({ state: "idle" });
    setStagedCsv(null);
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
        agents={agents}
        sourceLabel={
          isLocalDev && dataSource.kind !== "committed"
            ? `${dataSource.kind.toUpperCase()}: ${dataSource.fileName}`
            : undefined
        }
        isImporting={isLocalDev && importStatus.state === "loading"}
        onFileUpload={isLocalDev ? handleFileUpload : undefined}
        onResetData={
          isLocalDev && dataSource.kind !== "committed" ? resetData : undefined
        }
        onRoleChange={changeRole}
      />
      {isLocalDev && importError && (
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
      {isLocalDev && importStatus.state === "loading" && (
        /* biome-ignore lint/a11y/useSemanticElements: the status card contains block progress UI. */
        <div
          role="status"
          aria-live="polite"
          className="space-y-2 rounded-xl border border-sky-500/35 bg-sky-50 p-3 text-sky-950 dark:bg-sky-950/40 dark:text-sky-100"
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            {importStatus.phase === "reading" ? (
              <>Reading {importStatus.fileName}…</>
            ) : importStatus.phase === "parsing" ? (
              <>Parsing {importStatus.fileName}…</>
            ) : importStatus.total > 0 ? (
              <>
                Processing {importStatus.fileName} with{" "}
                {localConfig?.model ?? "local provider"} —{" "}
                {importStatus.completed} / {importStatus.total} tickets (
                {Math.round(
                  (importStatus.completed / importStatus.total) * 100,
                )}
                %)
                {importStatus.currentTicketId
                  ? ` · ${importStatus.currentTicketId}`
                  : ""}
              </>
            ) : (
              <>Processing {importStatus.fileName}…</>
            )}
          </div>
          {importStatus.phase === "processing" && (
            <Button variant="outline" size="sm" onClick={cancelImport}>
              Cancel processing
            </Button>
          )}
          <div
            role="progressbar"
            tabIndex={0}
            aria-valuemin={0}
            aria-valuemax={importStatus.total || 100}
            aria-valuenow={importStatus.completed}
            aria-label="Dataset processing progress"
            className="h-2 overflow-hidden rounded-full bg-sky-200 dark:bg-slate-700"
          >
            <div
              className={`h-full rounded-full bg-sky-700 transition-[width] duration-300 ease-out dark:bg-sky-400 ${importStatus.total === 0 ? "w-1/3 animate-pulse" : ""}`}
              style={
                importStatus.total > 0
                  ? {
                      width: `${Math.min(100, (importStatus.completed / importStatus.total) * 100)}%`,
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}
      {isLocalDev && stagedCsv && importStatus.state !== "loading" && (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"
          aria-label="CSV processing setup"
        >
          <div className="min-w-0 text-sm">
            <p className="font-medium">
              Ready to process: {stagedCsv.fileName} ({stagedCsv.tickets.length}{" "}
              tickets)
            </p>
            <p className="text-xs text-muted-foreground">
              Local LLM:{" "}
              {localConfig
                ? `${localConfig.provider} · ${localConfig.model}`
                : localConfigError || "checking…"}
              {localConfig && !localConfig.ready
                ? ` — ${localConfig.error ?? "configuration required"}`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void refreshLocalConfig()}>
              Refresh configuration
            </Button>
            <Button
              onClick={() => void processStagedCsv()}
              disabled={!localConfig?.ready}
            >
              Process with Local LLM
            </Button>
            <Button variant="ghost" onClick={() => setStagedCsv(null)}>
              Discard
            </Button>
          </div>
        </section>
      )}
      {isLocalDev && importStatus.state === "done" && (
        /* biome-ignore lint/a11y/useSemanticElements: the dismissible status card contains block content. */
        <div
          role="status"
          aria-live="polite"
          className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-sm ${importStatus.source === "csv" ? "border-sky-500/30 bg-sky-50 text-sky-950 dark:bg-sky-950/30 dark:text-sky-100" : "border-emerald-500/30 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"}`}
        >
          <div className="flex min-w-0 items-start gap-2">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <div>
              <p className="font-medium">
                Processing complete — {importStatus.ticketCount} tickets loaded
                from {importStatus.fileName} ({importStatus.scrubbedCount} with
                secrets scrubbed · {(importStatus.elapsedMs / 1000).toFixed(1)}s
                · {importStatus.model}
                {importStatus.totalCostUsd > 0
                  ? ` · $${importStatus.totalCostUsd.toFixed(4)}`
                  : ""}
                )
              </p>
              <p className="mt-1 text-xs opacity-90">
                {importStatus.source === "csv"
                  ? "CSV rows were scrubbed in memory and processed by the local provider. "
                  : "The uploaded triage JSON is now loaded. "}
                Click Reset demo anytime to return to the committed dataset.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadActiveJson}>
              Download JSON
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Dismiss processing complete message"
              onClick={() => setImportStatus({ state: "idle" })}
            >
              <X className="size-4" />
            </Button>
          </div>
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
      <Card className="grid grid-cols-1 grid-rows-1 overflow-clip lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.4fr)]">
        <section
          className={`min-w-0 border-b border-border lg:flex lg:min-h-0 lg:flex-col lg:border-b-0 lg:border-r ${mobileView === "list" ? "flex flex-col" : "hidden"}`}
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
          className={`min-w-0 ${mobileView === "detail" ? "block" : "hidden"} lg:min-h-0 lg:block`}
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
