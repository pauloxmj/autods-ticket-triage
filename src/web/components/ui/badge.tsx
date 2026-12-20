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
        destructive:
          "border-transparent bg-destructive text-white dark:text-background",
        dev: "border-rose-500/25 bg-rose-500/12 text-rose-700 dark:text-rose-300",
        agent:
          "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300",
        billing:
          "border-violet-500/25 bg-violet-500/12 text-violet-700 dark:text-violet-300",
        customer:
          "border-sky-500/25 bg-sky-500/12 text-sky-700 dark:text-sky-300",
        redacted:
          "border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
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
