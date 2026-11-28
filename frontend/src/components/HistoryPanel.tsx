import { useCallback, useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { apiRequest, ChatMessage, HistoryProject, UserRole } from "../lib/api";
import { extractSubmissionReview, stripCriteriaFromDescription } from "../lib/criteria";
import { PayoutReceiptCard } from "./PayoutReceiptCard";
import { SubmissionReviewPanel } from "./SubmissionReviewPanel";
import { Badge, Banner, Button, Card } from "./ui";

interface HistoryPanelProps {
  token: string;
  role: UserRole;
}

const PAGE_SIZE = 5;

export default function HistoryPanel({ token, role }: HistoryPanelProps) {
  const [projects, setProjects] = useState<HistoryProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showDetailsIds, setShowDetailsIds] = useState<Record<string, boolean>>({});
  const [messagesByProject, setMessagesByProject] = useState<Record<string, ChatMessage[]>>({});

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<HistoryProject[]>("/api/projects/history", token);
      setProjects(data);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load history");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function toggleRow(projectId: string) {
    const next = !expandedIds[projectId];
    setExpandedIds((prev) => ({ ...prev, [projectId]: next }));
    if (next && !messagesByProject[projectId]) {
      try {
        const msgs = await apiRequest<ChatMessage[]>(`/api/chats/${projectId}/messages`, token);
        setMessagesByProject((prev) => ({ ...prev, [projectId]: msgs }));
      } catch {
        // fallback to PayoutReceiptCard only
      }
    }
  }

  const totalPages = Math.max(1, Math.ceil(projects.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = projects.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Award className="h-5 w-5 text-[#49EACB]" />
          <div>
            <h2 className="text-lg font-bold text-white">
              {role === "CLIENT" ? "Previous Work" : "Previous Projects"}{" "}
              <span className="font-mono text-sm text-slate-400">({projects.length})</span>
            </h2>
            <p className="text-xs text-slate-400">
              Completed projects with Kaspa Testnet-10 payment proofs and AI verification records.
            </p>
          </div>
        </div>
        <Button tone="ghost" onClick={loadHistory} className="px-3 py-1.5 text-xs">
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {error && <Banner type="error">{error}</Banner>}

      {loading ? (
        <Card className="py-10 text-center text-sm text-slate-400">
          Loading completed projects...
        </Card>
      ) : projects.length === 0 ? (
        <Card className="py-10 text-center text-sm text-slate-400">
          No completed projects yet. Once a project is approved and paid on Testnet-10, it will
          appear here.
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          {/* Table Header */}
          <div className="hidden grid-cols-12 gap-3 border-b border-[#1E293B] bg-[#0B0F17]/80 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 md:grid">
            <div className="col-span-5">Project</div>
            <div className="col-span-3">{role === "CLIENT" ? "Freelancer" : "Client"}</div>
            <div className="col-span-2">Payout</div>
            <div className="col-span-2 text-right">On-Chain</div>
          </div>

          {/* Collapsible Rows */}
          <div className="divide-y divide-[#1E293B]">
            {pageItems.map((proj) => {
              const isExpanded = Boolean(expandedIds[proj.id]);
              const txHash = proj.tx_hash || proj.tx_id || "";
              const review = isExpanded
                ? extractSubmissionReview(proj, messagesByProject[proj.id] || [])
                : null;

              return (
                <div key={proj.id}>
                  <div className="grid grid-cols-1 items-center gap-3 px-4 py-3.5 transition hover:bg-slate-800/30 md:grid-cols-12">
                    <button
                      type="button"
                      onClick={() => toggleRow(proj.id)}
                      className="flex min-w-0 items-center gap-2.5 text-left md:col-span-5"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#1E293B] bg-[#0B0F17] text-slate-300">
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 text-[#49EACB]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">{proj.name}</p>
                        {proj.paid_at && (
                          <p className="font-mono text-[11px] text-slate-500">
                            {new Date(proj.paid_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="truncate text-xs text-slate-300 md:col-span-3">
                      {role === "CLIENT"
                        ? proj.freelancer_name || "Unknown"
                        : proj.client_name || "Unknown"}
                    </div>

                    <div className="md:col-span-2">
                      <Badge color="#10B981">
                        <CheckCircle2 className="h-3 w-3" />
                        {proj.payment_tkas} TKAS
                      </Badge>
                    </div>

                    <div className="flex items-center justify-start gap-2 md:col-span-2 md:justify-end">
                      {proj.explorer_url ? (
                        <a
                          href={proj.explorer_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
                        >
                          Explorer <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-[#1E293B] bg-[#0B0F17]/50 p-4">
                      <p className="text-sm text-slate-300">
                        {stripCriteriaFromDescription(proj.description)}
                      </p>

                      {txHash && (
                        <PayoutReceiptCard
                          token={token}
                          txId={txHash}
                          amountTkas={proj.payment_tkas}
                          explorerUrl={proj.explorer_url}
                          submissionProofHash={proj.submission_proof_hash}
                          settlementMode={proj.settlement_mode}
                          fromAddress={proj.from_address}
                          toAddress={proj.to_address}
                        />
                      )}

                      {review && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setShowDetailsIds((prev) => ({
                                ...prev,
                                [proj.id]: !prev[proj.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#49EACB] hover:underline"
                          >
                            {showDetailsIds[proj.id] ? (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                Hide AI Pipeline &amp; Scorecard
                              </>
                            ) : (
                              <>
                                <ChevronRight className="h-3.5 w-3.5" />
                                Show AI Pipeline &amp; Scorecard
                              </>
                            )}
                          </button>

                          {showDetailsIds[proj.id] && (
                            <div className="mt-3">
                              <SubmissionReviewPanel
                                token={token}
                                project={proj}
                                review={{
                                  ...review,
                                  txId: null,
                                }}
                                approving={false}
                                requestingChanges={false}
                                onApproveAndPay={async () => {}}
                                onRequestChanges={async () => {}}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="border-t border-[#1E293B] pt-3">
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Feedback ({proj.feedback.length})
                        </div>
                        {proj.feedback.length === 0 ? (
                          <p className="text-xs text-slate-500">No feedback submitted yet.</p>
                        ) : (
                          <div className="grid gap-3 md:grid-cols-2">
                            {proj.feedback.map((fb) => (
                              <div
                                key={fb.id}
                                className="rounded-lg border border-[#1E293B] bg-[#131A26] p-3"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <strong className="text-xs text-white">{fb.from_name}</strong>
                                  <span className="font-mono text-xs text-[#F59E0B]">
                                    {"★".repeat(fb.rating)}
                                    {"☆".repeat(5 - fb.rating)} ({fb.rating}/5)
                                  </span>
                                </div>
                                {fb.comment && (
                                  <p className="mt-1.5 text-xs text-slate-300">{fb.comment}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#1E293B] bg-[#0B0F17]/80 px-4 py-2.5 text-xs text-slate-400">
              <span>
                Page <strong className="text-white">{safePage}</strong> of{" "}
                <strong className="text-white">{totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  tone="ghost"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  tone="ghost"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 text-xs"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
