import { useCallback, useEffect, useState } from "react";
import { Award, RefreshCw } from "lucide-react";
import { apiRequest, HistoryProject, UserRole } from "../lib/api";
import { stripCriteriaFromDescription } from "../lib/criteria";
import { PayoutReceiptCard } from "./PayoutReceiptCard";
import { Banner, Button, Card } from "./ui";

interface HistoryPanelProps {
  token: string;
  role: UserRole;
}

export default function HistoryPanel({ token, role }: HistoryPanelProps) {
  const [projects, setProjects] = useState<HistoryProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<HistoryProject[]>("/api/projects/history", token);
      setProjects(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load history");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Award className="h-5 w-5 text-[#49EACB]" />
          <div>
            <h2 className="text-lg font-bold text-white">
              {role === "CLIENT" ? "Previous Work" : "Previous Projects"}
            </h2>
            <p className="text-xs text-slate-400">
              Completed projects with Kaspa Testnet-10 payment proofs and mutual feedback.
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
        <div className="space-y-4">
          {projects.map((proj) => (
            <Card key={proj.id} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">{proj.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {role === "CLIENT"
                      ? `Freelancer: ${proj.freelancer_name || "Unknown"}`
                      : `Client: ${proj.client_name || "Unknown"}`}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-300">
                {stripCriteriaFromDescription(proj.description)}
              </p>

              {(proj.tx_hash || proj.tx_id) && (
                <PayoutReceiptCard
                  token={token}
                  txId={proj.tx_hash || proj.tx_id || ""}
                  amountTkas={proj.payment_tkas}
                  explorerUrl={proj.explorer_url}
                  submissionProofHash={proj.submission_proof_hash}
                  settlementMode={proj.settlement_mode}
                  fromAddress={proj.from_address}
                  toAddress={proj.to_address}
                />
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
                        className="rounded-lg border border-[#1E293B] bg-[#0B0F17] p-3"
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
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
