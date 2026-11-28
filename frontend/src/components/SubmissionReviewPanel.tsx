import { FormEvent, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Project } from "../lib/api";
import { ParsedSubmissionReview } from "../lib/criteria";
import { Badge, Button, CopyText, Textarea, VERDICT_META, VerdictBadge } from "./ui";
import { PayoutReceiptCard } from "./PayoutReceiptCard";

interface SubmissionReviewPanelProps {
  token: string;
  project: Project;
  review: ParsedSubmissionReview;
  approving: boolean;
  requestingChanges: boolean;
  onApproveAndPay: (submissionId: string, humanFeedback: string) => Promise<void>;
  onRequestChanges: (humanFeedback: string) => Promise<void>;
}

const PIPELINE_STAGES = [
  { num: "01", label: "Task & Budget" },
  { num: "02", label: "Split + Route" },
  { num: "03", label: "Criteria Verify" },
  { num: "04", label: "Kaspa Settlement" },
];

export function SubmissionReviewPanel({
  token,
  project,
  review,
  approving,
  requestingChanges,
  onApproveAndPay,
  onRequestChanges,
}: SubmissionReviewPanelProps) {
  const [humanFeedback, setHumanFeedback] = useState("");

  const isSettled = project.status === "COMPLETED" || Boolean(review.txId);
  const currentStage = isSettled ? 4 : review.aiOutcome ? 3 : 2;
  const highBountyGuardrail = Number(project.payment_tkas) > 10;
  const lowConfidenceGuardrail = review.aiConfidence > 0 && review.aiConfidence < 0.8;
  const verdictMeta = VERDICT_META[review.aiOutcome || ""] || VERDICT_META.NEEDS_HUMAN_APPROVAL;
  const confidencePct = Math.round(review.aiConfidence * 100);

  async function handleApproveSubmit(e: FormEvent) {
    e.preventDefault();
    if (!review.submissionId) return;
    await onApproveAndPay(review.submissionId, humanFeedback.trim());
    setHumanFeedback("");
  }

  async function handleRequestChangesClick() {
    if (!humanFeedback.trim()) return;
    await onRequestChanges(humanFeedback.trim());
    setHumanFeedback("");
  }

  return (
    <div className="space-y-4 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4">
      {/* 4-Stage Pipeline Indicator */}
      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Orchestrated Verification &amp; Settlement Pipeline
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PIPELINE_STAGES.map((stage, idx) => {
            const stepNum = idx + 1;
            const done = stepNum < currentStage || (isSettled && stepNum === 4);
            const active = stepNum === currentStage && !done;
            return (
              <div
                key={stage.num}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                  done
                    ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]"
                    : active
                      ? "border-[#49EACB]/50 bg-[#49EACB]/15 text-[#49EACB]"
                      : "border-[#1E293B] bg-[#131A26] text-slate-500"
                }`}
              >
                <span className="font-mono text-[11px] font-bold">{stage.num}</span>
                <span className="truncate font-semibold">{stage.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sub-Agent LLM Market Router Telemetry */}
      {review.subAgents.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Sub-Agent LLM Market Router
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {review.subAgents.map((agent, idx) => {
              const totalTok = agent.total_tokens ?? 0;
              const hasCost = typeof agent.cost_usd === "number" && agent.cost_usd > 0;
              const pillText =
                totalTok > 0
                  ? `${totalTok} tok${
                      typeof agent.token_share_pct === "number" ? ` · ${agent.token_share_pct}%` : ""
                    }${hasCost ? ` · $${agent.cost_usd!.toFixed(4)}` : ""}`
                  : "0 tok (fallback)";
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-2 text-xs"
                  title={
                    totalTok > 0
                      ? `Prompt: ${agent.prompt_tokens ?? 0} tok · Completion: ${agent.completion_tokens ?? 0} tok`
                      : "Deterministic fallback (no tokens used)"
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-200">{agent.role}</span>
                    <span className="shrink-0 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#49EACB]">
                      {pillText}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className={agent.used_llm ? "text-[#10B981]" : "text-slate-400"}>
                      {agent.model}
                    </span>
                    {typeof agent.latency_ms === "number" && agent.latency_ms > 0 && (
                      <span className="text-slate-500">{agent.latency_ms}ms</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Verdict & Guardrail Summary */}
      <div
        className="rounded-xl border p-4"
        style={{
          borderColor: verdictMeta.border,
          backgroundColor: verdictMeta.bg,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg"
              style={{ backgroundColor: `${verdictMeta.color}22`, color: verdictMeta.color }}
            >
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                AI Verification Gate
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <VerdictBadge verdict={review.aiOutcome || "PENDING"} />
                {(highBountyGuardrail || lowConfidenceGuardrail) && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#8B5CF6]">
                    <AlertTriangle className="h-3 w-3" />
                    {highBountyGuardrail
                      ? "Guardrail: Bounty > 10 tKAS"
                      : "Guardrail: Confidence < 0.80"}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3 py-1.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Confidence
            </p>
            <p className="font-mono text-sm font-bold" style={{ color: verdictMeta.color }}>
              {review.aiConfidence.toFixed(2)}{" "}
              <span className="text-xs font-normal text-slate-400">({confidencePct}%)</span>
            </p>
          </div>
        </div>

        {review.aiSummary && (
          <p className="mt-3 rounded-lg border border-[#1E293B] bg-[#0B0F17]/80 px-3 py-2 text-xs text-slate-200">
            {review.aiSummary}
          </p>
        )}

        {review.payoutError && (
          <p className="mt-2 text-xs text-[#F59E0B]">Auto-payout note: {review.payoutError}</p>
        )}
      </div>

      {/* Submission Proof Hash & Attached Links */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E293B] bg-[#131A26] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-slate-400">
            Proof Hash
          </span>
          <CopyText value={review.proofHash} truncate={18} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {review.testLink && (
            <a
              href={review.testLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
            >
              Test Link <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {review.videoLink && (
            <a
              href={review.videoLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
            >
              Video <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {review.fileUrl && (
            <a
              href={review.fileUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[#49EACB] hover:underline"
            >
              Build Log <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Criteria Evaluation Scorecard */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Criteria Evaluation Scorecard
        </p>
        <div className="space-y-2">
          {review.evaluations.map((item, idx) => (
            <div
              key={item.criterion_id || idx}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#1E293B] bg-[#131A26] px-3.5 py-2.5 text-xs"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                {item.status === "PASSED" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                ) : item.status === "FAILED" ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                ) : (
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-100">{item.criterion}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        item.required_for_payout
                          ? "border-[#49EACB]/35 bg-[#49EACB]/10 text-[#49EACB]"
                          : "border-slate-700 bg-slate-800/70 text-slate-400"
                      }`}
                    >
                      {item.required_for_payout ? "Required" : "Optional"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-slate-400">{item.reason}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-400">
                  {Math.round(item.score * 100)}%
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    item.status === "PASSED"
                      ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]"
                      : item.status === "FAILED"
                        ? "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]"
                        : "border-slate-700 bg-slate-800 text-slate-400"
                  }`}
                >
                  {item.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Kaspa Settlement Receipt OR Human Feedback + Release Controls */}
      {isSettled && review.txId ? (
        <PayoutReceiptCard
          token={token}
          txId={review.txId}
          amountTkas={project.payment_tkas}
          explorerUrl={review.explorerUrl}
          submissionProofHash={review.proofHash}
          settlementMode={review.settlementMode}
          fromAddress={review.fromAddress}
          toAddress={review.toAddress}
          settlementMs={review.settlementMs}
        />
      ) : isSettled ? (
        <div className="space-y-2 rounded-xl border-2 border-[#49EACB]/60 bg-gradient-to-br from-[#49EACB]/15 via-[#131A26] to-[#10B981]/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#49EACB]">
              <ShieldCheck className="h-4 w-4" />
              Kaspa TN10 Settlement Confirmed
            </span>
            <Badge color="#10B981">{project.payment_tkas} TKAS Paid</Badge>
          </div>
        </div>
      ) : (
        <form onSubmit={handleApproveSubmit} className="space-y-3 border-t border-[#1E293B] pt-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Human Feedback (optional for approval, required to request changes)
            </label>
            <Textarea
              rows={2}
              placeholder="Add review notes, approval confirmation, or specific changes needed..."
              value={humanFeedback}
              onChange={(e) => setHumanFeedback(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {review.submissionId && (
              <Button
                type="submit"
                tone="primary"
                disabled={approving || requestingChanges}
                className="text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {approving
                  ? "Releasing TN10 Payout..."
                  : `Approve & Release Kaspa Payout (${project.payment_tkas} TKAS)`}
              </Button>
            )}

            <Button
              type="button"
              tone="amber"
              disabled={approving || requestingChanges || !humanFeedback.trim()}
              onClick={handleRequestChangesClick}
              className="text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {requestingChanges ? "Sending..." : "Request Changes"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
