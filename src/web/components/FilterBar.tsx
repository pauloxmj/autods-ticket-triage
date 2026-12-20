import { Button } from "@/web/components/ui/button";
import { Input } from "@/web/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/web/components/ui/select";
import { Search, X } from "lucide-react";
export type QueueFilters = {
  search: string;
  issueType: string;
  whoActs: string;
};
export function FilterBar({
  filters,
  onChange,
}: { filters: QueueFilters; onChange: (filters: QueueFilters) => void }) {
  const update = (partial: Partial<QueueFilters>) =>
    onChange({ ...filters, ...partial });
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <div className="relative min-w-60 flex-1">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input
          aria-label="Search tickets"
          placeholder="Search tickets, stores, messages, errors…"
          value={filters.search}
          onChange={(e) => update({ search: e.target.value })}
          className="pl-9"
        />
      </div>
      <Select
        value={filters.issueType || "all"}
        onValueChange={(value) =>
          update({ issueType: value === "all" ? "" : value })
        }
      >
        <SelectTrigger aria-label="Issue type filter" className="w-48">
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
          ].map((x) => (
            <SelectItem key={x} value={x}>
              {x}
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
        <SelectTrigger aria-label="Owner filter" className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All owners</SelectItem>
          {["customer", "agent", "dev", "billing_team"].map((x) => (
            <SelectItem key={x} value={x}>
              {x}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {(filters.search || filters.issueType || filters.whoActs) && (
        <Button
          variant="ghost"
          onClick={() => onChange({ search: "", issueType: "", whoActs: "" })}
        >
          <X className="size-4" />
          Clear filters
        </Button>
      )}
    </section>
  );
}
