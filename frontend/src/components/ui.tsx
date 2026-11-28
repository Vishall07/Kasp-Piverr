import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";

export const THEME = {
  bg: "#0B0F17",
  card: "#131A26",
  border: "#1E293B",
  teal: "#49EACB",
  emerald: "#10B981",
  amber: "#F59E0B",
  violet: "#8B5CF6",
} as const;

export const VERDICT_META: Record<
  string,
  {
    label: string;
    color: string;
    bg: string;
    border: string;
    Icon: typeof CheckCircle2;
  }
> = {
  APPROVED: {
    label: "APPROVED",
    color: "#10B981",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.35)",
    Icon: CheckCircle2,
  },
  REQUEST_CHANGES: {
    label: "REQUEST_CHANGES",
    color: "#F59E0B",
    bg: "rgba(245, 158, 11, 0.12)",
    border: "rgba(245, 158, 11, 0.35)",
    Icon: AlertTriangle,
  },
  NEEDS_HUMAN_APPROVAL: {
    label: "NEEDS_HUMAN_APPROVAL",
    color: "#8B5CF6",
    bg: "rgba(139, 92, 246, 0.14)",
    border: "rgba(139, 92, 246, 0.40)",
    Icon: UserCheck,
  },
};

const PROJECT_STATUS_META: Record<string, { color: string; bg: string; border: string }> = {
  OPEN: { color: "#10B981", bg: "rgba(16, 185, 129, 0.12)", border: "rgba(16, 185, 129, 0.32)" },
  IN_PROGRESS: { color: "#49EACB", bg: "rgba(73, 234, 203, 0.12)", border: "rgba(73, 234, 203, 0.35)" },
  COMPLETED: { color: "#10B981", bg: "rgba(16, 185, 129, 0.16)", border: "rgba(16, 185, 129, 0.45)" },
  PENDING: { color: "#F59E0B", bg: "rgba(245, 158, 11, 0.12)", border: "rgba(245, 158, 11, 0.35)" },
  ACCEPTED: { color: "#10B981", bg: "rgba(16, 185, 129, 0.12)", border: "rgba(16, 185, 129, 0.35)" },
  REJECTED: { color: "#F43F5E", bg: "rgba(244, 63, 94, 0.12)", border: "rgba(244, 63, 94, 0.35)" },
};

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-[#1E293B] bg-[#131A26] p-5 shadow-lg shadow-black/20 ${className}`}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  color = THEME.teal,
  className = "",
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${className}`}
      style={{
        color,
        borderColor: `${color}50`,
        backgroundColor: `${color}1A`,
      }}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const meta = PROJECT_STATUS_META[status] || {
    color: "#94A3B8",
    bg: "rgba(148, 163, 184, 0.12)",
    border: "rgba(148, 163, 184, 0.3)",
  };
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
      {status}
    </span>
  );
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  const meta = VERDICT_META[verdict] || {
    label: verdict || "PENDING",
    color: "#94A3B8",
    bg: "rgba(148,163,184,0.12)",
    border: "rgba(148,163,184,0.3)",
    Icon: Clock,
  };
  const Icon = meta.Icon;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-semibold"
      style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
    >
      <Icon className="h-3.5 w-3.5" />
      {meta.label}
    </span>
  );
}

type ButtonTone = "primary" | "emerald" | "amber" | "violet" | "danger" | "ghost" | "subtle";

export function Button({
  children,
  tone = "primary",
  type = "button",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: ButtonTone;
}) {
  const tones: Record<ButtonTone, string> = {
    primary: "bg-[#49EACB] text-[#0B0F17] hover:brightness-110 shadow-sm shadow-[#49EACB]/20",
    emerald: "bg-[#10B981] text-[#0B0F17] hover:brightness-110",
    amber: "bg-[#F59E0B] text-[#0B0F17] hover:brightness-110",
    violet: "bg-[#8B5CF6] text-white hover:brightness-110 shadow-sm shadow-[#8B5CF6]/25",
    danger: "bg-rose-500/90 text-white hover:bg-rose-500",
    ghost:
      "bg-[#0B0F17]/60 text-slate-200 border border-[#1E293B] hover:border-slate-600 hover:bg-slate-800/60",
    subtle: "bg-slate-800/70 text-slate-200 hover:bg-slate-700/70",
  };
  return (
    <button
      type={type}
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition focus:border-[#49EACB]/70 focus:outline-none focus:ring-1 focus:ring-[#49EACB]/40 ${className}`}
    />
  );
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={`w-full rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 transition focus:border-[#49EACB]/70 focus:outline-none focus:ring-1 focus:ring-[#49EACB]/40 ${className}`}
    />
  );
}

export function CopyText({
  value,
  truncate = 20,
  className = "",
}: {
  value: string | null | undefined;
  truncate?: number;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const display =
    truncate && value.length > truncate + 6
      ? `${value.slice(0, truncate)}…${value.slice(-6)}`
      : value;

  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={`Copy ${value}`}
      className={`inline-flex items-center gap-1.5 font-mono text-xs text-[#49EACB] hover:underline ${className}`}
    >
      <span>{display}</span>
      {copied ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3 opacity-70" />}
    </button>
  );
}

export function Banner({
  type,
  children,
}: {
  type: "error" | "success" | "warning";
  children: ReactNode;
}) {
  const styles = {
    error: "border-rose-500/40 bg-rose-500/10 text-rose-300",
    success: "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]",
    warning: "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]",
  }[type];

  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

export function GuardrailBanner() {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 px-3.5 py-2.5 text-xs text-slate-300">
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#8B5CF6]" />
      <div>
        <span className="font-semibold text-[#8B5CF6]">Deterministic Payout Guardrail:</span>{" "}
        Submissions with AI confidence <code className="font-mono text-slate-200">&lt; 0.80</code> or bounties{" "}
        <code className="font-mono text-slate-200">&gt; 10.0 TKAS</code> automatically route to{" "}
        <span className="font-mono text-[#8B5CF6]">NEEDS_HUMAN_APPROVAL</span>.
      </div>
    </div>
  );
}

export function AILoadingBanner() {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[#49EACB]/40 bg-[#49EACB]/10 p-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#49EACB]/20 text-[#49EACB]">
        <Sparkles className="h-5 w-5 animate-pulse" />
      </div>
      <div>
        <p className="text-sm font-bold text-[#49EACB]">Running AI Verification Gate…</p>
        <p className="text-xs text-slate-300">
          Inspecting deliverable link, attached files, and deterministic Kaspa TN10 guardrails.
        </p>
      </div>
    </div>
  );
}
