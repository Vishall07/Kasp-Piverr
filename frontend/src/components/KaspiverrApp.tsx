import { useCallback, useEffect, useState } from "react";
import { AuthUser } from "./AuthCard";
import { apiRequest, UserProfile } from "../lib/api";
import ClientDashboard, { ClientTab } from "./ClientDashboard";
import FreelancerDashboard, { FreelancerTab } from "./FreelancerDashboard";
import { Navbar } from "./Navbar";
import RoleSelect from "./RoleSelect";
import { CLIENT_NAV, FREELANCER_NAV, Sidebar } from "./Sidebar";
import { Button, Card } from "./ui";

interface KaspiverrAppProps {
  user: AuthUser;
  token: string;
  onLogout: () => void;
}

export default function KaspiverrApp({ user, token, onLogout }: KaspiverrAppProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clientTab, setClientTab] = useState<ClientTab>("wallet");
  const [freelancerTab, setFreelancerTab] = useState<FreelancerTab>("profile");
  const [badges, setBadges] = useState<Record<string, number>>({});

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<UserProfile>("/api/profile", token);
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load user profile");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleCountsChange = useCallback((nextCounts: Record<string, number>) => {
    setBadges((prev) => ({ ...prev, ...nextCounts }));
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] px-4 text-slate-300">
        <div className="flex items-center gap-3 rounded-xl border border-[#1E293B] bg-[#131A26] px-5 py-3 text-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#49EACB]" />
          Loading Kaspiverr workspace...
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] px-4">
        <Card className="w-full max-w-md space-y-4">
          <h2 className="text-lg font-bold text-rose-400">Could not load profile</h2>
          <p className="text-sm text-slate-400">{error || "Unknown error"}</p>
          <div className="flex items-center gap-2.5">
            <Button onClick={loadProfile}>Retry</Button>
            <Button tone="ghost" onClick={onLogout}>
              Log Out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!profile.role) {
    return (
      <RoleSelect
        token={token}
        userEmail={user.email}
        onSelected={setProfile}
        onLogout={onLogout}
      />
    );
  }

  const displayName = user.name || user.email;
  const isClient = profile.role === "CLIENT";

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0F17] text-slate-100">
      <Navbar
        userName={displayName}
        profile={profile}
        onOpenWallet={() => (isClient ? setClientTab("wallet") : setFreelancerTab("profile"))}
        onLogout={onLogout}
      />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:flex-row">
        {isClient ? (
          <Sidebar
            profile={profile}
            userName={displayName}
            items={CLIENT_NAV}
            activeTab={clientTab}
            onSelectTab={setClientTab}
            badges={badges}
          />
        ) : (
          <Sidebar
            profile={profile}
            userName={displayName}
            items={FREELANCER_NAV}
            activeTab={freelancerTab}
            onSelectTab={setFreelancerTab}
            badges={badges}
          />
        )}

        <main className="min-w-0 flex-1 p-5 sm:p-6">
          {isClient ? (
            <ClientDashboard
              token={token}
              profile={profile}
              activeTab={clientTab}
              onSelectTab={setClientTab}
              onProfileChange={setProfile}
              onCountsChange={handleCountsChange}
            />
          ) : (
            <FreelancerDashboard
              token={token}
              profile={profile}
              activeTab={freelancerTab}
              onSelectTab={setFreelancerTab}
              onProfileChange={setProfile}
              onCountsChange={handleCountsChange}
            />
          )}
        </main>
      </div>

      <footer className="border-t border-[#1E293B] bg-[#0B0F17] px-6 py-3 text-center text-xs text-slate-500">
        KAS-PIVERR · FastAPI + Kaspa Testnet-10 · Guardrail: confidence &lt; 0.80 or bounty &gt; 10
        TKAS routes to <span className="font-mono text-[#8B5CF6]">NEEDS_HUMAN_APPROVAL</span>
      </footer>
    </div>
  );
}
