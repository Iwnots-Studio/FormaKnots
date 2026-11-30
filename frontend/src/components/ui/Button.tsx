import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover border-transparent",
  secondary: "bg-surface-2 text-fg border-line hover:border-line-strong hover:bg-surface-3",
  ghost: "bg-transparent text-fg-muted border-transparent hover:bg-surface-3 hover:text-fg",
  danger: "bg-transparent text-danger border-line hover:bg-danger/10 hover:border-danger/40",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-2.5 text-xs gap-1.5",
  md: "h-10 px-3.5 text-[13px] gap-2",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra = ""): string {
  return `inline-flex shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-lg border font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  shortcut?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", icon, shortcut, className = "", children, type = "button", ...rest },
  ref
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
      {shortcut && <Kbd className={variant === "primary" ? "ml-1 border-white/25 bg-white/10 text-white/80" : "ml-1"}>{shortcut}</Kbd>}
    </button>
  );
});

export function IconButton({
  label,
  className = "",
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-lg border px-1.5 text-fg-muted transition-colors duration-150 hover:bg-surface-3 hover:text-fg disabled:cursor-not-allowed disabled:opacity-45 ${
        active ? "border-line-strong bg-surface-3 text-fg" : "border-transparent"
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Kbd({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-line bg-surface-3 px-1 font-mono text-[10px] font-medium leading-none text-fg-muted ${className}`}
    >
      {children}
    </kbd>
  );
}

type Tone = "neutral" | "accent" | "ok" | "warn" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "border-line bg-surface-2 text-fg-muted",
  accent: "border-accent/30 bg-accent-soft text-accent",
  ok: "border-ok/30 bg-ok/10 text-ok",
  warn: "border-warn/30 bg-warn/10 text-warn",
  danger: "border-danger/30 bg-danger/10 text-danger",
};

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex h-5 items-center gap-1 whitespace-nowrap rounded border px-1.5 font-mono text-[10.5px] font-medium uppercase tracking-wide ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
