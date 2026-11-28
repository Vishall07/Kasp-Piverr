import { useState } from "react";
import { ArrowRight, Briefcase, LogOut, UserCheck, Zap } from "lucide-react";
import { apiRequest, UserProfile, UserRole } from "../lib/api";
import { Banner } from "./ui";

interface RoleSelectProps {
  token: string;
  userEmail: string;
  onSelected: (profile: UserProfile) => void;
  onLogout: () => void;
}

export default function RoleSelect({
  token,
  userEmail,
  onSelected,
  onLogout,
}: RoleSelectProps) {
  const [saving, setSaving] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function chooseRole(role: UserRole) {
    setSaving(role);
    setError(null);
    try {
      const form = new FormData();
      form.append("role", role);
      const updated = await apiRequest<UserProfile>("/api/profile", token, {
        method: "PUT",
        body: form,
      });
      onSelected(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save role");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0B0F17] px-4 py-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#49EACB]/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-3xl">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-3 py-1 text-xs font-semibold text-[#49EACB]">
              <Zap className="h-3.5 w-3.5" />
              Kaspa Testnet-10 Micro-Freelancing
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white">
              Welcome to KAS<span className="text-[#49EACB]">-PIVERR</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Signed in as <strong className="text-slate-100">{userEmail}</strong>. Choose how you
              want to enter the platform.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out
          </button>
        </div>

        {error && (
          <div className="mb-5">
            <Banner type="error">{error}</Banner>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => chooseRole("CLIENT")}
            className="group flex flex-col justify-between rounded-2xl border border-[#1E293B] bg-[#131A26] p-6 text-left transition-all hover:border-[#49EACB]/60 hover:bg-[#131A26]/90 disabled:opacity-50"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2.5 py-0.5 text-xs font-semibold text-[#49EACB]">
                  <Briefcase className="h-3.5 w-3.5" />
                  Hire Talent
                </span>
                <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-[#49EACB]" />
              </div>
              <h2 className="text-xl font-bold text-white">
                {saving === "CLIENT" ? "Setting up..." : "Login as Client"}
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Connect a Kaspa Testnet-10 wallet, post micro-projects in TKAS, review applicants,
                and release instant on-chain payouts.
              </p>
            </div>
            <div className="mt-5 border-t border-[#1E293B] pt-3 font-mono text-xs text-[#49EACB]">
              Post projects &amp; approve AI-verified work →
            </div>
          </button>

          <button
            type="button"
            disabled={saving !== null}
            onClick={() => chooseRole("FREELANCER")}
            className="group flex flex-col justify-between rounded-2xl border border-[#1E293B] bg-[#131A26] p-6 text-left transition-all hover:border-[#10B981]/60 hover:bg-[#131A26]/90 disabled:opacity-50"
          >
            <div>
              <div className="mb-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-0.5 text-xs font-semibold text-[#10B981]">
                  <UserCheck className="h-3.5 w-3.5" />
                  Earn TKAS
                </span>
                <ArrowRight className="h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-[#10B981]" />
              </div>
              <h2 className="text-xl font-bold text-white">
                {saving === "FREELANCER" ? "Setting up..." : "Login as Freelancer"}
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Set up your profile &amp; payout address, apply to open projects, submit
                deliverables, and receive instant Testnet-10 payouts.
              </p>
            </div>
            <div className="mt-5 border-t border-[#1E293B] pt-3 font-mono text-xs text-[#10B981]">
              Browse bounties &amp; submit deliverables →
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
