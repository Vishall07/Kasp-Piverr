export type UserRole = "CLIENT" | "FREELANCER";

export type DeliverableArtifactKey =
  | "test_link"
  | "video_link"
  | "build_filename"
  | "comment";

export interface DeliverableCriterion {
  id: string;
  label: string;
  required_for_payout: boolean;
  artifact_type: DeliverableArtifactKey;
}

export interface CriterionEvaluation {
  criterion_id?: string;
  criterion: string;
  required_for_payout: boolean;
  status: "PASSED" | "FAILED" | "PENDING";
  score: number;
  reason: string;
}

export interface SkillsAnalysis {
  skills: string[];
  is_junk_file: boolean;
  junk_reason: string | null;
  suggested_skills: string[];
  summary: string;
  used_llm?: boolean;
  model?: string | null;
}

export interface UserProfile {
  user_id: number;
  email: string;
  name: string | null;
  role: UserRole | null;
  bio: string | null;
  resume_url: string | null;
  avatar_url: string | null;
  skills_analysis?: SkillsAnalysis | null;
  kaspa_address: string | null;
  has_private_key: boolean;
  updated_at: string | null;
  generated_private_key?: string;
}

export interface KaspaBalance {
  connected: boolean;
  address: string | null;
  network?: string;
  balance_tkas: number;
  balance_sompi?: number;
  utxo_count: number;
  error?: string;
}

export interface Project {
  id: string;
  client_id: number;
  client_name?: string;
  name: string;
  description: string;
  attachment_url: string | null;
  external_link: string | null;
  payment_tkas: number;
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED";
  created_at: string | null;
  application_count?: number;
  has_applied?: boolean;
  my_application_status?: string | null;
  deliverable_criteria?: DeliverableCriterion[];
  acceptance_criteria?: string[];
}

export interface ProjectApplication {
  id: string;
  project_id: string;
  freelancer_id: number;
  freelancer_name: string;
  freelancer_email: string;
  freelancer_bio: string | null;
  freelancer_resume_url: string | null;
  freelancer_avatar_url?: string | null;
  freelancer_skills_analysis?: SkillsAnalysis | null;
  freelancer_kaspa_address: string | null;
  cover_letter: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  client_comment: string | null;
  created_at: string | null;
}

export interface ChatSummary {
  project_id: string;
  project_name: string;
  project_description?: string | null;
  project_status: "OPEN" | "IN_PROGRESS" | "COMPLETED";
  payment_tkas: number;
  my_role_in_project: UserRole;
  counterparty_id: number;
  counterparty_name: string;
  last_message: string | null;
  last_message_at: string | null;
  has_left_feedback: boolean;
}

export interface ChatMessage {
  id: string;
  project_id: string;
  sender_id: number | null;
  sender_name: string;
  content: string;
  message_type: "TEXT" | "SUBMISSION" | "AI_VERDICT" | "PAYMENT";
  metadata_json: Record<string, unknown>;
  created_at: string | null;
}

export interface FeedbackItem {
  id: string;
  project_id?: string;
  from_user_id: number;
  from_name: string;
  to_user_id: number;
  rating: number;
  comment: string | null;
  created_at: string | null;
}

export interface HistoryProject extends Project {
  freelancer_name: string | null;
  tx_id: string | null;
  tx_hash?: string | null;
  explorer_url: string | null;
  from_address?: string | null;
  to_address?: string | null;
  settlement_mode?: "TN10" | "SIMULATED" | string;
  submission_proof_hash?: string | null;
  paid_at: string | null;
  feedback: FeedbackItem[];
}

export interface ChainVerificationResult {
  tx_hash: string;
  verified_on_chain: boolean;
  chain_status: "CONFIRMED_ON_TN10" | "PENDING_OR_UNINDEXED" | "SIMULATED" | string;
  explorer_url: string;
  checked_at: string;
  accepting_block_hash?: string | null;
  block_time?: number | null;
  note?: string;
}

export interface KaspaTelemetryTransaction {
  id: string;
  project_id: string;
  project_name: string;
  from_address: string;
  to_address: string;
  amount_tkas: number;
  tx_id: string;
  tx_hash?: string;
  explorer_url: string;
  status: string;
  settlement_ms: number | null;
  settlement_mode?: string;
  submission_proof_hash?: string | null;
  created_at: string | null;
}

export interface KaspaTelemetry {
  network: {
    connected: boolean;
    network: string;
    rpc_ping_ms: number;
    block_count?: number | null;
    header_count?: number | null;
    virtual_daa_score?: number | null;
    difficulty?: number | null;
    error?: string;
  };
  transactions: KaspaTelemetryTransaction[];
}

export async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (!(options.body instanceof FormData) && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail =
      typeof data.detail === "string"
        ? data.detail
        : Array.isArray(data.detail) && data.detail[0]?.msg
          ? data.detail[0].msg
          : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return data as T;
}

export async function verifyTxOnTn10(
  token: string,
  txHash: string
): Promise<ChainVerificationResult> {
  return apiRequest<ChainVerificationResult>("/api/kaspa/verify-tx", token, {
    method: "POST",
    body: JSON.stringify({ tx_hash: txHash }),
  });
}
