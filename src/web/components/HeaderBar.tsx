import { Badge } from "@/web/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/web/components/ui/select";
import type { DashboardRole } from "@/web/filters";
import { Shield } from "lucide-react";
export function HeaderBar({
  role,
  total,
  onRoleChange,
}: {
  role: DashboardRole;
  total: number;
  onRoleChange: (role: DashboardRole) => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-700">
          Ticket Triage · Support Operations
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Morning triage
        </h1>
        <p className="text-sm text-slate-500">
          Operational queue and draft review
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">Viewing as</span>
        <Select
          value={role}
          onValueChange={(value) => onRoleChange(value as DashboardRole)}
        >
          <SelectTrigger aria-label="Viewing as role" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(
              [
                "Team Lead",
                "Agent A",
                "Agent B",
                "Agent C",
                "Agent D",
              ] as DashboardRole[]
            ).map((item) => (
              <SelectItem key={item} value={item}>
                {item}
                {item === "Team Lead" ? ` (All ${total})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge
          variant="outline"
          className="hidden gap-1 text-slate-500 sm:inline-flex"
        >
          <Shield className="size-3" /> Demo RBAC
        </Badge>
      </div>
      <p className="basis-full -mt-2 text-right text-xs text-slate-500">
        Production enforces agent scoping server-side.
      </p>
    </header>
  );
}
