import { Badge } from "@/web/components/ui/badge";
import { Button } from "@/web/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/web/components/ui/select";
import type { DashboardRole } from "@/web/filters";
import { useTheme } from "@/web/lib/theme";
import { Moon, Shield, Sun } from "lucide-react";

export function HeaderBar({
  role,
  roleCount,
  total,
  model,
  onRoleChange,
}: {
  role: DashboardRole;
  roleCount: number;
  total: number;
  model: string;
  onRoleChange: (role: DashboardRole) => void;
}) {
  const { theme, toggleTheme } = useTheme();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-400">
          Support Operations
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Morning Triage
        </h1>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          {role === "Team Lead"
            ? `${total} tickets`
            : `${roleCount} of ${total} tickets`}{" "}
          <span aria-hidden="true">·</span> {model}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="hidden sm:inline">Viewing as</span>
          <Select
            value={role}
            onValueChange={(value) => onRoleChange(value as DashboardRole)}
          >
            <SelectTrigger
              aria-label="Viewing as role"
              className="w-40 sm:w-48"
            >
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
        </div>
        <Badge
          variant="outline"
          title="Production enforces agent scoping server-side."
          className="hidden items-center gap-1.5 text-muted-foreground sm:inline-flex"
        >
          <Shield className="size-3.5" /> Demo RBAC
        </Badge>
        <span
          aria-hidden="true"
          className="hidden h-6 w-px bg-border sm:block"
        />
        <Button
          variant="outline"
          size="icon"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          onClick={toggleTheme}
        >
          {theme === "dark" ? (
            <Sun className="size-4" />
          ) : (
            <Moon className="size-4" />
          )}
        </Button>
      </div>
    </header>
  );
}
