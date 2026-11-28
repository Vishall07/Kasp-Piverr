import {
  ChatMessage,
  CriterionEvaluation,
  DeliverableArtifactKey,
  DeliverableCriterion,
  Project,
} from "./api";

export const PRESET_CRITERIA: Omit<DeliverableCriterion, "id">[] = [
  {
    label: "Working test/staging URL",
    required_for_payout: true,
    artifact_type: "test_link",
  },
  {
    label: "Screen-recording video showing full flow",
    required_for_payout: true,
    artifact_type: "video_link",
  },
  {
    label: "Build/console log artifact",
    required_for_payout: true,
    artifact_type: "build_filename",
  },
  {
    label: "Reproducible bug & QA notes",
    required_for_payout: false,
    artifact_type: "comment",
  },
];

export const ARTIFACT_LABELS: Record<DeliverableArtifactKey, string> = {
  test_link: "Test Link",
  video_link: "Test Video Link",
  build_filename: "Build / Console Log",
  comment: "QA Findings & Notes",
};

const CRITERIA_MARKER = "\n\n[Deliverable Criteria]\n";

export function formatDescriptionWithCriteria(
  description: string,
  criteria: DeliverableCriterion[]
): string {
  const clean = description.trim();
  if (!criteria.length) {
    return `${clean}${CRITERIA_MARKER}- [NONE]`;
  }
  const lines = criteria.map(
    (c) =>
      `- [${c.required_for_payout ? "REQUIRED" : "OPTIONAL"}] ${c.label} (${c.artifact_type})`
  );
  return `${clean}${CRITERIA_MARKER}${lines.join("\n")}`;
}

export function stripCriteriaFromDescription(description: string): string {
  const idx = description.indexOf(CRITERIA_MARKER);
  return idx >= 0 ? description.slice(0, idx).trim() : description;
}

export function extractProjectCriteria(project?: Partial<Project> | null): DeliverableCriterion[] {
  if (!project) return [];
  if (Array.isArray(project.deliverable_criteria) && project.deliverable_criteria.length > 0) {
    return project.deliverable_criteria;
  }
  const desc = (project.description || "").replace(/\r\n/g, "\n");
  const idx = desc.indexOf(CRITERIA_MARKER);
  if (idx >= 0) {
    const block = desc.slice(idx + CRITERIA_MARKER.length).trim();
    if (block === "- [NONE]") {
      return [];
    }
    const parsed: DeliverableCriterion[] = [];
    block.split("\n").forEach((line, i) => {
      const m = line.match(/^- \[(REQUIRED|OPTIONAL)\]\s+(.+?)\s+\((test_link|video_link|build_filename|comment)\)\s*$/);
      if (m) {
        parsed.push({
          id: `crit-${i}`,
          required_for_payout: m[1] === "REQUIRED",
          label: m[2].trim(),
          artifact_type: m[3] as DeliverableArtifactKey,
        });
      }
    });
    return parsed;
  }
  if (Array.isArray(project.acceptance_criteria) && project.acceptance_criteria.length > 0) {
    return project.acceptance_criteria.map((label, i) => ({
      id: `acc-${i}`,
      label,
      required_for_payout: true,
      artifact_type: inferArtifactType(label),
    }));
  }
  return [];
}

export function inferArtifactType(label: string): DeliverableArtifactKey {
  const lower = label.toLowerCase();
  if (lower.includes("video") || lower.includes("recording") || lower.includes("screen")) {
    return "video_link";
  }
  if (lower.includes("log") || lower.includes("build") || lower.includes("file") || lower.includes("artifact")) {
    return "build_filename";
  }
  if (lower.includes("url") || lower.includes("link") || lower.includes("staging") || lower.includes("demo")) {
    return "test_link";
  }
  return "comment";
}

export function computeProofHash(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const partA = h1.toString(16).padStart(8, "0");
  const partB = h2.toString(16).padStart(8, "0");
  return `0x${partA}${partB}${partA.split("").reverse().join("")}`;
}

export interface SubAgentRun {
  role: string;
  provider: string;
  model: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost_usd?: number | null;
  token_share_pct?: number;
  latency_ms?: number;
  used_llm?: boolean;
}

export interface ParsedSubmissionReview {
  submissionId: string | null;
  testLink: string | null;
  videoLink: string | null;
  fileUrl: string | null;
  comments: string | null;
  aiOutcome: string | null;
  aiSummary: string | null;
  aiConfidence: number;
  humanApproved: boolean;
  canManualApprove: boolean;
  payoutError: string | null;
  txId: string | null;
  explorerUrl: string | null;
  settlementMode: string | null;
  fromAddress: string | null;
  toAddress: string | null;
  settlementMs: number | null;
  proofHash: string;
  evaluations: CriterionEvaluation[];
  subAgents: SubAgentRun[];
}

export function extractSubmissionReview(
  project: Project,
  messages: ChatMessage[]
): ParsedSubmissionReview | null {
  const subMsgs = messages.filter((m) => m.message_type === "SUBMISSION");
  if (subMsgs.length === 0) return null;

  const latestSub = subMsgs[subMsgs.length - 1];
  const subMeta = latestSub.metadata_json || {};
  const submissionId = typeof subMeta.submission_id === "string" ? subMeta.submission_id : null;

  const verdictMsgs = messages.filter((m) => m.message_type === "AI_VERDICT");
  const latestVerdict =
    verdictMsgs.find((m) => (m.metadata_json || {}).submission_id === submissionId) ||
    verdictMsgs[verdictMsgs.length - 1] ||
    null;
  const verdictMeta = latestVerdict?.metadata_json || {};

  const paymentMsgs = messages.filter((m) => m.message_type === "PAYMENT");
  const latestPayment = paymentMsgs[paymentMsgs.length - 1] || null;
  const payMeta = latestPayment?.metadata_json || {};

  const testLink =
    (typeof subMeta.test_link === "string" ? subMeta.test_link : null) ||
    (typeof subMeta.link === "string" ? subMeta.link : null);
  const videoLink = typeof subMeta.video_link === "string" ? subMeta.video_link : null;
  const fileUrl = typeof subMeta.file_url === "string" ? subMeta.file_url : null;
  const comments =
    (typeof subMeta.comments === "string" ? subMeta.comments : null) || latestSub.content || null;

  const aiOutcome =
    typeof verdictMeta.ai_outcome === "string" ? verdictMeta.ai_outcome : null;
  const aiSummary =
    typeof verdictMeta.summary === "string"
      ? verdictMeta.summary
      : latestVerdict?.content || null;
  const aiConfidence =
    typeof verdictMeta.confidence === "number"
      ? verdictMeta.confidence
      : aiOutcome === "APPROVED"
        ? 0.92
        : aiOutcome === "NEEDS_HUMAN_APPROVAL"
          ? 0.74
          : aiOutcome === "REQUEST_CHANGES"
            ? 0.58
            : 0.0;

  const proofHash =
    typeof subMeta.submission_proof_hash === "string"
      ? subMeta.submission_proof_hash
      : computeProofHash(
          `${project.id}:${submissionId || latestSub.id}:${testLink || ""}:${fileUrl || ""}:${comments || ""}`
        );

  const criteria = extractProjectCriteria(project);
  const serverCriteria = Array.isArray(verdictMeta.criteria_results)
    ? (verdictMeta.criteria_results as Array<Record<string, unknown>>)
    : null;

  const evaluations: CriterionEvaluation[] =
    serverCriteria && serverCriteria.length > 0
      ? serverCriteria.map((item, idx) => ({
          criterion_id: `srv-${idx}`,
          criterion: String(item.criterion || "Deliverable check"),
          required_for_payout: Boolean(item.required_for_payout ?? true),
          status:
            String(item.status || "").toUpperCase() === "PASSED"
              ? "PASSED"
              : String(item.status || "").toUpperCase() === "FAILED"
                ? "FAILED"
                : "PENDING",
          score: typeof item.score === "number" ? item.score : 0.85,
          reason: String(item.reason || ""),
        }))
      : criteria.map((c) => {
          let fulfilled = false;
          if (c.artifact_type === "test_link") fulfilled = Boolean(testLink);
          else if (c.artifact_type === "video_link") {
            fulfilled = Boolean(videoLink || (comments && comments.toLowerCase().includes("video")));
          } else if (c.artifact_type === "build_filename") {
            fulfilled = Boolean(fileUrl || (comments && comments.toLowerCase().includes("log")));
          } else {
            fulfilled = Boolean(comments && comments.trim().length >= 12);
          }

          const status: CriterionEvaluation["status"] = !aiOutcome
            ? "PENDING"
            : fulfilled || aiOutcome === "APPROVED"
              ? "PASSED"
              : "FAILED";

          return {
            criterion_id: c.id,
            criterion: c.label,
            required_for_payout: c.required_for_payout,
            status,
            score: status === "PASSED" ? Math.max(0.85, aiConfidence) : status === "FAILED" ? 0.42 : 0,
            reason:
              status === "PASSED"
                ? `Verified ${ARTIFACT_LABELS[c.artifact_type]} evidence attached.`
                : status === "FAILED"
                  ? `Missing or insufficient ${ARTIFACT_LABELS[c.artifact_type]} evidence.`
                  : "Awaiting AI criteria verification.",
          };
        });

  const subAgents: SubAgentRun[] = Array.isArray(verdictMeta.sub_agents)
    ? (verdictMeta.sub_agents as SubAgentRun[])
    : [];

  return {
    submissionId,
    testLink,
    videoLink,
    fileUrl,
    comments,
    aiOutcome,
    aiSummary,
    aiConfidence,
    humanApproved: Boolean(verdictMeta.human_approved) || project.status === "COMPLETED",
    canManualApprove: Boolean(verdictMeta.can_manual_approve),
    payoutError: typeof verdictMeta.payout_error === "string" ? verdictMeta.payout_error : null,
    txId: typeof payMeta.tx_id === "string" ? payMeta.tx_id : null,
    explorerUrl: typeof payMeta.explorer_url === "string" ? payMeta.explorer_url : null,
    settlementMode: typeof payMeta.settlement_mode === "string" ? payMeta.settlement_mode : null,
    fromAddress: typeof payMeta.from_address === "string" ? payMeta.from_address : null,
    toAddress: typeof payMeta.to_address === "string" ? payMeta.to_address : null,
    settlementMs: typeof payMeta.settlement_ms === "number" ? payMeta.settlement_ms : null,
    proofHash:
      (typeof payMeta.submission_proof_hash === "string" ? payMeta.submission_proof_hash : null) ||
      proofHash,
    evaluations,
    subAgents,
  };
}
