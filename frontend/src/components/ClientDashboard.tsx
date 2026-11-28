import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  KeyRound,
  MessageSquare,
  Plus,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  apiRequest,
  ChatMessage,
  DeliverableCriterion,
  KaspaBalance,
  Project,
  ProjectApplication,
  UserProfile,
} from "../lib/api";
import {
  extractProjectCriteria,
  extractSubmissionReview,
  formatDescriptionWithCriteria,
  inferArtifactType,
  PRESET_CRITERIA,
  stripCriteriaFromDescription,
} from "../lib/criteria";
import ChatWorkspace from "./ChatWorkspace";
import HistoryPanel from "./HistoryPanel";
import KaspaTelemetryPanel from "./KaspaTelemetryPanel";
import { SubmissionReviewPanel } from "./SubmissionReviewPanel";
import {
  Badge,
  Banner,
  Button,
  Card,
  CopyText,
  GuardrailBanner,
  Input,
  StatusBadge,
  Textarea,
} from "./ui";

export type ClientTab = "wallet" | "projects" | "chat" | "telemetry" | "history";

interface ClientDashboardProps {
  token: string;
  profile: UserProfile;
  activeTab: ClientTab;
  onSelectTab: (tab: ClientTab) => void;
  onProfileChange: (profile: UserProfile) => void;
  onCountsChange?: (counts: Record<string, number>) => void;
}

export default function ClientDashboard({
  token,
  profile,
  activeTab,
  onSelectTab,
  onProfileChange,
  onCountsChange,
}: ClientDashboardProps) {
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

  const [clientName, setClientName] = useState(profile.name || "");
  const [clientBio, setClientBio] = useState(profile.bio || "");
  const [clientAvatar, setClientAvatar] = useState<File | null>(null);
  const [savingClientProfile, setSavingClientProfile] = useState(false);
  const [clientProfileMsg, setClientProfileMsg] = useState<string | null>(null);
  const [clientProfileErr, setClientProfileErr] = useState<string | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projLink, setProjLink] = useState("");
  const [projPayment, setProjPayment] = useState("10");
  const [projFile, setProjFile] = useState<File | null>(null);
  const [criteria, setCriteria] = useState<DeliverableCriterion[]>([]);
  const [customCriterion, setCustomCriterion] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);
  const [projErr, setProjErr] = useState<string | null>(null);
  const [projMsg, setProjMsg] = useState<string | null>(null);

  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);
  const [applications, setApplications] = useState<Record<string, ProjectApplication[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const [reviewProjectId, setReviewProjectId] = useState<string | null>(null);
  const [openCardIds, setOpenCardIds] = useState<Record<string, boolean>>({});
  const [projectMessages, setProjectMessages] = useState<Record<string, ChatMessage[]>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [requestingChangesId, setRequestingChangesId] = useState<string | null>(null);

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
      onCountsChange?.({ projects: data.length });
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to load projects");
    }
  }, [token, onCountsChange]);

  const loadProjectMessages = useCallback(
    async (projectId: string) => {
      try {
        const msgs = await apiRequest<ChatMessage[]>(`/api/chats/${projectId}/messages`, token);
        setProjectMessages((prev) => ({ ...prev, [projectId]: msgs }));
      } catch {
        // project may not have a matched chat yet
      }
    },
    [token]
  );

  useEffect(() => {
    setKaspaAddress(profile.kaspa_address || "");
    setClientName(profile.name || "");
    setClientBio(profile.bio || "");
  }, [profile.kaspa_address, profile.name, profile.bio]);

  async function handleSaveClientProfile(e: FormEvent) {
    e.preventDefault();
    setSavingClientProfile(true);
    setClientProfileErr(null);
    setClientProfileMsg(null);
    try {
      const form = new FormData();
      if (clientName.trim()) form.append("name", clientName.trim());
      form.append("bio", clientBio);
      if (clientAvatar) form.append("avatar", clientAvatar);
      const updated = await apiRequest<UserProfile>("/api/profile", token, {
        method: "PUT",
        body: form,
      });
      onProfileChange(updated);
      setClientAvatar(null);
      setClientProfileMsg("Profile updated!");
    } catch (err) {
      setClientProfileErr(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingClientProfile(false);
    }
  }

  useEffect(() => {
    if (activeTab === "wallet") loadBalance();
    if (activeTab === "projects") loadProjects();
  }, [activeTab, loadBalance, loadProjects]);

  function togglePresetCriterion(preset: (typeof PRESET_CRITERIA)[number]) {
    setCriteria((prev) => {
      const exists = prev.some((c) => c.label.toLowerCase() === preset.label.toLowerCase());
      if (exists) {
        return prev.filter((c) => c.label.toLowerCase() !== preset.label.toLowerCase());
      }
      return [...prev, { ...preset, id: `preset-${Date.now()}-${Math.random()}` }];
    });
  }

  function addCustomCriterion() {
    const clean = customCriterion.trim();
    if (!clean) return;
    if (criteria.some((c) => c.label.toLowerCase() === clean.toLowerCase())) {
      setCustomCriterion("");
      return;
    }
    setCriteria((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        label: clean,
        required_for_payout: true,
        artifact_type: inferArtifactType(clean),
      },
    ]);
    setCustomCriterion("");
  }

  function toggleCriterionRequired(id: string) {
    setCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, required_for_payout: !c.required_for_payout } : c))
    );
  }

  function removeCriterion(id: string) {
    setCriteria((prev) => prev.filter((c) => c.id !== id));
  }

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
    setProjMsg(null);
    try {
      const form = new FormData();
      form.append("name", projName.trim());
      form.append("description", formatDescriptionWithCriteria(projDesc, criteria));
      form.append("payment_tkas", projPayment);
      form.append("deliverable_criteria", JSON.stringify(criteria));
      form.append("acceptance_criteria", JSON.stringify(criteria.map((c) => c.label)));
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
      setCriteria([]);
      setCustomCriterion("");
      setProjMsg("Project published with deliverable release criteria.");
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

  async function toggleSubmissionReview(projectId: string) {
    if (reviewProjectId === projectId) {
      setReviewProjectId(null);
      return;
    }
    setReviewProjectId(projectId);
    await loadProjectMessages(projectId);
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
        onSelectTab("chat");
      }
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to update application");
    }
  }

  async function handleApproveAndReleasePayout(
    projectId: string,
    submissionId: string,
    humanFeedback: string
  ) {
    setApprovingId(submissionId);
    setProjErr(null);
    setProjMsg(null);
    try {
      if (humanFeedback) {
        await apiRequest(`/api/chats/${projectId}/messages`, token, {
          method: "POST",
          body: JSON.stringify({ content: `[CLIENT_APPROVAL] ${humanFeedback}` }),
        });
      }
      const res = await apiRequest<{ tx_id: string; explorer_url: string; amount_tkas: number }>(
        `/api/submissions/${submissionId}/approve`,
        token,
        { method: "POST" }
      );
      setProjMsg(`Released ${res.amount_tkas} TKAS on Kaspa TN10! TX: ${res.tx_id}`);
      await Promise.all([loadProjects(), loadProjectMessages(projectId)]);
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to release Kaspa payout");
    } finally {
      setApprovingId(null);
    }
  }

  async function handleRequestChanges(projectId: string, humanFeedback: string) {
    setRequestingChangesId(projectId);
    setProjErr(null);
    setProjMsg(null);
    try {
      await apiRequest(`/api/chats/${projectId}/messages`, token, {
        method: "POST",
        body: JSON.stringify({ content: `[REQUEST_CHANGES] ${humanFeedback}` }),
      });
      setProjMsg("Change request & human feedback logged to the project chat thread.");
      await loadProjectMessages(projectId);
    } catch (err) {
      setProjErr(err instanceof Error ? err.message : "Failed to send change request");
    } finally {
      setRequestingChangesId(null);
    }
  }

  return (
    <div className="space-y-6">
      {activeTab === "wallet" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="space-y-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Kaspa Testnet-10 Wallet</h2>
                  <p className="text-xs text-slate-400">
                    Required to sign and broadcast instant TKAS payouts to freelancers.
                  </p>
                </div>
              </div>
              <Button
                tone="ghost"
                disabled={walletBusy}
                onClick={handleGenerateWallet}
                className="text-xs"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#49EACB]" />
                Generate TN10 Wallet
              </Button>
            </div>

            {walletErr && <Banner type="error">{walletErr}</Banner>}
            {walletMsg && <Banner type="success">{walletMsg}</Banner>}

            {generatedKey && (
              <Banner type="warning">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-xs uppercase tracking-wider">
                      Generated Testnet-10 Private Key (save a backup):
                    </strong>
                    <div className="flex items-center gap-2">
                      <Button
                        tone="ghost"
                        onClick={() => setShowGeneratedKey((prev) => !prev)}
                        className="px-2.5 py-1 text-xs"
                      >
                        {showGeneratedKey ? "Hide" : "Show"}
                      </Button>
                      <Button
                        tone="ghost"
                        onClick={() => {
                          navigator.clipboard?.writeText(generatedKey);
                          setCopiedKey(true);
                          window.setTimeout(() => setCopiedKey(false), 2000);
                        }}
                        className="px-2.5 py-1 text-xs"
                      >
                        {copiedKey ? "Copied!" : "Copy"}
                      </Button>
                    </div>
                  </div>
                  <div className="break-all rounded-lg bg-[#0B0F17] p-2.5 font-mono text-xs text-white">
                    {showGeneratedKey ? generatedKey : "•".repeat(32)}
                  </div>
                </div>
              </Banner>
            )}

            <form onSubmit={handleSaveWallet} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Testnet-10 Address (kaspatest:...)
                </label>
                <Input
                  type="text"
                  placeholder="kaspatest:..."
                  value={kaspaAddress}
                  onChange={(e) => setKaspaAddress(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Testnet-10 Private Key (64-char hex){" "}
                  {profile.has_private_key && (
                    <span className="ml-1 text-[#10B981]">· Key stored on file</span>
                  )}
                </label>
                <Input
                  type="password"
                  placeholder={
                    profile.has_private_key
                      ? "Leave blank to keep existing key"
                      : "Paste Testnet-10 private key hex"
                  }
                  value={kaspaPrivateKey}
                  onChange={(e) => setKaspaPrivateKey(e.target.value)}
                  className="font-mono"
                />
              </div>

              <Button type="submit" disabled={walletBusy}>
                {walletBusy ? "Saving..." : "Save Wallet"}
              </Button>
            </form>
          </Card>

          <Card className="flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">
                  Live TN10 Balance
                </h3>
                <button
                  type="button"
                  onClick={loadBalance}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
              </div>

              <div className="rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4">
                <div className="font-mono text-3xl font-black text-[#49EACB]">
                  {balance ? `${balance.balance_tkas} TKAS` : "—"}
                </div>
                <div className="mt-1.5 font-mono text-xs text-slate-400">
                  UTXOs: {balance?.utxo_count ?? 0} · Network: testnet-10
                </div>
                {balance?.error && (
                  <p className="mt-2 text-xs text-[#F59E0B]">{balance.error}</p>
                )}
              </div>
            </div>

            <a
              href="https://faucet-tn10.kaspanet.io/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#49EACB]/40 bg-[#49EACB]/10 px-3.5 py-2.5 text-xs font-semibold text-[#49EACB] transition hover:bg-[#49EACB]/20"
            >
              Get Free Testnet-10 TKAS from Faucet
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Card>

          {/* Client Profile & Avatar */}
          <Card className="space-y-4 lg:col-span-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Client Profile</h2>
                <p className="text-xs text-slate-400">
                  Update your display name, bio, and profile picture.
                </p>
              </div>
            </div>

            {clientProfileErr && <Banner type="error">{clientProfileErr}</Banner>}
            {clientProfileMsg && <Banner type="success">{clientProfileMsg}</Banner>}

            <form onSubmit={handleSaveClientProfile} className="grid gap-4 md:grid-cols-2">
              <div className="flex items-center gap-4 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5 md:col-span-2">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.name || "Avatar"}
                    className="h-14 w-14 rounded-full object-cover ring-2 ring-[#49EACB]/40"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#49EACB]/15 text-lg font-black text-[#49EACB] ring-1 ring-[#49EACB]/30">
                    {(profile.name || profile.email || "C")[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Profile Picture
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setClientAvatar(e.target.files?.[0] || null)}
                    className="w-full rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-1.5 text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#49EACB]/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#49EACB]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Display Name
                </label>
                <Input
                  type="text"
                  placeholder="Your name or organization"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Bio / Company Overview
                </label>
                <Input
                  type="text"
                  placeholder="Building Web3 & AI products on Kaspa..."
                  value={clientBio}
                  onChange={(e) => setClientBio(e.target.value)}
                />
              </div>

              <div className="md:col-span-2">
                <Button type="submit" disabled={savingClientProfile}>
                  {savingClientProfile ? "Saving..." : "Save Profile"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {activeTab === "projects" && (
        <div className="space-y-5">
          <GuardrailBanner />

          {projErr && <Banner type="error">{projErr}</Banner>}
          {projMsg && <Banner type="success">{projMsg}</Banner>}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Add Project Form with Deliverable / Milestone Release Criteria */}
            <Card className="h-fit space-y-4 lg:col-span-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#49EACB]/15 text-[#49EACB]">
                  <PlusCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Add Project</h2>
                  <p className="text-xs text-slate-400">
                    Define scope, TKAS bounty &amp; deliverable release criteria
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateProject} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Project Name
                  </label>
                  <Input
                    type="text"
                    required
                    placeholder="Build a Kaspa price ticker widget"
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Description
                  </label>
                  <Textarea
                    rows={3}
                    required
                    placeholder="Scope, deliverables, and acceptance criteria..."
                    value={projDesc}
                    onChange={(e) => setProjDesc(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Payment (TKAS)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={projPayment}
                    onChange={(e) => setProjPayment(e.target.value)}
                    className="font-mono"
                  />
                </div>

                {/* Deliverable / Milestone Criteria Builder */}
                <div className="space-y-2.5 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Deliverable / Milestone Criteria
                    </span>
                    <span className="font-mono text-[11px] text-[#49EACB]">
                      {criteria.filter((c) => c.required_for_payout).length} required
                    </span>
                  </div>

                  {/* Quick-select preset chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_CRITERIA.map((preset) => {
                      const active = criteria.some(
                        (c) => c.label.toLowerCase() === preset.label.toLowerCase()
                      );
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => togglePresetCriterion(preset)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "border-[#49EACB]/50 bg-[#49EACB]/15 text-[#49EACB]"
                              : "border-[#1E293B] bg-[#131A26] text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected criteria list with Required vs Optional toggle */}
                  {criteria.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {criteria.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#1E293B] bg-[#131A26] px-2.5 py-1.5 text-xs"
                        >
                          <span className="min-w-0 flex-1 truncate text-slate-200">{c.label}</span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleCriterionRequired(c.id)}
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                                c.required_for_payout
                                  ? "border-[#49EACB]/40 bg-[#49EACB]/15 text-[#49EACB]"
                                  : "border-slate-700 bg-slate-800 text-slate-400"
                              }`}
                              title="Toggle Required for Payout vs Optional / Advisory"
                            >
                              {c.required_for_payout ? "Required for Payout" : "Optional / Advisory"}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeCriterion(c.id)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                              aria-label="Remove criterion"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add custom criterion */}
                  <div className="flex items-center gap-2 pt-1">
                    <Input
                      type="text"
                      placeholder="Add custom milestone criterion..."
                      value={customCriterion}
                      onChange={(e) => setCustomCriterion(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomCriterion();
                        }
                      }}
                      className="py-1.5 text-xs"
                    />
                    <Button
                      type="button"
                      tone="ghost"
                      onClick={addCustomCriterion}
                      className="px-2.5 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    External Reference Link (optional)
                  </label>
                  <Input
                    type="url"
                    placeholder="https://figma.com/..."
                    value={projLink}
                    onChange={(e) => setProjLink(e.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Attachment File (optional)
                  </label>
                  <input
                    type="file"
                    onChange={(e) => setProjFile(e.target.files?.[0] || null)}
                    className="w-full rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#49EACB]/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#49EACB]"
                  />
                </div>

                <Button type="submit" disabled={creatingProj} className="w-full">
                  {creatingProj ? "Posting..." : "Post Project"}
                </Button>
              </form>
            </Card>

            {/* Manage Projects List (active only; completed projects live under Previous Work) */}
            <div className="space-y-4 lg:col-span-7">
              {(() => {
                const activeProjects = projects.filter((p) => p.status !== "COMPLETED");
                const completedCount = projects.length - activeProjects.length;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="h-5 w-5 text-[#49EACB]" />
                        <h2 className="text-lg font-bold text-white">
                          Manage Projects ({activeProjects.length})
                        </h2>
                      </div>
                      <div className="flex items-center gap-3">
                        {completedCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onSelectTab("history")}
                            className="text-xs font-semibold text-slate-400 hover:text-[#49EACB]"
                          >
                            {completedCount} completed in Previous Work →
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={loadProjects}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#49EACB] hover:underline"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Refresh
                        </button>
                      </div>
                    </div>

                    {activeProjects.length === 0 ? (
                      <Card className="py-10 text-center text-sm text-slate-400">
                        {completedCount > 0
                          ? "All projects are completed and moved to Previous Work."
                          : "No projects posted yet. Create your first micro-project on the left."}
                      </Card>
                    ) : (
                      <div className="space-y-4">
                        {activeProjects.map((proj) => {
                    const isCardOpen = Boolean(openCardIds[proj.id]);
                    const isExpanded = expandedProjectId === proj.id;
                    const isReviewOpen = reviewProjectId === proj.id;
                    const apps = applications[proj.id] || [];
                    const projCriteria = extractProjectCriteria(proj);
                    const msgs = projectMessages[proj.id] || [];
                    const review = extractSubmissionReview(proj, msgs);

                    return (
                      <Card key={proj.id} className="space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              const next = !isCardOpen;
                              setOpenCardIds((prev) => ({
                                ...prev,
                                [proj.id]: next,
                              }));
                              if (next && proj.status !== "OPEN") {
                                setReviewProjectId(proj.id);
                                loadProjectMessages(proj.id);
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#1E293B] bg-[#0B0F17] text-slate-300">
                              {isCardOpen ? (
                                <ChevronDown className="h-4 w-4 text-[#49EACB]" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <h3 className="truncate text-base font-bold text-white">{proj.name}</h3>
                              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                                <span>ID:</span>
                                <CopyText value={proj.id} truncate={12} />
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-2">
                            <Badge>{proj.payment_tkas} TKAS</Badge>
                            <StatusBadge status={proj.status} />
                          </div>
                        </div>

                        {isCardOpen && (
                          <>
                            <p className="text-sm text-slate-300">
                              {stripCriteriaFromDescription(proj.description)}
                            </p>

                        {/* Release Criteria Chips */}
                        {projCriteria.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {projCriteria.map((c) => (
                              <span
                                key={c.id}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                                  c.required_for_payout
                                    ? "border-[#49EACB]/30 bg-[#49EACB]/10 text-[#49EACB]"
                                    : "border-[#1E293B] bg-[#0B0F17] text-slate-400"
                                }`}
                              >
                                {c.label}
                                <span className="opacity-70">
                                  ({c.required_for_payout ? "Req" : "Opt"})
                                </span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3 border-t border-[#1E293B] pt-3 text-xs">
                          {proj.external_link && (
                            <a
                              href={proj.external_link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
                            >
                              External Link <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {proj.attachment_url && (
                            <a
                              href={proj.attachment_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
                            >
                              Attachment <ExternalLink className="h-3 w-3" />
                            </a>
                          )}

                          <div className="ml-auto flex flex-wrap items-center gap-2">
                            <Button
                              tone="ghost"
                              onClick={() => toggleApplicants(proj.id)}
                              className="px-3 py-1.5 text-xs"
                            >
                              {isExpanded
                                ? "Hide Applicants"
                                : `View Applicants (${proj.application_count ?? 0})`}
                            </Button>

                            {proj.status !== "OPEN" && (
                              <>
                                <Button
                                  tone="violet"
                                  onClick={() => toggleSubmissionReview(proj.id)}
                                  className="px-3 py-1.5 text-xs"
                                >
                                  {isReviewOpen ? "Hide AI Review" : "AI Review & Payout"}
                                </Button>
                                <Button
                                  tone="primary"
                                  onClick={() => {
                                    setChatProjectId(proj.id);
                                    onSelectTab("chat");
                                  }}
                                  className="px-3 py-1.5 text-xs"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  Open Chat
                                </Button>
                              </>
                            )}
                          </div>
                        </div>

                        {isReviewOpen && (
                          <div className="border-t border-[#1E293B] pt-3">
                            {review ? (
                              <SubmissionReviewPanel
                                token={token}
                                project={proj}
                                review={review}
                                approving={approvingId === review.submissionId}
                                requestingChanges={requestingChangesId === proj.id}
                                onApproveAndPay={(subId, fb) =>
                                  handleApproveAndReleasePayout(proj.id, subId, fb)
                                }
                                onRequestChanges={(fb) => handleRequestChanges(proj.id, fb)}
                              />
                            ) : (
                              <div className="rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4 text-xs text-slate-400">
                                No deliverable submission yet for this project. Once the freelancer
                                submits deliverables, the 4-stage pipeline, criteria scorecard, and
                                Kaspa TN10 settlement controls will appear here.
                              </div>
                            )}
                          </div>
                        )}

                        {isExpanded && (
                          <div className="space-y-3 border-t border-[#1E293B] pt-3">
                            {apps.length === 0 ? (
                              <p className="text-xs text-slate-400">No applicants yet.</p>
                            ) : (
                              apps.map((app) => (
                                <div
                                  key={app.id}
                                  className="space-y-3 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                      {app.freelancer_avatar_url ? (
                                        <img
                                          src={app.freelancer_avatar_url}
                                          alt={app.freelancer_name}
                                          className="h-9 w-9 rounded-full object-cover ring-1 ring-[#49EACB]/40"
                                        />
                                      ) : (
                                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#49EACB]/15 text-xs font-bold text-[#49EACB]">
                                          {app.freelancer_name[0]?.toUpperCase() || "F"}
                                        </div>
                                      )}
                                      <div>
                                        <strong className="text-sm text-white">
                                          {app.freelancer_name}
                                        </strong>
                                        <span className="ml-2 text-xs text-slate-400">
                                          {app.freelancer_email}
                                        </span>
                                      </div>
                                    </div>
                                    <StatusBadge status={app.status} />
                                  </div>

                                  {app.freelancer_bio && (
                                    <p className="text-xs text-slate-400">
                                      Bio: {app.freelancer_bio}
                                    </p>
                                  )}

                                  {/* Highlighted Skills & AI Junk-File / Suggestions Check */}
                                  {app.freelancer_skills_analysis && (
                                    <div className="space-y-2 rounded-lg border border-[#1E293B] bg-[#131A26] p-3 text-xs">
                                      {app.freelancer_skills_analysis.skills.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-semibold text-slate-400">
                                            Highlighted Skills:
                                          </span>
                                          {app.freelancer_skills_analysis.skills.map((skill) => (
                                            <Badge key={skill}>{skill}</Badge>
                                          ))}
                                        </div>
                                      )}

                                      {app.freelancer_skills_analysis.is_junk_file && (
                                        <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2 text-[#F59E0B]">
                                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                          <div>
                                            <strong>AI Resume Alert:</strong>{" "}
                                            {app.freelancer_skills_analysis.junk_reason ||
                                              "Uploaded file appears to be junk or low-signal."}
                                          </div>
                                        </div>
                                      )}

                                      {app.freelancer_skills_analysis.suggested_skills.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="inline-flex items-center gap-1 font-semibold text-[#8B5CF6]">
                                            <Sparkles className="h-3 w-3" />
                                            AI Suggested Skills:
                                          </span>
                                          {app.freelancer_skills_analysis.suggested_skills.map(
                                            (skill) => (
                                              <span
                                                key={skill}
                                                className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-2 py-0.5 text-[11px] font-semibold text-[#8B5CF6]"
                                              >
                                                + {skill}
                                              </span>
                                            )
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {app.freelancer_resume_url && (
                                    <a
                                      href={app.freelancer_resume_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
                                    >
                                      View Resume <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}

                                  <div className="rounded-lg border border-[#1E293B] bg-[#131A26] p-3 text-sm text-slate-200">
                                    {app.cover_letter}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <Input
                                      type="text"
                                      placeholder="Optional client comment..."
                                      value={commentDrafts[app.id] ?? app.client_comment ?? ""}
                                      onChange={(e) =>
                                        setCommentDrafts((prev) => ({
                                          ...prev,
                                          [app.id]: e.target.value,
                                        }))
                                      }
                                      className="min-w-[180px] flex-1 py-1.5 text-xs"
                                    />
                                    {proj.status === "OPEN" && app.status === "PENDING" && (
                                      <>
                                        <Button
                                          tone="emerald"
                                          onClick={() =>
                                            handleReviewApplication(proj.id, app.id, "ACCEPTED")
                                          }
                                          className="px-3 py-1.5 text-xs"
                                        >
                                          <Check className="h-3.5 w-3.5" />
                                          Accept
                                        </Button>
                                        <Button
                                          tone="danger"
                                          onClick={() =>
                                            handleReviewApplication(proj.id, app.id, "REJECTED")
                                          }
                                          className="px-3 py-1.5 text-xs"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                          Reject
                                        </Button>
                                      </>
                                    )}
                                    <Button
                                      tone="ghost"
                                      onClick={() => handleReviewApplication(proj.id, app.id)}
                                      className="px-3 py-1.5 text-xs"
                                    >
                                      Save Comment
                                    </Button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                          </>
                        )}
                      </Card>
                    );
                  })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {activeTab === "chat" && (
        <ChatWorkspace
          token={token}
          currentUserId={profile.user_id}
          role="CLIENT"
          initialProjectId={chatProjectId}
        />
      )}

      {activeTab === "telemetry" && <KaspaTelemetryPanel token={token} />}

      {activeTab === "history" && <HistoryPanel token={token} role="CLIENT" />}
    </div>
  );
}
