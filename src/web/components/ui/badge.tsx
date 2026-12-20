import { cn } from "@/web/lib/utils";
import { type VariantProps, cva } from "class-variance-authority";
import type { HTMLAttributes } from "react";
const styles = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "text-foreground",
        destructive: "border-transparent bg-destructive text-white",
        dev: "border-transparent bg-rose-100 text-rose-800",
        agent: "border-transparent bg-amber-100 text-amber-900",
        billing: "border-transparent bg-violet-100 text-violet-800",
        customer: "border-transparent bg-sky-100 text-sky-800",
        redacted: "border-transparent bg-emerald-100 text-emerald-800",
      },
    },
    defaultVariants: { variant: "secondary" },
  },
);
export function Badge({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLSpanElement> & VariantProps<typeof styles>) {
  return <span className={cn(styles({ variant }), className)} {...props} />;
}
