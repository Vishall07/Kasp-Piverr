import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { apiRequest, ChatSummary, KaspaBalance, Project, UserProfile } from "../lib/api";
import { extractProjectCriteria, stripCriteriaFromDescription } from "../lib/criteria";
import ChatWorkspace from "./ChatWorkspace";
import { DeliverableSubmissionForm } from "./DeliverableSubmissionForm";
import HistoryPanel from "./HistoryPanel";
import KaspaTelemetryPanel from "./KaspaTelemetryPanel";
import { Badge, Banner, Button, Card, Input, StatusBadge, Textarea } from "./ui";

export type FreelancerTab = "profile" | "find" | "submit" | "chat" | "telemetry" | "history";

interface FreelancerDashboardProps {
  token: string;
  profile: UserProfile;
  activeTab: FreelancerTab;
  onSelectTab: (tab: FreelancerTab) => void;
  onProfileChange: (profile: UserProfile) => void;
  onCountsChange?: (counts: Record<string, number>) => void;
}

export default function FreelancerDashboard({
  token,
  profile,
  activeTab,
  onSelectTab,
  onProfileChange,
  onCountsChange,
}: FreelancerDashboardProps) {
  const [displayName, setDisplayName] = useState(profile.name || "");
  const [bio, setBio] = useState(profile.bio || "");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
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

  const [activeChats, setActiveChats] = useState<ChatSummary[]>([]);
  const [selectedSubmitProjectId, setSelectedSubmitProjectId] = useState<string | null>(null);
  const [submittingWork, setSubmittingWork] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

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
      onCountsChange?.({ find: data.length });
    } catch (err) {
      setFindErr(err instanceof Error ? err.message : "Failed to load open projects");
    } finally {
      setLoadingProjects(false);
    }
  }, [token, onCountsChange]);

  const loadActiveSubmissions = useCallback(async () => {
    setSubmitErr(null);
    try {
      const [chats, allProjects] = await Promise.all([
        apiRequest<ChatSummary[]>("/api/chats", token),
        apiRequest<Project[]>("/api/projects", token),
      ]);
      setOpenProjects(allProjects);
      const inProgress = chats.filter((c) => c.project_status === "IN_PROGRESS");
      setActiveChats(inProgress);
      setSelectedSubmitProjectId((prev) =>
        prev && inProgress.some((c) => c.project_id === prev)
          ? prev
          : inProgress[0]?.project_id ?? null
      );
      onCountsChange?.({ submit: inProgress.length });
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to load active assignments");
    }
  }, [token, onCountsChange]);

  useEffect(() => {
    setDisplayName(profile.name || "");
    setBio(profile.bio || "");
    setKaspaAddress(profile.kaspa_address || "");
  }, [profile.name, profile.bio, profile.kaspa_address]);

  useEffect(() => {
    if (activeTab === "profile") loadBalance();
    if (activeTab === "find") loadOpenProjects();
    if (activeTab === "submit") loadActiveSubmissions();
  }, [activeTab, loadBalance, loadOpenProjects, loadActiveSubmissions]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileErr(null);
    setProfileMsg(null);
    try {
      const form = new FormData();
      if (displayName.trim()) form.append("name", displayName.trim());
      form.append("bio", bio);
      if (resumeFile) form.append("resume", resumeFile);
      if (avatarFile) form.append("avatar", avatarFile);

      const updated = await apiRequest<UserProfile>("/api/profile", token, {
        method: "PUT",
        body: form,
      });
      onProfileChange(updated);
      setResumeFile(null);
      setAvatarFile(null);
      setProfileMsg("Profile updated & skills analyzed!");
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSavingProfile(false);
    }
  }

  function addSuggestedSkillToBio(skill: string) {
    setBio((prev) => {
      const clean = prev.trim();
      if (clean.toLowerCase().includes(skill.toLowerCase())) return prev;
      return clean ? `${clean}, ${skill}` : `Skills: ${skill}`;
    });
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

  async function handleDeliverableSubmit(formData: FormData) {
    if (!selectedSubmitProjectId) return;
    setSubmittingWork(true);
    setSubmitErr(null);
    setSubmitNotice(null);
    try {
      const res = await apiRequest<{
        ai_outcome: string;
        payout_error?: string | null;
      }>(`/api/projects/${selectedSubmitProjectId}/submit`, token, {
        method: "POST",
        body: formData,
      });

      if (res.payout_error) {
        setSubmitNotice(
          `AI Verdict: ${res.ai_outcome}. Auto-payout note: ${res.payout_error}. Client can approve & release payout from Manage Projects or Chat.`
        );
      } else {
        setSubmitNotice(`Deliverables submitted! AI Verdict: ${res.ai_outcome}`);
      }
      await loadActiveSubmissions();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to submit deliverables");
    } finally {
      setSubmittingWork(false);
    }
  }

  const selectedChat =
    activeChats.find((c) => c.project_id === selectedSubmitProjectId) || null;
  const selectedProjectObj: Project | null = selectedChat
    ? openProjects.find((p) => p.id === selectedChat.project_id) || {
        id: selectedChat.project_id,
        client_id: selectedChat.counterparty_id,
        client_name: selectedChat.counterparty_name,
        name: selectedChat.project_name,
        description: selectedChat.project_description || "",
        attachment_url: null,
        external_link: null,
        payment_tkas: selectedChat.payment_tkas,
        status: selectedChat.project_status,
        created_at: null,
      }
    : null;

  return (
    <div className="space-y-6">
      {activeTab === "profile" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Freelancer Profile</h2>
                <p className="text-xs text-slate-400">
                  Showcase your skills &amp; resume when applying to micro-projects.
                </p>
              </div>
            </div>

            {profileErr && <Banner type="error">{profileErr}</Banner>}
            {profileMsg && <Banner type="success">{profileMsg}</Banner>}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.name || "Avatar"}
                    className="h-14 w-14 rounded-full object-cover ring-2 ring-[#49EACB]/40"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#49EACB]/15 text-lg font-black text-[#49EACB] ring-1 ring-[#49EACB]/30">
                    {(profile.name || profile.email || "F")[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Profile Picture
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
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
                  placeholder="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Bio &amp; Skills
                </label>
                <Textarea
                  rows={4}
                  placeholder="Full-stack Rust/TypeScript developer experienced with Kaspa..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Resume (PDF / DOCX / TXT){" "}
                  {profile.resume_url && (
                    <a
                      href={profile.resume_url}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 inline-flex items-center gap-1 normal-case text-[#49EACB] hover:underline"
                    >
                      View current resume <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </label>
                <input
                  type="file"
                  onChange={(e) => setResumeFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#49EACB]/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#49EACB]"
                />
              </div>

              {profile.skills_analysis && (
                <div className="space-y-3 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5 text-xs">
                  {profile.skills_analysis.is_junk_file && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-[#F59E0B]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <strong className="block">AI File Quality Alert</strong>
                        <span>
                          {profile.skills_analysis.junk_reason ||
                            "Uploaded file appears to be junk or low-signal."}
                        </span>
                      </div>
                    </div>
                  )}

                  {profile.skills_analysis.skills.length > 0 && (
                    <div>
                      <p className="mb-1.5 font-semibold uppercase tracking-wider text-slate-400">
                        Highlighted Skills
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {profile.skills_analysis.skills.map((skill) => (
                          <Badge key={skill}>{skill}</Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {profile.skills_analysis.suggested_skills.length > 0 && (
                    <div>
                      <p className="mb-1.5 flex items-center gap-1 font-semibold uppercase tracking-wider text-[#8B5CF6]">
                        <Sparkles className="h-3.5 w-3.5" />
                        AI Suggested Skills to Add (click to add to bio)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {profile.skills_analysis.suggested_skills.map((skill) => (
                          <button
                            key={skill}
                            type="button"
                            onClick={() => addSuggestedSkillToBio(skill)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#8B5CF6] transition hover:bg-[#8B5CF6]/20"
                          >
                            <Plus className="h-3 w-3" />
                            {skill}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? "Saving..." : "Save Profile"}
              </Button>
            </form>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Kaspa Payout Address</h2>
                  <p className="text-xs text-slate-400">
                    Public Testnet-10 address where you receive TKAS earnings.
                  </p>
                </div>
              </div>
              <Button
                tone="ghost"
                disabled={savingProfile}
                onClick={handleGenerateAddress}
                className="text-xs"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#49EACB]" />
                Generate TN10 Address
              </Button>
            </div>

            {generatedKey && (
              <Banner type="warning">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-xs uppercase tracking-wider">
                      Save your generated private key (not stored for Freelancers):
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

            <form onSubmit={handleSaveKaspaAddress} className="space-y-3">
              <Input
                type="text"
                placeholder="kaspatest:..."
                value={kaspaAddress}
                onChange={(e) => setKaspaAddress(e.target.value)}
                className="font-mono"
              />
              <Button type="submit" disabled={savingProfile}>
                Save Payout Address
              </Button>
            </form>

            <div className="flex items-center justify-between rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live Testnet-10 Balance
                </div>
                <div className="mt-1 font-mono text-2xl font-black text-[#49EACB]">
                  {balance ? `${balance.balance_tkas} TKAS` : "—"}
                </div>
                <div className="mt-0.5 font-mono text-xs text-slate-400">
                  UTXOs: {balance?.utxo_count ?? 0}
                </div>
              </div>
              <button
                type="button"
                onClick={loadBalance}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>
          </Card>
        </div>
      )}

      {activeTab === "find" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Search className="h-5 w-5 text-[#49EACB]" />
              <div>
                <h2 className="text-lg font-bold text-white">Open Projects</h2>
                <p className="text-xs text-slate-400">
                  Browse available micro-projects, review release criteria, and apply.
                </p>
              </div>
            </div>
            <Button tone="ghost" onClick={loadOpenProjects} className="px-3 py-1.5 text-xs">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>

          {findErr && <Banner type="error">{findErr}</Banner>}

          {loadingProjects ? (
            <Card className="py-10 text-center text-sm text-slate-400">
              Loading open projects...
            </Card>
          ) : openProjects.length === 0 ? (
            <Card className="py-10 text-center text-sm text-slate-400">
              No open projects right now. Check back soon!
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {openProjects.map((proj) => {
                const projCriteria = extractProjectCriteria(proj);
                return (
                  <Card key={proj.id} className="flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-base font-bold text-white">{proj.name}</h3>
                        <Badge>{proj.payment_tkas} TKAS</Badge>
                      </div>
                      <p className="text-xs text-slate-400">
                        Client:{" "}
                        <span className="text-slate-200">{proj.client_name || "Anonymous"}</span>
                      </p>
                      <p className="text-sm text-slate-300">
                        {stripCriteriaFromDescription(proj.description)}
                      </p>

                      {projCriteria.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {projCriteria.map((c) => (
                            <span
                              key={c.id}
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                c.required_for_payout
                                  ? "border-[#49EACB]/30 bg-[#49EACB]/10 text-[#49EACB]"
                                  : "border-[#1E293B] bg-[#0B0F17] text-slate-400"
                              }`}
                            >
                              {c.label} ({c.required_for_payout ? "Req" : "Opt"})
                            </span>
                          ))}
                        </div>
                      )}

                      {(proj.external_link || proj.attachment_url) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {proj.external_link && (
                            <a
                              href={proj.external_link}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
                            >
                              Reference Link <ExternalLink className="h-3 w-3" />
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
                        </div>
                      )}
                    </div>

                    <div className="border-t border-[#1E293B] pt-3">
                      {proj.has_applied ? (
                        <StatusBadge status={`Applied (${proj.my_application_status})`} />
                      ) : (
                        <Button
                          onClick={() => setApplyProject(proj)}
                          className="px-3.5 py-1.5 text-xs"
                        >
                          Apply Now
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "submit" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Upload className="h-5 w-5 text-[#49EACB]" />
              <div>
                <h2 className="text-lg font-bold text-white">Project Deliverable Submission</h2>
                <p className="text-xs text-slate-400">
                  Map your test links, video walkthrough, and build logs to each milestone
                  criterion.
                </p>
              </div>
            </div>
            <Button tone="ghost" onClick={loadActiveSubmissions} className="px-3 py-1.5 text-xs">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>

          {submitErr && <Banner type="error">{submitErr}</Banner>}
          {submitNotice && (
            <Banner type="success">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{submitNotice}</span>
                <Button
                  tone="ghost"
                  onClick={() => onSelectTab("chat")}
                  className="px-2.5 py-1 text-xs"
                >
                  View in Chat →
                </Button>
              </div>
            </Banner>
          )}

          {activeChats.length === 0 ? (
            <Card className="py-10 text-center text-sm text-slate-400">
              No active in-progress assignments yet. Apply to an open project in{" "}
              <button
                type="button"
                onClick={() => onSelectTab("find")}
                className="font-semibold text-[#49EACB] hover:underline"
              >
                Find Work
              </button>{" "}
              to get matched.
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="h-fit space-y-2 lg:col-span-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Active Assignments ({activeChats.length})
                </p>
                <div className="space-y-2">
                  {activeChats.map((chat) => {
                    const active = chat.project_id === selectedSubmitProjectId;
                    return (
                      <button
                        key={chat.project_id}
                        type="button"
                        onClick={() => setSelectedSubmitProjectId(chat.project_id)}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-[#49EACB]/50 bg-[#49EACB]/10"
                            : "border-[#1E293B] bg-[#0B0F17] hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="truncate text-sm text-white">
                            {chat.project_name}
                          </strong>
                          <span className="font-mono text-xs font-bold text-[#49EACB]">
                            {chat.payment_tkas} TKAS
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Client: {chat.counterparty_name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </Card>

              <Card className="space-y-4 lg:col-span-8">
                {selectedProjectObj ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                      <div>
                        <h3 className="text-base font-bold text-white">
                          {selectedProjectObj.name}
                        </h3>
                        <p className="text-xs text-slate-400">
                          Bounty:{" "}
                          <span className="font-mono font-semibold text-[#49EACB]">
                            {selectedProjectObj.payment_tkas} TKAS
                          </span>
                        </p>
                      </div>
                      <StatusBadge status={selectedProjectObj.status} />
                    </div>

                    <DeliverableSubmissionForm
                      project={selectedProjectObj}
                      submitting={submittingWork}
                      onSubmit={handleDeliverableSubmit}
                    />
                  </>
                ) : null}
              </Card>
            </div>
          )}
        </div>
      )}

      {activeTab === "chat" && (
        <ChatWorkspace token={token} currentUserId={profile.user_id} role="FREELANCER" />
      )}

      {activeTab === "telemetry" && <KaspaTelemetryPanel token={token} />}

      {activeTab === "history" && <HistoryPanel token={token} role="FREELANCER" />}

      {applyProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-lg space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-white">Apply to Project</h3>
                <p className="text-xs text-slate-400">
                  {applyProject.name} ·{" "}
                  <span className="font-mono text-[#49EACB]">{applyProject.payment_tkas} TKAS</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApplyProject(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleApply} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Cover Letter
                </label>
                <Textarea
                  rows={5}
                  required
                  placeholder="Explain why you're a great fit and how you'll deliver..."
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2.5">
                <Button tone="ghost" onClick={() => setApplyProject(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={applying}>
                  {applying ? "Submitting..." : "Submit Application"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
