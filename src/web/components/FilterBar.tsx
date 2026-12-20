import { Button } from "@/web/components/ui/button";
import { Input } from "@/web/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/web/components/ui/select";
import { issueLabel, ownerLabel } from "@/web/filters";
import { Search, X } from "lucide-react";

export type QueueFilters = {
  search: string;
  issueType: string;
  whoActs: string;
  redactedOnly: boolean;
};
export function FilterBar({
  filters,
  onChange,
}: {
  filters: QueueFilters;
  onChange: (filters: QueueFilters) => void;
}) {
  const update = (partial: Partial<QueueFilters>) =>
    onChange({ ...filters, ...partial });
  const active = Boolean(
    filters.search ||
      filters.issueType ||
      filters.whoActs ||
      filters.redactedOnly,
  );
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
      <div className="relative min-w-0 flex-1 basis-full sm:basis-60">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label="Search tickets"
          placeholder="Search tickets, stores, messages, errors…"
          value={filters.search}
          onChange={(event) => update({ search: event.target.value })}
          className={`bg-card pl-9 ${filters.search ? "pr-10" : ""}`}
        />
        {filters.search && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Clear search"
            className="absolute right-1 top-1 size-7"
            onClick={() => update({ search: "" })}
          >
            <X className="size-4" />
          </Button>
        )}
      </div>
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Select
          value={filters.issueType || "all"}
          onValueChange={(value) =>
            update({ issueType: value === "all" ? "" : value })
          }
        >
          <SelectTrigger
            aria-label="Issue type filter"
            className="w-full sm:w-48"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All issue types</SelectItem>
            {[
              "store_disconnected",
              "supplier_removed",
              "variant_limit",
              "plan_limit",
              "platform_bug",
              "not_tech_billing",
              "unclear_needs_info",
            ].map((value) => (
              <SelectItem key={value} value={value}>
                {issueLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filters.whoActs || "all"}
          onValueChange={(value) =>
            update({ whoActs: value === "all" ? "" : value })
          }
        >
          <SelectTrigger aria-label="Owner filter" className="w-full sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All owners</SelectItem>
            {["customer", "agent", "dev", "billing_team"].map((value) => (
              <SelectItem key={value} value={value}>
                {ownerLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {filters.redactedOnly && (
        <Button
          variant="secondary"
          size="sm"
          aria-label="Remove Secrets scrubbed filter"
          onClick={() => update({ redactedOnly: false })}
        >
          Secrets scrubbed <X className="size-3.5" />
        </Button>
      )}
      {active && (
        <Button
          variant="ghost"
          className="ml-auto"
          onClick={() =>
            onChange({
              search: "",
              issueType: "",
              whoActs: "",
              redactedOnly: false,
            })
          }
        >
          <X className="size-4" /> Clear all
        </Button>
      )}
    </section>
  );
}
