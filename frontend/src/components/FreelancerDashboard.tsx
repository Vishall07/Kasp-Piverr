import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest, KaspaBalance, Project, UserProfile } from "../lib/api";
import ChatWorkspace from "./ChatWorkspace";
import HistoryPanel from "./HistoryPanel";

type FreelancerTab = "profile" | "find" | "chat" | "history";

interface FreelancerDashboardProps {
  token: string;
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
}

export default function FreelancerDashboard({
  token,
  profile,
  onProfileChange,
}: FreelancerDashboardProps) {
  const [tab, setTab] = useState<FreelancerTab>("profile");

  const [bio, setBio] = useState(profile.bio || "");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [kaspaAddress, setKaspaAddress] = useState(profile.kaspa_address || "");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [showGeneratedKey, setShowGeneratedKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [balance, setBalance] = useState<KaspaBalance | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [openProjects, setOpenProjects] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [applyProject, setApplyProject] = useState<Project | null>(null);
  const [coverLetter, setCoverLetter] = useState("");
  const [applying, setApplying] = useState(false);
  const [findErr, setFindErr] = useState<string | null>(null);

  const loadBalance = useCallback(async () => {
    try {
      const data = await apiRequest<KaspaBalance>("/api/profile/kaspa/balance", token);
      setBalance(data);
    } catch {
      // handled in UI
    }
  }, [token]);

  const loadOpenProjects = useCallback(async () => {
    setLoadingProjects(true);
    setFindErr(null);
    try {
      const data = await apiRequest<Project[]>("/api/projects", token);
      setOpenProjects(data);
    } catch (err) {
      setFindErr(err instanceof Error ? err.message : "Failed to load open projects");
    } finally {
      setLoadingProjects(false);
    }
  }, [token]);

  useEffect(() => {
    setBio(profile.bio || "");
    setKaspaAddress(profile.kaspa_address || "");
  }, [profile.bio, profile.kaspa_address]);

  useEffect(() => {
    if (tab === "profile") loadBalance();
    if (tab === "find") loadOpenProjects();
  }, [tab, loadBalance, loadOpenProjects]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileErr(null);
    setProfileMsg(null);
    try {
      const form = new FormData();
      form.append("bio", bio);
      if (resumeFile) form.append("resume", resumeFile);

      const updated = await apiRequest<UserProfile>("/api/profile", token, {
        method: "PUT",
        body: form,
      });
      onProfileChange(updated);
      setResumeFile(null);
      setProfileMsg("Profile updated!");
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveKaspaAddress(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileErr(null);
    setProfileMsg(null);
    try {
      const updated = await apiRequest<UserProfile>("/api/profile/kaspa", token, {
        method: "POST",
        body: JSON.stringify({ kaspa_address: kaspaAddress.trim() }),
      });
      onProfileChange(updated);
      setProfileMsg("Testnet-10 payout address saved!");
      await loadBalance();
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : "Failed to save address");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleGenerateAddress() {
    setSavingProfile(true);
    setProfileErr(null);
    setProfileMsg(null);
    try {
      const updated = await apiRequest<UserProfile>("/api/profile/kaspa/generate", token, {
        method: "POST",
      });
      onProfileChange(updated);
      setKaspaAddress(updated.kaspa_address || "");
      setGeneratedKey(updated.generated_private_key || null);
      setShowGeneratedKey(false);
      setCopiedKey(false);
      setProfileMsg("Fresh Testnet-10 payout address generated!");
      await loadBalance();
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : "Failed to generate address");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleApply(e: FormEvent) {
    e.preventDefault();
    if (!applyProject) return;
    setApplying(true);
    setFindErr(null);
    try {
      await apiRequest(`/api/projects/${applyProject.id}/apply`, token, {
        method: "POST",
        body: JSON.stringify({ cover_letter: coverLetter.trim() }),
      });
      setApplyProject(null);
      setCoverLetter("");
      await loadOpenProjects();
    } catch (err) {
      setFindErr(err instanceof Error ? err.message : "Failed to submit application");
    } finally {
      setApplying(false);
    }
  }

  const tabs: { id: FreelancerTab; label: string }[] = [
    { id: "profile", label: "1. Profile & Kaspa Account" },
    { id: "find", label: "2. Find Work" },
    { id: "chat", label: "3. Chat" },
    { id: "history", label: "4. Previous Projects" },
  ];

  return (
    <div className="kp-stack">
      <nav className="kp-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`kp-tab ${tab === t.id ? "active" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "profile" && (
        <div className="kp-grid-2">
          <div className="kp-panel kp-stack-sm">
            <h2 className="kp-title">Freelancer Profile</h2>
            {profileErr && <div className="error-banner">{profileErr}</div>}
            {profileMsg && <div className="success-banner">{profileMsg}</div>}
            <form onSubmit={handleSaveProfile} className="kp-stack-sm">
              <div>
                <label className="kp-label">Bio &amp; Skills</label>
                <textarea
                  rows={4}
                  placeholder="Full-stack Rust/TypeScript developer experienced with Kaspa..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="kp-textarea"
                />
              </div>
              <div>
                <label className="kp-label">
                  Resume (PDF / DOCX){" "}
                  {profile.resume_url && (
                    <a
                      href={profile.resume_url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ marginLeft: "0.35rem" }}
                    >
                      View current resume ↗
                    </a>
                  )}
                </label>
                <input
                  type="file"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                  className="kp-file-input"
                />
              </div>
              <div>
                <button type="submit" disabled={savingProfile} className="kp-btn kp-btn-primary">
                  {savingProfile ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </div>

          <div className="kp-panel kp-stack-sm">
            <div className="kp-between">
              <div>
                <h2 className="kp-title">Kaspa Payout Address</h2>
                <p className="kp-subtitle">
                  Public Testnet-10 address where you receive TKAS earnings.
                </p>
              </div>
              <button
                type="button"
                disabled={savingProfile}
                onClick={handleGenerateAddress}
                className="kp-btn kp-btn-outline kp-btn-sm"
              >
                Generate TN10 Address
              </button>
            </div>

            {generatedKey && (
              <div className="warning-banner kp-stack-sm">
                <div className="kp-between">
                  <strong>Save your generated private key (not stored for Freelancers):</strong>
                  <div className="kp-row">
                    <button
                      type="button"
                      onClick={() => setShowGeneratedKey((prev) => !prev)}
                      className="kp-btn kp-btn-secondary kp-btn-sm"
                    >
                      {showGeneratedKey ? "Hide" : "Show"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(generatedKey);
                        setCopiedKey(true);
                        window.setTimeout(() => setCopiedKey(false), 2000);
                      }}
                      className="kp-btn kp-btn-outline kp-btn-sm"
                    >
                      {copiedKey ? "Copied!" : "Copy"}
                    </button>
                  </div>
                </div>
                <div className="kp-mono" style={{ color: "#ffffff" }}>
                  {showGeneratedKey ? generatedKey : "•".repeat(32)}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveKaspaAddress} className="kp-stack-sm">
              <input
                type="text"
                placeholder="kaspatest:..."
                value={kaspaAddress}
                onChange={(e) => setKaspaAddress(e.target.value)}
                className="kp-input kp-mono"
              />
              <div>
                <button type="submit" disabled={savingProfile} className="kp-btn kp-btn-primary">
                  Save Payout Address
                </button>
              </div>
            </form>

            <div className="kp-subpanel kp-between">
              <div>
                <div className="muted" style={{ fontSize: "0.78rem" }}>
                  Live Testnet-10 Balance
                </div>
                <div className="kp-balance-value" style={{ fontSize: "1.5rem" }}>
                  {balance ? `${balance.balance_tkas} TKAS` : "—"}
                </div>
                <div className="muted" style={{ fontSize: "0.75rem" }}>
                  UTXOs: {balance?.utxo_count ?? 0}
                </div>
              </div>
              <button type="button" onClick={loadBalance} className="kp-link-btn">
                Refresh
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "find" && (
        <div className="kp-stack">
          <div className="kp-between">
            <div>
              <h2 className="kp-title">Open Projects</h2>
              <p className="kp-subtitle">
                Browse available micro-projects and submit a cover letter to apply.
              </p>
            </div>
            <button
              type="button"
              onClick={loadOpenProjects}
              className="kp-btn kp-btn-secondary kp-btn-sm"
            >
              Refresh
            </button>
          </div>

          {findErr && <div className="error-banner">{findErr}</div>}

          {loadingProjects ? (
            <p className="muted">Loading open projects...</p>
          ) : openProjects.length === 0 ? (
            <div className="kp-panel kp-empty">No open projects right now. Check back soon!</div>
          ) : (
            <div className="kp-grid-2">
              {openProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="kp-panel kp-stack-sm"
                  style={{ justifyContent: "space-between" }}
                >
                  <div className="kp-stack-sm">
                    <div className="kp-between" style={{ alignItems: "flex-start" }}>
                      <h3 className="kp-title" style={{ fontSize: "1rem" }}>
                        {proj.name}
                      </h3>
                      <span className="kp-badge kp-badge-teal">{proj.payment_tkas} TKAS</span>
                    </div>
                    <p className="kp-subtitle" style={{ margin: 0 }}>
                      Client: {proj.client_name || "Anonymous"}
                    </p>
                    <p style={{ margin: 0, fontSize: "0.88rem", color: "#c9d1d9" }}>
                      {proj.description}
                    </p>
                    <div className="kp-row" style={{ fontSize: "0.8rem" }}>
                      {proj.external_link && (
                        <a href={proj.external_link} target="_blank" rel="noreferrer">
                          Reference Link ↗
                        </a>
                      )}
                      {proj.attachment_url && (
                        <a href={proj.attachment_url} target="_blank" rel="noreferrer">
                          Attachment ↗
                        </a>
                      )}
                    </div>
                  </div>

                  <div>
                    {proj.has_applied ? (
                      <span className="kp-badge kp-badge-neutral">
                        Applied ({proj.my_application_status})
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setApplyProject(proj)}
                        className="kp-btn kp-btn-primary kp-btn-sm"
                      >
                        Apply Now
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "chat" && (
        <ChatWorkspace token={token} currentUserId={profile.user_id} role="FREELANCER" />
      )}

      {tab === "history" && <HistoryPanel token={token} role="FREELANCER" />}

      {applyProject && (
        <div className="kp-modal-backdrop">
          <div className="kp-modal kp-stack-sm">
            <div className="kp-between">
              <div>
                <h3 className="kp-title">Apply to Project</h3>
                <p className="kp-subtitle">
                  {applyProject.name} · {applyProject.payment_tkas} TKAS
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyProject(null)}
                className="kp-link-btn"
                style={{ color: "#8b949e" }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleApply} className="kp-stack-sm">
              <div>
                <label className="kp-label">Cover Letter</label>
                <textarea
                  rows={5}
                  required
                  placeholder="Explain why you're a great fit and how you'll deliver..."
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  className="kp-textarea"
                />
              </div>
              <div className="kp-row" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setApplyProject(null)}
                  className="kp-btn kp-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={applying} className="kp-btn kp-btn-primary">
                  {applying ? "Submitting..." : "Submit Application"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
