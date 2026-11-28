import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  FileUp,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { apiRequest, ChatMessage, ChatSummary, FeedbackItem, Project, UserRole } from "../lib/api";
import { DeliverableSubmissionForm } from "./DeliverableSubmissionForm";
import {
  Badge,
  Banner,
  Button,
  Card,
  CopyText,
  Input,
  StatusBadge,
  VERDICT_META,
  VerdictBadge,
} from "./ui";

interface ChatWorkspaceProps {
  token: string;
  currentUserId: number;
  role: UserRole;
  initialProjectId?: string | null;
}

export default function ChatWorkspace({
  token,
  currentUserId,
  role,
  initialProjectId = null,
}: ChatWorkspaceProps) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(initialProjectId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);

  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submittingWork, setSubmittingWork] = useState(false);

  const [approvingId, setApprovingId] = useState<string | null>(null);

  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const selectedChat = chats.find((c) => c.project_id === selectedProjectId) || null;

  const loadChats = useCallback(async () => {
    try {
      const data = await apiRequest<ChatSummary[]>("/api/chats", token);
      setChats(data);
      setSelectedProjectId((prev) => {
        if (prev && data.some((c) => c.project_id === prev)) return prev;
        if (initialProjectId && data.some((c) => c.project_id === initialProjectId)) {
          return initialProjectId;
        }
        return data[0]?.project_id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chats");
    } finally {
      setLoadingChats(false);
    }
  }, [token, initialProjectId]);

  const loadMessages = useCallback(
    async (projectId: string) => {
      try {
        const [msgs, fbs] = await Promise.all([
          apiRequest<ChatMessage[]>(`/api/chats/${projectId}/messages`, token),
          apiRequest<FeedbackItem[]>(`/api/projects/${projectId}/feedback`, token),
        ]);
        setMessages(msgs);
        setFeedbackList(fbs);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load messages");
      }
    },
    [token]
  );

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  useEffect(() => {
    if (!selectedProjectId) {
      setMessages([]);
      setFeedbackList([]);
      return;
    }
    loadMessages(selectedProjectId);
    const interval = window.setInterval(() => {
      loadMessages(selectedProjectId);
      loadChats();
    }, 5000);
    return () => window.clearInterval(interval);
  }, [selectedProjectId, loadMessages, loadChats]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedProjectId]);

  async function handleSendText(e: FormEvent) {
    e.preventDefault();
    if (!selectedProjectId || !newMessage.trim()) return;
    setSending(true);
    setError(null);
    try {
      const created = await apiRequest<ChatMessage>(
        `/api/chats/${selectedProjectId}/messages`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ content: newMessage.trim() }),
        }
      );
      setMessages((prev) => [...prev, created]);
      setNewMessage("");
      await loadChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  }

  async function handleSubmitWork(form: FormData) {
    if (!selectedProjectId) return;
    setSubmittingWork(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        ai_outcome: string;
        payout_error?: string | null;
      }>(`/api/projects/${selectedProjectId}/submit`, token, {
        method: "POST",
        body: form,
      });

      setShowSubmitModal(false);

      if (res.payout_error) {
        setNotice(
          `AI Verdict: ${res.ai_outcome}. Auto-payout could not complete yet (${res.payout_error}). Client can click "Approve & Pay" once funded.`
        );
      } else {
        setNotice(`Submission recorded! AI Verdict: ${res.ai_outcome}`);
      }

      await Promise.all([loadMessages(selectedProjectId), loadChats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit project");
    } finally {
      setSubmittingWork(false);
    }
  }

  async function handleApproveAndPay(submissionId: string) {
    setApprovingId(submissionId);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ tx_id: string; explorer_url: string; amount_tkas: number }>(
        `/api/submissions/${submissionId}/approve`,
        token,
        { method: "POST" }
      );
      setNotice(`Paid ${res.amount_tkas} TKAS on Testnet-10! TX: ${res.tx_id}`);
      if (selectedProjectId) {
        await Promise.all([loadMessages(selectedProjectId), loadChats()]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payout failed");
    } finally {
      setApprovingId(null);
    }
  }

  async function handleSubmitFeedback(e: FormEvent) {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSubmittingFeedback(true);
    setError(null);
    try {
      await apiRequest(`/api/projects/${selectedProjectId}/feedback`, token, {
        method: "POST",
        body: JSON.stringify({
          rating: fbRating,
          comment: fbComment.trim() || null,
        }),
      });
      setFbComment("");
      setNotice("Feedback submitted!");
      await Promise.all([loadMessages(selectedProjectId), loadChats()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit feedback");
    } finally {
      setSubmittingFeedback(false);
    }
  }

  const alreadyLeftFeedback = feedbackList.some((f) => f.from_user_id === currentUserId);

  return (
    <div className="space-y-4">
      {error && <Banner type="error">{error}</Banner>}
      {notice && <Banner type="success">{notice}</Banner>}

      <div className="grid min-h-[640px] gap-4 lg:grid-cols-12">
        {/* Project Threads Sidebar */}
        <Card className="flex flex-col overflow-hidden p-0 lg:col-span-4">
          <div className="flex items-center justify-between border-b border-[#1E293B] px-4 py-3.5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#49EACB]" />
              <h2 className="text-sm font-bold text-white">Project Chats</h2>
            </div>
            <button
              type="button"
              onClick={loadChats}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
          </div>

          <div className="flex-1 divide-y divide-[#1E293B] overflow-y-auto">
            {loadingChats ? (
              <p className="p-4 text-xs text-slate-400">Loading chats...</p>
            ) : chats.length === 0 ? (
              <p className="p-5 text-xs leading-relaxed text-slate-400">
                No matched project chats yet.{" "}
                {role === "CLIENT"
                  ? "Accept an applicant to open a project chat."
                  : "Once a client accepts your application, the chat will appear here."}
              </p>
            ) : (
              chats.map((chat) => {
                const active = chat.project_id === selectedProjectId;
                return (
                  <button
                    key={chat.project_id}
                    type="button"
                    onClick={() => setSelectedProjectId(chat.project_id)}
                    className={`w-full px-4 py-3.5 text-left transition ${
                      active
                        ? "border-l-2 border-l-[#49EACB] bg-[#49EACB]/10"
                        : "hover:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="truncate text-sm font-semibold text-white">
                        {chat.project_name}
                      </strong>
                      <StatusBadge status={chat.project_status} />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs">
                      <span className="truncate text-slate-400">{chat.counterparty_name}</span>
                      <span className="font-mono font-semibold text-[#49EACB]">
                        {chat.payment_tkas} TKAS
                      </span>
                    </div>
                    {chat.last_message && (
                      <p className="mt-1.5 truncate text-xs text-slate-500">{chat.last_message}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Active Chat Thread Window */}
        <Card className="flex h-[640px] flex-col overflow-hidden p-0 lg:col-span-8">
          {!selectedChat ? (
            <div className="m-auto max-w-sm p-6 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
                <MessageSquare className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-white">No chat selected</p>
              <p className="mt-1 text-xs text-slate-400">
                Select a project chat on the left to view messages, deliverables, AI verdicts, and
                Kaspa TN10 payouts.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] bg-[#0B0F17]/60 px-5 py-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white">{selectedChat.project_name}</h3>
                    <StatusBadge status={selectedChat.project_status} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {role === "CLIENT" ? "Freelancer" : "Client"}:{" "}
                    <span className="text-slate-200">{selectedChat.counterparty_name}</span> ·{" "}
                    <span className="font-mono font-semibold text-[#49EACB]">
                      {selectedChat.payment_tkas} TKAS
                    </span>
                  </p>
                </div>

                {role === "FREELANCER" && selectedChat.project_status === "IN_PROGRESS" && (
                  <Button onClick={() => setShowSubmitModal(true)} className="px-3.5 py-1.5 text-xs">
                    <Upload className="h-3.5 w-3.5" />
                    Submit Project
                  </Button>
                )}
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {messages.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    No messages yet. Start the conversation below!
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === currentUserId;
                    const meta = msg.metadata_json || {};

                    if (msg.message_type === "SUBMISSION") {
                      const link = typeof meta.link === "string" ? meta.link : null;
                      const fileUrl = typeof meta.file_url === "string" ? meta.file_url : null;
                      return (
                        <div
                          key={msg.id}
                          className="space-y-2.5 rounded-xl border border-[#49EACB]/30 bg-[#0B0F17] p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#49EACB]">
                              <FileUp className="h-3.5 w-3.5" />
                              Deliverable Submission · {msg.sender_name}
                            </span>
                            <Badge>SUBMISSION</Badge>
                          </div>
                          <p className="text-sm text-slate-200">{msg.content}</p>
                          {(link || fileUrl) && (
                            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                              {link && (
                                <a
                                  href={link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#49EACB] hover:underline"
                                >
                                  Deliverable Link <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              {fileUrl && (
                                <a
                                  href={fileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#49EACB] hover:underline"
                                >
                                  Download Attached File <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }

                    if (msg.message_type === "AI_VERDICT") {
                      const outcome = String(meta.ai_outcome || "");
                      const submissionId =
                        typeof meta.submission_id === "string" ? meta.submission_id : null;
                      const humanApproved = Boolean(meta.human_approved);
                      const canManualApprove = Boolean(meta.can_manual_approve);
                      const payoutError =
                        typeof meta.payout_error === "string" ? meta.payout_error : null;

                      const verdictMeta = VERDICT_META[outcome] || {
                        label: outcome || "VERDICT",
                        color: "#94A3B8",
                        bg: "rgba(148,163,184,0.12)",
                        border: "rgba(148,163,184,0.35)",
                      };

                      const showApproveBtn =
                        role === "CLIENT" &&
                        selectedChat.project_status === "IN_PROGRESS" &&
                        !humanApproved &&
                        submissionId &&
                        (outcome === "NEEDS_HUMAN_APPROVAL" || canManualApprove);

                      return (
                        <div
                          key={msg.id}
                          className="space-y-3 rounded-xl border-2 p-4"
                          style={{
                            borderColor: verdictMeta.border,
                            backgroundColor: verdictMeta.bg,
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Bot className="h-4 w-4" style={{ color: verdictMeta.color }} />
                              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                                AI Verification Gate
                              </span>
                            </div>
                            <VerdictBadge verdict={outcome} />
                          </div>

                          <p className="rounded-lg border border-[#1E293B] bg-[#0B0F17]/80 px-3 py-2 text-sm text-slate-200">
                            {msg.content}
                          </p>

                          {payoutError && (
                            <p className="text-xs text-[#F59E0B]">
                              Auto-payout note: {payoutError}
                            </p>
                          )}

                          {showApproveBtn && (
                            <Button
                              tone="primary"
                              disabled={approvingId === submissionId}
                              onClick={() => handleApproveAndPay(submissionId)}
                              className="px-3.5 py-1.5 text-xs"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {approvingId === submissionId
                                ? "Sending Testnet-10 Payout..."
                                : `Approve & Pay ${selectedChat.payment_tkas} TKAS`}
                            </Button>
                          )}
                        </div>
                      );
                    }

                    if (msg.message_type === "PAYMENT") {
                      const explorerUrl =
                        typeof meta.explorer_url === "string" ? meta.explorer_url : null;
                      const txId = typeof meta.tx_id === "string" ? meta.tx_id : null;
                      return (
                        <div
                          key={msg.id}
                          className="space-y-2.5 rounded-xl border-2 border-[#49EACB]/60 bg-gradient-to-br from-[#49EACB]/15 via-[#131A26] to-[#10B981]/10 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#49EACB]">
                              <CheckCircle2 className="h-4 w-4" />
                              Kaspa Testnet-10 Payout Confirmed
                            </span>
                            <Badge color="#10B981">PAYMENT</Badge>
                          </div>
                          <p className="text-sm text-slate-100">{msg.content}</p>
                          {txId && (
                            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#1E293B] bg-[#0B0F17]/90 px-3 py-2 text-xs">
                              <span className="font-semibold text-slate-400">TXID</span>
                              <CopyText value={txId} truncate={24} />
                            </div>
                          )}
                          {explorerUrl && (
                            <a
                              href={explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
                            >
                              View on Kaspa Testnet-10 Explorer <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                      >
                        <span className="mb-1 text-[11px] font-medium text-slate-400">
                          {msg.sender_name}
                        </span>
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                            isMine
                              ? "rounded-br-sm border border-[#49EACB]/30 bg-[#49EACB]/15 text-slate-100"
                              : "rounded-bl-sm border border-[#1E293B] bg-[#0B0F17] text-slate-200"
                          }`}
                        >
                          {msg.content}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={feedEndRef} />
              </div>

              {/* Mutual Feedback (Completed projects) */}
              {selectedChat.project_status === "COMPLETED" && (
                <div className="space-y-3 border-t border-[#1E293B] bg-[#0B0F17]/70 px-5 py-3.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#49EACB]">
                    Mutual Project Feedback
                  </div>
                  {feedbackList.length > 0 && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {feedbackList.map((fb) => (
                        <div
                          key={fb.id}
                          className="rounded-lg border border-[#1E293B] bg-[#131A26] p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-xs text-white">{fb.from_name}</strong>
                            <span className="font-mono text-xs text-[#F59E0B]">
                              {"★".repeat(fb.rating)} ({fb.rating}/5)
                            </span>
                          </div>
                          {fb.comment && (
                            <p className="mt-1 text-xs text-slate-300">{fb.comment}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {!alreadyLeftFeedback && (
                    <form onSubmit={handleSubmitFeedback} className="flex flex-wrap items-center gap-2">
                      <select
                        value={fbRating}
                        onChange={(e) => setFbRating(Number(e.target.value))}
                        className="rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-[#49EACB]/70 focus:outline-none"
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r} Star{r > 1 ? "s" : ""}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="text"
                        placeholder={`Leave feedback for ${selectedChat.counterparty_name}...`}
                        value={fbComment}
                        onChange={(e) => setFbComment(e.target.value)}
                        className="min-w-[180px] flex-1 py-2 text-xs"
                      />
                      <Button
                        type="submit"
                        disabled={submittingFeedback}
                        className="px-3.5 py-2 text-xs"
                      >
                        {submittingFeedback ? "Saving..." : "Leave Feedback"}
                      </Button>
                    </form>
                  )}
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSendText}
                className="flex items-center gap-2.5 border-t border-[#1E293B] bg-[#0B0F17]/80 px-4 py-3"
              >
                <Input
                  type="text"
                  placeholder="Write a message..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  className="flex-1"
                />
                <Button type="submit" disabled={sending || !newMessage.trim()}>
                  <Send className="h-4 w-4" />
                  Send
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>

      {/* Deliverable Submission Modal */}
      {showSubmitModal && selectedChat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                Submit Project Deliverable · {selectedChat.project_name}
              </h3>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <DeliverableSubmissionForm
              project={
                {
                  id: selectedChat.project_id,
                  client_id: selectedChat.counterparty_id,
                  name: selectedChat.project_name,
                  description: selectedChat.project_description || "",
                  attachment_url: null,
                  external_link: null,
                  payment_tkas: selectedChat.payment_tkas,
                  status: selectedChat.project_status,
                  created_at: null,
                } satisfies Project
              }
              submitting={submittingWork}
              onSubmit={handleSubmitWork}
              onCancel={() => setShowSubmitModal(false)}
            />
          </Card>
        </div>
      )}
    </div>
  );
}
