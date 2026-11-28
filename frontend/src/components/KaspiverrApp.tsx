import { useCallback, useEffect, useState } from "react";
import { AuthUser } from "./AuthCard";
import { apiRequest, UserProfile } from "../lib/api";
import ClientDashboard from "./ClientDashboard";
import FreelancerDashboard from "./FreelancerDashboard";
import RoleSelect from "./RoleSelect";

interface KaspiverrAppProps {
  user: AuthUser;
  token: string;
  onLogout: () => void;
}

export default function KaspiverrApp({ user, token, onLogout }: KaspiverrAppProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) {
    return (
      <div className="kp-center">
        <p className="muted">Loading Kaspiverr workspace...</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="kp-center">
        <div className="kp-panel kp-stack-sm" style={{ maxWidth: "420px", width: "100%" }}>
          <h2 className="kp-title" style={{ color: "#ff7b72" }}>
            Could not load profile
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            {error || "Unknown error"}
          </p>
          <div className="kp-row">
            <button type="button" onClick={loadProfile} className="kp-btn kp-btn-primary kp-btn-sm">
              Retry
            </button>
            <button type="button" onClick={onLogout} className="kp-btn kp-btn-secondary kp-btn-sm">
              Log Out
            </button>
          </div>
        </div>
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

  return (
    <div className="kp-page">
      <header className="kp-header">
        <div className="kp-header-inner">
          <div className="kp-brand-group">
            <span className="kp-brand">Kaspiverr</span>
            <span className="kp-badge kp-badge-teal">{profile.role}</span>
            <span className="muted">Kaspa Testnet-10 Micro-Freelancing</span>
          </div>

          <div className="kp-header-actions">
            <span className="kp-user-pill">{user.name || user.email}</span>
            <button type="button" onClick={onLogout} className="kp-btn kp-btn-secondary kp-btn-sm">
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className="kp-main">
        {profile.role === "CLIENT" ? (
          <ClientDashboard token={token} profile={profile} onProfileChange={setProfile} />
        ) : (
          <FreelancerDashboard token={token} profile={profile} onProfileChange={setProfile} />
        )}
      </main>
    </div>
  );
}
