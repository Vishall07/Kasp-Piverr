import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiRequest, ChatMessage, ChatSummary, FeedbackItem, UserRole } from "../lib/api";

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
  const [subLink, setSubLink] = useState("");
  const [subComments, setSubComments] = useState("");
  const [subFile, setSubFile] = useState<File | null>(null);
  const [submittingWork, setSubmittingWork] = useState(false);

  const [approvingId, setApprovingId] = useState<string | null>(null);

  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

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

  async function handleSubmitWork(e: FormEvent) {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSubmittingWork(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      if (subLink.trim()) form.append("link", subLink.trim());
      if (subComments.trim()) form.append("comments", subComments.trim());
      if (subFile) form.append("file", subFile);

      const res = await apiRequest<{
        ai_outcome: string;
        payout_error?: string | null;
      }>(`/api/projects/${selectedProjectId}/submit`, token, {
        method: "POST",
        body: form,
      });

      setShowSubmitModal(false);
      setSubLink("");
      setSubComments("");
      setSubFile(null);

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
    <div className="kp-stack">
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="success-banner">{notice}</div>}

      <div className="kp-chat-layout">
        <aside className="kp-chat-sidebar">
          <div className="kp-chat-sidebar-header">
            <strong style={{ fontSize: "0.9rem" }}>Project Chats</strong>
            <button type="button" onClick={loadChats} className="kp-link-btn">
              Refresh
            </button>
          </div>
          <div className="kp-chat-list">
            {loadingChats ? (
              <p className="muted" style={{ padding: "1rem" }}>
                Loading chats...
              </p>
            ) : chats.length === 0 ? (
              <p className="muted" style={{ padding: "1rem" }}>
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
                    className={`kp-chat-item ${active ? "active" : ""}`}
                  >
                    <div className="kp-between">
                      <strong style={{ fontSize: "0.88rem" }}>{chat.project_name}</strong>
                      <span
                        className={`kp-badge ${
                          chat.project_status === "COMPLETED" ? "kp-badge-green" : "kp-badge-amber"
                        }`}
                      >
                        {chat.project_status}
                      </span>
                    </div>
                    <div className="kp-between" style={{ marginTop: "0.25rem", fontSize: "0.78rem" }}>
                      <span className="muted">{chat.counterparty_name}</span>
                      <span style={{ color: "#49eacb", fontWeight: 600 }}>
                        {chat.payment_tkas} TKAS
                      </span>
                    </div>
                    {chat.last_message && (
                      <p
                        className="muted"
                        style={{
                          margin: "0.25rem 0 0",
                          fontSize: "0.76rem",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {chat.last_message}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="kp-chat-window">
          {!selectedChat ? (
            <div className="kp-empty" style={{ margin: "auto" }}>
              Select a project chat to view messages, deliverables, and payouts.
            </div>
          ) : (
            <>
              <div className="kp-chat-header">
                <div>
                  <h3 className="kp-title" style={{ fontSize: "1rem" }}>
                    {selectedChat.project_name}
                  </h3>
                  <p className="kp-subtitle">
                    {role === "CLIENT" ? "Freelancer" : "Client"}:{" "}
                    <span style={{ color: "#c9d1d9" }}>{selectedChat.counterparty_name}</span> ·{" "}
                    <span style={{ color: "#49eacb", fontWeight: 600 }}>
                      {selectedChat.payment_tkas} TKAS
                    </span>
                  </p>
                </div>

                {role === "FREELANCER" && selectedChat.project_status === "IN_PROGRESS" && (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="kp-btn kp-btn-primary kp-btn-sm"
                  >
                    Submit Project
                  </button>
                )}
              </div>

              <div className="kp-chat-feed">
                {messages.map((msg) => {
                  const isMine = msg.sender_id === currentUserId;
                  const meta = msg.metadata_json || {};

                  if (msg.message_type === "SUBMISSION") {
                    const link = typeof meta.link === "string" ? meta.link : null;
                    const fileUrl = typeof meta.file_url === "string" ? meta.file_url : null;
                    return (
                      <div key={msg.id} className="kp-card-submission kp-stack-sm">
                        <div className="kp-between" style={{ fontSize: "0.78rem" }}>
                          <strong style={{ color: "#79c0ff" }}>
                            Deliverable Submission · {msg.sender_name}
                          </strong>
                          <span className="kp-badge kp-badge-neutral">SUBMISSION</span>
                        </div>
                        <p style={{ margin: 0, fontSize: "0.88rem" }}>{msg.content}</p>
                        <div className="kp-row" style={{ fontSize: "0.8rem" }}>
                          {link && (
                            <a href={link} target="_blank" rel="noreferrer">
                              Deliverable Link ↗
                            </a>
                          )}
                          {fileUrl && (
                            <a href={fileUrl} target="_blank" rel="noreferrer">
                              Download Attached File ↗
                            </a>
                          )}
                        </div>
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

                    const badgeClass =
                      outcome === "APPROVED"
                        ? "kp-badge-green"
                        : outcome === "NEEDS_HUMAN_APPROVAL"
                          ? "kp-badge-amber"
                          : "kp-badge-red";

                    const showApproveBtn =
                      role === "CLIENT" &&
                      selectedChat.project_status === "IN_PROGRESS" &&
                      !humanApproved &&
                      submissionId &&
                      (outcome === "NEEDS_HUMAN_APPROVAL" || canManualApprove);

                    return (
                      <div key={msg.id} className="kp-card-verdict kp-stack-sm">
                        <div className="kp-between">
                          <strong style={{ fontSize: "0.8rem", color: "#c9d1d9" }}>
                            Simulated AI Verifier
                          </strong>
                          <span className={`kp-badge ${badgeClass}`}>{outcome}</span>
                        </div>
                        <p style={{ margin: 0, fontSize: "0.86rem", color: "#c9d1d9" }}>
                          {msg.content}
                        </p>
                        {payoutError && (
                          <p style={{ margin: 0, fontSize: "0.78rem", color: "#e3b341" }}>
                            Auto-payout note: {payoutError}
                          </p>
                        )}
                        {showApproveBtn && (
                          <div>
                            <button
                              type="button"
                              disabled={approvingId === submissionId}
                              onClick={() => handleApproveAndPay(submissionId)}
                              className="kp-btn kp-btn-primary kp-btn-sm"
                            >
                              {approvingId === submissionId
                                ? "Sending Testnet-10 Payout..."
                                : `Approve & Pay ${selectedChat.payment_tkas} TKAS`}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (msg.message_type === "PAYMENT") {
                    const explorerUrl =
                      typeof meta.explorer_url === "string" ? meta.explorer_url : null;
                    const txId = typeof meta.tx_id === "string" ? meta.tx_id : null;
                    return (
                      <div key={msg.id} className="kp-card-payment kp-stack-sm">
                        <div className="kp-between">
                          <strong style={{ fontSize: "0.82rem", color: "#56d364" }}>
                            Kaspa Testnet-10 Payout Confirmed
                          </strong>
                          <span className="kp-badge kp-badge-green">PAYMENT</span>
                        </div>
                        <p style={{ margin: 0, fontSize: "0.88rem" }}>{msg.content}</p>
                        {txId && (
                          <div className="kp-mono" style={{ fontSize: "0.75rem", color: "#c9d1d9" }}>
                            TXID: {txId}
                          </div>
                        )}
                        {explorerUrl && (
                          <a
                            href={explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: "0.8rem", fontWeight: 600 }}
                          >
                            View on Kaspa Testnet-10 Explorer ↗
                          </a>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className={`kp-msg-row ${isMine ? "mine" : ""}`}>
                      <span className="kp-msg-sender">{msg.sender_name}</span>
                      <div className="kp-msg-bubble">{msg.content}</div>
                    </div>
                  );
                })}
              </div>

              {selectedChat.project_status === "COMPLETED" && (
                <div className="kp-chat-feedback kp-stack-sm">
                  <div
                    className="kp-label"
                    style={{ color: "#49eacb", textTransform: "uppercase", fontWeight: 700 }}
                  >
                    Mutual Project Feedback
                  </div>
                  {feedbackList.length > 0 && (
                    <div className="kp-grid-2">
                      {feedbackList.map((fb) => (
                        <div key={fb.id} className="kp-panel" style={{ padding: "0.75rem" }}>
                          <div className="kp-between">
                            <strong style={{ fontSize: "0.8rem" }}>{fb.from_name}</strong>
                            <span className="kp-stars">
                              {"★".repeat(fb.rating)} ({fb.rating}/5)
                            </span>
                          </div>
                          {fb.comment && (
                            <p style={{ margin: "0.3rem 0 0", fontSize: "0.78rem", color: "#c9d1d9" }}>
                              {fb.comment}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {!alreadyLeftFeedback && (
                    <form onSubmit={handleSubmitFeedback} className="kp-row">
                      <select
                        value={fbRating}
                        onChange={(e) => setFbRating(Number(e.target.value))}
                        className="kp-select"
                        style={{ width: "auto" }}
                      >
                        {[5, 4, 3, 2, 1].map((r) => (
                          <option key={r} value={r}>
                            {r} Star{r > 1 ? "s" : ""}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder={`Leave feedback for ${selectedChat.counterparty_name}...`}
                        value={fbComment}
                        onChange={(e) => setFbComment(e.target.value)}
                        className="kp-input"
                        style={{ flex: 1, minWidth: "180px" }}
                      />
                      <button
                        type="submit"
                        disabled={submittingFeedback}
                        className="kp-btn kp-btn-primary kp-btn-sm"
                      >
                        {submittingFeedback ? "Saving..." : "Leave Feedback"}
                      </button>
                    </form>
                  )}
                </div>
              )}

              <form onSubmit={handleSendText} className="kp-chat-composer">
                <input
                  type="text"
                  placeholder="Write a message..."
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  className="kp-input"
                />
                <button
                  type="submit"
                  disabled={sending || !newMessage.trim()}
                  className="kp-btn kp-btn-primary"
                >
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {showSubmitModal && (
        <div className="kp-modal-backdrop">
          <div className="kp-modal kp-stack-sm">
            <div className="kp-between">
              <h3 className="kp-title">Submit Project Deliverable</h3>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="kp-link-btn"
                style={{ color: "#8b949e" }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitWork} className="kp-stack-sm">
              <div>
                <label className="kp-label">Deliverable Link (GitHub / Figma / Demo URL)</label>
                <input
                  type="url"
                  placeholder="https://github.com/..."
                  value={subLink}
                  onChange={(e) => setSubLink(e.target.value)}
                  className="kp-input"
                />
              </div>
              <div>
                <label className="kp-label">Comments</label>
                <textarea
                  rows={3}
                  placeholder="Describe what you built and how to verify it..."
                  value={subComments}
                  onChange={(e) => setSubComments(e.target.value)}
                  className="kp-textarea"
                />
              </div>
              <div>
                <label className="kp-label">Upload File (optional)</label>
                <input
                  type="file"
                  onChange={(e) => setSubFile(e.target.files?.[0] || null)}
                  className="kp-file-input"
                />
              </div>
              <div className="kp-row" style={{ justifyContent: "flex-end", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="kp-btn kp-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingWork} className="kp-btn kp-btn-primary">
                  {submittingWork ? "Verifying..." : "Submit for Verification"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
