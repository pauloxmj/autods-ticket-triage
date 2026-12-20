import type { TicketRow } from "./schemas.js";
export type TechSignal =
  | "store_disconnected"
  | "supplier_removed"
  | "variant_limit"
  | "plan_limit"
  | "platform_bug";
export function extractDeterministicSignals(t: TicketRow): TechSignal[] {
  const e = t.error_shown ?? "";
  const a: TechSignal[] = [];
  if (t.store_status === "disconnected" || e === "Store connection lost")
    a.push("store_disconnected");
  if (e === "Product unavailable at source") a.push("supplier_removed");
  const variant = t.product_variants !== null && t.product_variants > 100;
  if (variant || e.toLowerCase().includes("too many variants"))
    a.push("variant_limit");
  const plan = t.products_in_monitoring > t.plan_product_limit;
  if (plan || e.toLowerCase().includes("plan limit")) a.push("plan_limit");
  if (e.includes("(500)")) a.push("platform_bug");
  return a;
}
