import { useState } from "react";
import { apiRequest, UserProfile, UserRole } from "../lib/api";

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
    <div className="kp-center">
      <div className="kp-role-box">
        <div className="kp-between" style={{ marginBottom: "1.25rem", alignItems: "flex-start" }}>
          <div>
            <h1 className="kp-brand" style={{ margin: 0, fontSize: "1.5rem" }}>
              Welcome to Kaspiverr
            </h1>
            <p className="kp-subtitle">
              Signed in as <strong style={{ color: "#e6edf3" }}>{userEmail}</strong>. Choose how you
              want to use the platform.
            </p>
          </div>
          <button type="button" onClick={onLogout} className="kp-btn kp-btn-secondary kp-btn-sm">
            Log Out
          </button>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="kp-grid-2">
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => chooseRole("CLIENT")}
            className="kp-role-card"
          >
            <div className="kp-badge kp-badge-teal">Hire Talent</div>
            <h2>{saving === "CLIENT" ? "Setting up..." : "Sign in as Client"}</h2>
            <p className="muted" style={{ margin: 0 }}>
              Connect a Kaspa Testnet-10 wallet, post micro-projects in TKAS, review applicants, and
              release instant on-chain payouts.
            </p>
          </button>

          <button
            type="button"
            disabled={saving !== null}
            onClick={() => chooseRole("FREELANCER")}
            className="kp-role-card"
          >
            <div className="kp-badge kp-badge-green">Earn TKAS</div>
            <h2>{saving === "FREELANCER" ? "Setting up..." : "Sign in as Freelancer"}</h2>
            <p className="muted" style={{ margin: 0 }}>
              Set up your profile &amp; payout address, apply to open projects, submit deliverables,
              and receive instant Testnet-10 payouts.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
