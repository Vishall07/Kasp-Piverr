import { useCallback, useEffect, useState } from "react";
import { apiRequest, HistoryProject, UserRole } from "../lib/api";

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
    <div className="kp-stack">
      <div className="kp-between">
        <div>
          <h2 className="kp-title">
            {role === "CLIENT" ? "Previous Work" : "Previous Projects"}
          </h2>
          <p className="kp-subtitle">
            Completed projects with Kaspa Testnet-10 payment proofs and mutual feedback.
          </p>
        </div>
        <button type="button" onClick={loadHistory} className="kp-btn kp-btn-secondary kp-btn-sm">
          Refresh
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <p className="muted">Loading completed projects...</p>
      ) : projects.length === 0 ? (
        <div className="kp-panel kp-empty">
          No completed projects yet. Once a project is approved and paid on Testnet-10, it will
          appear here.
        </div>
      ) : (
        <div className="kp-stack">
          {projects.map((proj) => (
            <div key={proj.id} className="kp-panel kp-stack-sm">
              <div className="kp-between" style={{ alignItems: "flex-start" }}>
                <div>
                  <h3 className="kp-title" style={{ fontSize: "1rem" }}>
                    {proj.name}
                  </h3>
                  <p className="kp-subtitle">
                    {role === "CLIENT"
                      ? `Freelancer: ${proj.freelancer_name || "Unknown"}`
                      : `Client: ${proj.client_name || "Unknown"}`}
                  </p>
                </div>
                <div className="kp-row">
                  <span className="kp-badge kp-badge-green">{proj.payment_tkas} TKAS Paid</span>
                  {proj.explorer_url && (
                    <a
                      href={proj.explorer_url}
                      target="_blank"
                      rel="noreferrer"
                      className="kp-btn kp-btn-outline kp-btn-sm"
                    >
                      View TX on TN10 Explorer ↗
                    </a>
                  )}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "0.88rem", color: "#c9d1d9" }}>{proj.description}</p>

              {proj.tx_id && (
                <div className="kp-subpanel kp-mono muted" style={{ fontSize: "0.75rem" }}>
                  TXID: {proj.tx_id}
                </div>
              )}

              <div className="kp-divider-top">
                <div className="kp-label" style={{ textTransform: "uppercase", fontWeight: 600 }}>
                  Feedback ({proj.feedback.length})
                </div>
                {proj.feedback.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    No feedback submitted yet.
                  </p>
                ) : (
                  <div className="kp-grid-2">
                    {proj.feedback.map((fb) => (
                      <div key={fb.id} className="kp-subpanel">
                        <div className="kp-between">
                          <strong style={{ fontSize: "0.85rem" }}>{fb.from_name}</strong>
                          <span className="kp-stars">
                            {"★".repeat(fb.rating)}
                            {"☆".repeat(5 - fb.rating)} ({fb.rating}/5)
                          </span>
                        </div>
                        {fb.comment && (
                          <p style={{ margin: "0.35rem 0 0", fontSize: "0.8rem", color: "#c9d1d9" }}>
                            {fb.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
