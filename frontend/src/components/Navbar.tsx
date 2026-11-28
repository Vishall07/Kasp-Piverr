import { LogOut, Wallet, Zap } from "lucide-react";
import { UserProfile } from "../lib/api";
import { CopyText } from "./ui";

interface NavbarProps {
  userName: string;
  profile: UserProfile;
  onOpenWallet: () => void;
  onLogout: () => void;
}

export function Navbar({ userName, profile, onOpenWallet, onLogout }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#1E293B] bg-[#0B0F17]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand + Testnet-10 pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#49EACB] text-[#0B0F17] shadow-md shadow-[#49EACB]/25">
              <Zap className="h-4 w-4 fill-current" />
            </div>
            <span className="text-base font-black tracking-tight text-white">
              KAS<span className="text-[#49EACB]">-PIVERR</span>
            </span>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#49EACB] sm:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#49EACB]" />
            Testnet-10
          </span>
        </div>

        {/* Right Controls (no quick role toggle; role comes from Login As flow) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#49EACB]">
            {profile.role}
          </span>

          {profile.kaspa_address ? (
            <div className="hidden items-center gap-2 rounded-lg border border-[#1E293B] bg-[#131A26] px-2.5 py-1.5 md:flex">
              <Wallet className="h-3.5 w-3.5 text-[#49EACB]" />
              <CopyText value={profile.kaspa_address} truncate={16} />
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenWallet}
              className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#49EACB]/50 bg-[#49EACB]/10 px-2.5 py-1.5 text-xs font-semibold text-[#49EACB] transition hover:bg-[#49EACB]/20"
            >
              <Wallet className="h-3.5 w-3.5" />
              Connect Kaspa
            </button>
          )}

          <span className="hidden rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-1.5 text-xs font-medium text-slate-300 sm:inline-flex">
            {userName}
          </span>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
