import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  apiRequest,
  KaspaBalance,
  Project,
  ProjectApplication,
  UserProfile,
} from "../lib/api";
import ChatWorkspace from "./ChatWorkspace";
import HistoryPanel from "./HistoryPanel";

type ClientTab = "wallet" | "projects" | "chat" | "history";

interface ClientDashboardProps {
  token: string;
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
}

export default function ClientDashboard({
  token,
  profile,
  onProfileChange,
}: ClientDashboardProps) {
  const [tab, setTab] = useState<ClientTab>("wallet");
  const [chatProjectId, setChatProjectId] = useState<string | null>(null);

  const [kaspaAddress, setKaspaAddress] = useState(profile.kaspa_address || "");
  const [kaspaPrivateKey, setKaspaPrivateKey] = useState("");
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [showGeneratedKey, setShowGeneratedKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [balance, setBalance] = useState<KaspaBalance | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletMsg, setWalletMsg] = useState<string | null>(null);
  const [walletErr, setWalletErr] = useState<string | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projLink, setProjLink] = useState("");
  const [projPayment, setProjPayment] = useState("10");
  const [projFile, setProjFile] = useState<File | null>(null);
  const [creatingProj, setCreatingProj] = useState(false);
  const [projErr, setProjErr] = useState<string | null>(null);

  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [applications, setApplications] = useState<Record<string, ProjectApplication[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const loadBalance = useCallback(async () => {
    try {
      const data = await apiRequest<KaspaBalance>("/api/profile/kaspa/balance", token);
      setBalance(data);
    } catch {
      // handled in UI
    }
  }, [token]);

  const loadProjects = useCallback(async () => {
    try {
      const data = await apiRequest<Project[]>("/api/projects", token);
      setProjects(data);
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to load projects");
    }
  }, [token]);

  useEffect(() => {
    setKaspaAddress(profile.kaspa_address || "");
  }, [profile.kaspa_address]);

  useEffect(() => {
    if (tab === "wallet") loadBalance();
    if (tab === "projects") loadProjects();
  }, [tab, loadBalance, loadProjects]);

  async function handleSaveWallet(e: FormEvent) {
    e.preventDefault();
    setWalletBusy(true);
    setWalletErr(null);
    setWalletMsg(null);
    try {
      const updated = await apiRequest<UserProfile>("/api/profile/kaspa", token, {
        method: "POST",
        body: JSON.stringify({
          kaspa_address: kaspaAddress.trim() || null,
          kaspa_private_key: kaspaPrivateKey.trim() || null,
        }),
      });
      onProfileChange(updated);
      setKaspaPrivateKey("");
      setWalletMsg("Testnet-10 wallet saved.");
      await loadBalance();
    } catch (err) {
      setWalletErr(err instanceof Error ? err.message : "Failed to save wallet");
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleGenerateWallet() {
    setWalletBusy(true);
    setWalletErr(null);
    setWalletMsg(null);
    try {
      const updated = await apiRequest<UserProfile>("/api/profile/kaspa/generate", token, {
        method: "POST",
      });
      onProfileChange(updated);
      setKaspaAddress(updated.kaspa_address || "");
      setGeneratedKey(updated.generated_private_key || null);
      setShowGeneratedKey(false);
      setCopiedKey(false);
      setWalletMsg("Fresh Kaspa Testnet-10 wallet generated & saved! Fund it using the TN10 faucet.");
      await loadBalance();
    } catch (err) {
      setWalletErr(err instanceof Error ? err.message : "Failed to generate wallet");
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleCreateProject(e: FormEvent) {
    e.preventDefault();
    setCreatingProj(true);
    setProjErr(null);
    try {
      const form = new FormData();
      form.append("name", projName.trim());
      form.append("description", projDesc.trim());
      form.append("payment_tkas", projPayment);
      if (projLink.trim()) form.append("external_link", projLink.trim());
      if (projFile) form.append("attachment", projFile);

      await apiRequest<Project>("/api/projects", token, {
        method: "POST",
        body: form,
      });
      setProjName("");
      setProjDesc("");
      setProjLink("");
      setProjPayment("10");
      setProjFile(null);
      await loadProjects();
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreatingProj(false);
    }
  }

  async function toggleApplicants(projectId: string) {
    if (expandedProjectId === projectId) {
      setExpandedProjectId(null);
      return;
    }
    setExpandedProjectId(projectId);
    try {
      const apps = await apiRequest<ProjectApplication[]>(
        `/api/projects/${projectId}/applications`,
        token
      );
      setApplications((prev) => ({ ...prev, [projectId]: apps }));
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to load applications");
    }
  }

  async function handleReviewApplication(
    projectId: string,
    appId: string,
    statusValue?: "ACCEPTED" | "REJECTED"
  ) {
    setProjErr(null);
    try {
      await apiRequest(`/api/applications/${appId}`, token, {
        method: "PATCH",
        body: JSON.stringify({
          status: statusValue,
          client_comment: commentDrafts[appId] ?? undefined,
        }),
      });
      await loadProjects();
      const apps = await apiRequest<ProjectApplication[]>(
        `/api/projects/${projectId}/applications`,
        token
      );
      setApplications((prev) => ({ ...prev, [projectId]: apps }));
      if (statusValue === "ACCEPTED") {
        setChatProjectId(projectId);
        setTab("chat");
      }
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to update application");
    }
  }

  const tabs: { id: ClientTab; label: string }[] = [
    { id: "wallet", label: "1. Connect Kaspa Account" },
    { id: "projects", label: "2. Add & Manage Projects" },
    { id: "chat", label: "3. Chat" },
    { id: "history", label: "4. Previous Work" },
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

      {tab === "wallet" && (
        <div className="kp-grid-wallet">
          <div className="kp-panel kp-stack-sm">
            <div className="kp-between">
              <div>
                <h2 className="kp-title">Kaspa Testnet-10 Wallet</h2>
                <p className="kp-subtitle">
                  Required to sign and broadcast instant TKAS payouts to freelancers.
                </p>
              </div>
              <button
                type="button"
                disabled={walletBusy}
                onClick={handleGenerateWallet}
                className="kp-btn kp-btn-outline kp-btn-sm"
              >
                Generate TN10 Wallet
              </button>
            </div>

            {walletErr && <div className="error-banner">{walletErr}</div>}
            {walletMsg && <div className="success-banner">{walletMsg}</div>}

            {generatedKey && (
              <div className="warning-banner kp-stack-sm">
                <div className="kp-between">
                  <strong>Generated Testnet-10 Private Key (save a backup):</strong>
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

            <form onSubmit={handleSaveWallet} className="kp-stack-sm">
              <div>
                <label className="kp-label">Testnet-10 Address (kaspatest:...)</label>
                <input
                  type="text"
                  placeholder="kaspatest:..."
                  value={kaspaAddress}
                  onChange={(e) => setKaspaAddress(e.target.value)}
                  className="kp-input kp-mono"
                />
              </div>
              <div>
                <label className="kp-label">
                  Testnet-10 Private Key (64-char hex){" "}
                  {profile.has_private_key && (
                    <span style={{ color: "#56d364" }}>· Key stored on file</span>
                  )}
                </label>
                <input
                  type="password"
                  placeholder={
                    profile.has_private_key
                      ? "Leave blank to keep existing key"
                      : "Paste Testnet-10 private key hex"
                  }
                  value={kaspaPrivateKey}
                  onChange={(e) => setKaspaPrivateKey(e.target.value)}
                  className="kp-input kp-mono"
                />
              </div>
              <div>
                <button type="submit" disabled={walletBusy} className="kp-btn kp-btn-primary">
                  {walletBusy ? "Saving..." : "Save Wallet"}
                </button>
              </div>
            </form>
          </div>

          <div className="kp-panel kp-stack-sm">
            <div className="kp-between">
              <h3 className="kp-title" style={{ fontSize: "1rem" }}>
                Live TN10 Balance
              </h3>
              <button type="button" onClick={loadBalance} className="kp-link-btn">
                Refresh
              </button>
            </div>
            <div className="kp-subpanel">
              <div className="kp-balance-value">
                {balance ? `${balance.balance_tkas} TKAS` : "—"}
              </div>
              <div className="muted" style={{ marginTop: "0.25rem", fontSize: "0.78rem" }}>
                UTXOs: {balance?.utxo_count ?? 0} · Network: testnet-10
              </div>
              {balance?.error && (
                <p style={{ margin: "0.5rem 0 0", fontSize: "0.78rem", color: "#e3b341" }}>
                  {balance.error}
                </p>
              )}
            </div>
            <a
              href="https://faucet-tn10.kaspanet.io/"
              target="_blank"
              rel="noreferrer"
              className="kp-btn kp-btn-outline full-width"
            >
              Get Free Testnet-10 TKAS from Faucet ↗
            </a>
          </div>
        </div>
      )}

      {tab === "projects" && (
        <div className="kp-grid-sidebar">
          <div className="kp-panel kp-stack-sm">
            <h2 className="kp-title">Create New Project</h2>
            {projErr && <div className="error-banner">{projErr}</div>}
            <form onSubmit={handleCreateProject} className="kp-stack-sm">
              <div>
                <label className="kp-label">Project Name</label>
                <input
                  type="text"
                  required
                  placeholder="Build a Kaspa price ticker widget"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="kp-input"
                />
              </div>
              <div>
                <label className="kp-label">Description</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Scope, deliverables, and acceptance criteria..."
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  className="kp-textarea"
                />
              </div>
              <div>
                <label className="kp-label">Payment (TKAS)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={projPayment}
                  onChange={(e) => setProjPayment(e.target.value)}
                  className="kp-input"
                />
              </div>
              <div>
                <label className="kp-label">External Reference Link (optional)</label>
                <input
                  type="url"
                  placeholder="https://figma.com/..."
                  value={projLink}
                  onChange={(e) => setProjLink(e.target.value)}
                  className="kp-input"
                />
              </div>
              <div>
                <label className="kp-label">Attachment File (optional)</label>
                <input
                  type="file"
                  onChange={(e) => setProjFile(e.target.files?.[0] || null)}
                  className="kp-file-input"
                />
              </div>
              <button
                type="submit"
                disabled={creatingProj}
                className="kp-btn kp-btn-primary full-width"
              >
                {creatingProj ? "Posting..." : "Post Project"}
              </button>
            </form>
          </div>

          <div className="kp-stack">
            <div className="kp-between">
              <h2 className="kp-title">Your Projects ({projects.length})</h2>
              <button type="button" onClick={loadProjects} className="kp-link-btn">
                Refresh
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="kp-panel kp-empty">
                No projects posted yet. Create your first micro-project on the left.
              </div>
            ) : (
              projects.map((proj) => {
                const isExpanded = expandedProjectId === proj.id;
                const apps = applications[proj.id] || [];
                return (
                  <div key={proj.id} className="kp-panel kp-stack-sm">
                    <div className="kp-between" style={{ alignItems: "flex-start" }}>
                      <div>
                        <h3 className="kp-title" style={{ fontSize: "1rem" }}>
                          {proj.name}
                        </h3>
                        <p className="kp-mono muted" style={{ margin: "0.15rem 0 0", fontSize: "0.72rem" }}>
                          ID: {proj.id}
                        </p>
                      </div>
                      <div className="kp-row">
                        <span className="kp-badge kp-badge-teal">{proj.payment_tkas} TKAS</span>
                        <span className="kp-badge kp-badge-neutral">{proj.status}</span>
                      </div>
                    </div>

                    <p style={{ margin: 0, fontSize: "0.88rem", color: "#c9d1d9" }}>
                      {proj.description}
                    </p>

                    <div className="kp-row" style={{ fontSize: "0.8rem" }}>
                      {proj.external_link && (
                        <a href={proj.external_link} target="_blank" rel="noreferrer">
                          External Link ↗
                        </a>
                      )}
                      {proj.attachment_url && (
                        <a href={proj.attachment_url} target="_blank" rel="noreferrer">
                          Attachment ↗
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleApplicants(proj.id)}
                        className="kp-btn kp-btn-secondary kp-btn-sm"
                        style={{ marginLeft: "auto" }}
                      >
                        {isExpanded
                          ? "Hide Applicants"
                          : `View Applicants (${proj.application_count ?? 0})`}
                      </button>
                      {proj.status !== "OPEN" && (
                        <button
                          type="button"
                          onClick={() => {
                            setChatProjectId(proj.id);
                            setTab("chat");
                          }}
                          className="kp-btn kp-btn-outline kp-btn-sm"
                        >
                          Open Chat
                        </button>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="kp-divider-top kp-stack-sm">
                        {apps.length === 0 ? (
                          <p className="muted" style={{ margin: 0 }}>
                            No applicants yet.
                          </p>
                        ) : (
                          apps.map((app) => (
                            <div key={app.id} className="kp-subpanel kp-stack-sm">
                              <div className="kp-between">
                                <div>
                                  <strong style={{ fontSize: "0.88rem" }}>
                                    {app.freelancer_name}
                                  </strong>
                                  <span className="muted" style={{ marginLeft: "0.5rem", fontSize: "0.78rem" }}>
                                    {app.freelancer_email}
                                  </span>
                                </div>
                                <span className="kp-badge kp-badge-neutral">{app.status}</span>
                              </div>
                              {app.freelancer_bio && (
                                <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>
                                  Bio: {app.freelancer_bio}
                                </p>
                              )}
                              {app.freelancer_resume_url && (
                                <a
                                  href={app.freelancer_resume_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ fontSize: "0.8rem" }}
                                >
                                  View Resume ↗
                                </a>
                              )}
                              <div className="kp-panel" style={{ padding: "0.75rem", fontSize: "0.86rem" }}>
                                {app.cover_letter}
                              </div>
                              <div className="kp-row">
                                <input
                                  type="text"
                                  placeholder="Optional client comment..."
                                  value={commentDrafts[app.id] ?? app.client_comment ?? ""}
                                  onChange={(e) =>
                                    setCommentDrafts((prev) => ({
                                      ...prev,
                                      [app.id]: e.target.value,
                                    }))
                                  }
                                  className="kp-input"
                                  style={{ flex: 1, minWidth: "160px" }}
                                />
                                {proj.status === "OPEN" && app.status === "PENDING" && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleReviewApplication(proj.id, app.id, "ACCEPTED")
                                      }
                                      className="kp-btn kp-btn-success kp-btn-sm"
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleReviewApplication(proj.id, app.id, "REJECTED")
                                      }
                                      className="kp-btn kp-btn-danger kp-btn-sm"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleReviewApplication(proj.id, app.id)}
                                  className="kp-btn kp-btn-secondary kp-btn-sm"
                                >
                                  Save Comment
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === "chat" && (
        <ChatWorkspace
          token={token}
          currentUserId={profile.user_id}
          role="CLIENT"
          initialProjectId={chatProjectId}
        />
      )}

      {tab === "history" && <HistoryPanel token={token} role="CLIENT" />}
    </div>
  );
}
