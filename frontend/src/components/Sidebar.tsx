import {
  Activity,
  Award,
  ClipboardList,
  MessageSquare,
  Search,
  ShieldCheck,
  Upload,
  Wallet,
} from "lucide-react";
import { UserProfile } from "../lib/api";

export interface SidebarNavItem<T extends string = string> {
  id: T;
  label: string;
  Icon: typeof Wallet;
}

export const CLIENT_NAV: SidebarNavItem<"wallet" | "projects" | "chat" | "telemetry" | "history">[] = [
  { id: "wallet", label: "Connect Kaspa Account", Icon: Wallet },
  { id: "projects", label: "Add & Manage Projects", Icon: ClipboardList },
  { id: "chat", label: "Chat", Icon: MessageSquare },
  { id: "telemetry", label: "Kaspa Live Graph", Icon: Activity },
  { id: "history", label: "Previous Work", Icon: Award },
];

export const FREELANCER_NAV: SidebarNavItem<
  "profile" | "find" | "submit" | "chat" | "telemetry" | "history"
>[] = [
  { id: "profile", label: "Profile & Kaspa", Icon: Wallet },
  { id: "find", label: "Find Work", Icon: Search },
  { id: "submit", label: "Submit Deliverable", Icon: Upload },
  { id: "chat", label: "Chat", Icon: MessageSquare },
  { id: "telemetry", label: "Kaspa Live Graph", Icon: Activity },
  { id: "history", label: "Previous Projects", Icon: ShieldCheck },
];

interface SidebarProps<T extends string> {
  profile: UserProfile;
  userName: string;
  items: SidebarNavItem<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  badges?: Partial<Record<T, number>>;
}

export function Sidebar<T extends string>({
  profile,
  userName,
  items,
  activeTab,
  onSelectTab,
  badges = {},
}: SidebarProps<T>) {
  const displayName = profile.name || userName || (profile.role === "CLIENT" ? "Client" : "Freelancer");

  return (
    <aside className="w-full shrink-0 border-b border-[#1E293B] bg-[#131A26] p-4 lg:w-64 lg:border-b-0 lg:border-r">
      {/* User Identity Card */}
      <div className="mb-5 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5">
        <div className="flex items-center gap-3">
          {profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={displayName}
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-[#49EACB]/40"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#49EACB]/15 text-sm font-black text-[#49EACB] ring-1 ring-[#49EACB]/30">
              {displayName[0]?.toUpperCase() || "K"}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">{displayName}</p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {profile.role === "CLIENT" ? "Client Account" : "Freelancer Account"}
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-[#1E293B] pt-2.5 text-xs">
          <span className="text-slate-400">Kaspa TN10</span>
          <span
            className={`font-mono font-semibold ${
              profile.kaspa_address ? "text-[#10B981]" : "text-slate-400"
            }`}
          >
            {profile.kaspa_address ? "Connected" : "Not set"}
          </span>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
        {items.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const count = badges[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                isActive
                  ? "bg-[#49EACB]/15 text-[#49EACB] ring-1 ring-[#49EACB]/30"
                  : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? "text-[#49EACB]" : "text-slate-400"}`}
                />
                <span className="truncate">{label}</span>
              </span>
              {typeof count === "number" && count > 0 && (
                <span className="ml-2 rounded-full bg-[#49EACB]/15 px-2 py-0.5 font-mono text-[11px] font-bold text-[#49EACB]">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
