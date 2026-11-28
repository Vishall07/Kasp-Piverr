import { useCallback, useEffect, useState } from "react";
import { Activity, CheckCircle2, Clock, ExternalLink, Pause, Play, RefreshCw, Zap } from "lucide-react";
import { apiRequest, KaspaTelemetry } from "../lib/api";
import { Badge, Banner, Button, Card, CopyText } from "./ui";

interface KaspaTelemetryPanelProps {
  token: string;
}

interface PingSample {
  label: string;
  ms: number;
  connected: boolean;
}

export default function KaspaTelemetryPanel({ token }: KaspaTelemetryPanelProps) {
  const [data, setData] = useState<KaspaTelemetry | null>(null);
  const [samples, setSamples] = useState<PingSample[]>([]);
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTelemetry = useCallback(async () => {
    try {
      const res = await apiRequest<KaspaTelemetry>("/api/kaspa/telemetry", token);
      setData(res);
      setError(null);
      const now = new Date();
      const label = now.toLocaleTimeString([], {
        hour12: false,
        minute: "2-digit",
        second: "2-digit",
      });
      setSamples((prev) => [
        ...prev.slice(-19),
        {
          label,
          ms: res.network.rpc_ping_ms,
          connected: res.network.connected,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Kaspa telemetry");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(loadTelemetry, 3000);
    return () => window.clearInterval(timer);
  }, [live, loadTelemetry]);

  const txs = data?.transactions || [];
  const timedTxs = txs.filter((t) => typeof t.settlement_ms === "number" && t.settlement_ms > 0);
  const avgSettlementMs =
    timedTxs.length > 0
      ? Math.round(
          timedTxs.reduce((acc, t) => acc + Number(t.settlement_ms || 0), 0) / timedTxs.length
        )
      : null;
  const totalTkas = txs.reduce((acc, t) => acc + Number(t.amount_tkas || 0), 0);

  // SVG dimensions for RPC latency stream
  const chartW = 520;
  const chartH = 160;
  const pad = 20;
  const maxPing = Math.max(200, ...samples.map((s) => s.ms));
  const points = samples.map((s, idx) => {
    const x =
      samples.length <= 1
        ? chartW / 2
        : pad + (idx / (samples.length - 1)) * (chartW - pad * 2);
    const y = chartH - pad - (s.ms / maxPing) * (chartH - pad * 2);
    return { x, y, ...s };
  });
  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${chartH - pad} L ${points[0].x.toFixed(1)} ${chartH - pad} Z`
      : "";

  // Settlement bars (up to 10 most recent transactions, chronological left -> right)
  const barTxs = [...txs].slice(0, 10).reverse();
  const maxTxMs = Math.max(
    1200,
    ...barTxs.map((t) => (typeof t.settlement_ms === "number" ? t.settlement_ms : 650))
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#49EACB]/15 text-[#49EACB]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">
              Kaspa Testnet-10 Real-Time Settlement &amp; Transaction Graph
            </h2>
            <p className="text-xs text-slate-400">
              Live BlockDAG RPC latency, on-chain payout speed, and confirmed TN10 transactions.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            tone={live ? "emerald" : "ghost"}
            onClick={() => setLive((prev) => !prev)}
            className="px-3 py-1.5 text-xs"
          >
            {live ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {live ? "Live (3s)" : "Paused"}
          </Button>
          <Button tone="ghost" onClick={loadTelemetry} className="px-3 py-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Ping Now
          </Button>
        </div>
      </div>

      {error && <Banner type="error">{error}</Banner>}

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="space-y-1 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            TN10 Network
          </p>
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                data?.network.connected ? "animate-pulse bg-[#10B981]" : "bg-rose-500"
              }`}
            />
            <span className="font-mono text-lg font-black text-white">
              {loading ? "..." : data?.network.connected ? "Connected" : "Offline"}
            </span>
          </div>
          <p className="font-mono text-xs text-slate-500">
            Ping: {data?.network.rpc_ping_ms ?? "—"} ms
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Avg Payout Speed
          </p>
          <div className="font-mono text-2xl font-black text-[#49EACB]">
            {avgSettlementMs !== null ? `${avgSettlementMs} ms` : "Sub-2s"}
          </div>
          <p className="text-xs text-slate-500">
            {timedTxs.length} timed TX{timedTxs.length === 1 ? "" : "s"}
          </p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total On-Chain Volume
          </p>
          <div className="font-mono text-2xl font-black text-[#10B981]">
            {totalTkas.toFixed(2)} TKAS
          </div>
          <p className="text-xs text-slate-500">{txs.length} confirmed payouts</p>
        </Card>

        <Card className="space-y-1 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            BlockDAG DAA Score
          </p>
          <div className="truncate font-mono text-xl font-black text-white">
            {data?.network.virtual_daa_score != null
              ? Number(data.network.virtual_daa_score).toLocaleString()
              : "10 BPS TN10"}
          </div>
          <p className="font-mono text-xs text-slate-500">
            Blocks:{" "}
            {data?.network.block_count != null
              ? Number(data.network.block_count).toLocaleString()
              : "Live RPC"}
          </p>
        </Card>
      </div>

      {/* Graphs Grid */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Graph 1: Live TN10 RPC Latency Stream */}
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">Live Kaspa TN10 RPC Latency (ms)</h3>
              <p className="text-xs text-slate-400">
                Real-time round-trip response from Kaspa Testnet-10 nodes
              </p>
            </div>
            <Badge>{samples[samples.length - 1]?.ms ?? 0} ms</Badge>
          </div>

          <div className="rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3">
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-44 w-full overflow-visible">
              <defs>
                <linearGradient id="kaspaArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#49EACB" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#49EACB" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal grid lines */}
              {[0.25, 0.5, 0.75].map((ratio) => {
                const y = chartH - pad - ratio * (chartH - pad * 2);
                return (
                  <line
                    key={ratio}
                    x1={pad}
                    y1={y}
                    x2={chartW - pad}
                    y2={y}
                    stroke="#1E293B"
                    strokeDasharray="4 4"
                  />
                );
              })}

              {areaPath && <path d={areaPath} fill="url(#kaspaArea)" />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#49EACB"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {points.map((p, idx) => (
                <circle
                  key={idx}
                  cx={p.x}
                  cy={p.y}
                  r={idx === points.length - 1 ? 4.5 : 3}
                  fill={p.connected ? "#49EACB" : "#F43F5E"}
                >
                  <title>{`${p.label}: ${p.ms} ms`}</title>
                </circle>
              ))}
            </svg>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
              <span>{samples[0]?.label || "—"}</span>
              <span>Max: {maxPing} ms</span>
              <span>{samples[samples.length - 1]?.label || "—"}</span>
            </div>
          </div>
        </Card>

        {/* Graph 2: Payment Settlement Time per Transaction */}
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">
                Time Taken per Kaspa Payment (ms)
              </h3>
              <p className="text-xs text-slate-400">
                Sign + broadcast settlement time for recent on-chain payouts
              </p>
            </div>
            <Badge color="#10B981">
              <Zap className="h-3 w-3" />
              Instant TN10
            </Badge>
          </div>

          <div className="rounded-xl border border-[#1E293B] bg-[#0B0F17] p-4">
            {barTxs.length === 0 ? (
              <div className="flex h-44 items-center justify-center text-xs text-slate-500">
                Complete a project payout to plot real-time Kaspa transaction settlement times.
              </div>
            ) : (
              <div className="flex h-44 items-end gap-2.5 pt-4">
                {barTxs.map((tx, idx) => {
                  const hasMeasured = typeof tx.settlement_ms === "number";
                  const ms = hasMeasured ? Number(tx.settlement_ms) : 650;
                  const pct = Math.max(12, Math.min(100, Math.round((ms / maxTxMs) * 100)));
                  return (
                    <div
                      key={tx.id}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                      title={`${tx.project_name}: ${tx.amount_tkas} TKAS (${
                        hasMeasured ? `${ms} ms` : "confirmed on TN10"
                      })`}
                    >
                      <span className="font-mono text-[10px] font-bold text-[#49EACB]">
                        {hasMeasured ? `${ms}ms` : `${tx.amount_tkas}T`}
                      </span>
                      <div
                        className="w-full max-w-[38px] rounded-t-md bg-gradient-to-t from-[#10B981] to-[#49EACB] transition-all"
                        style={{ height: `${pct}%` }}
                      />
                      <span className="w-full truncate text-center font-mono text-[10px] text-slate-400">
                        #{idx + 1}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Live Transaction Table */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">
            Confirmed Kaspa Testnet-10 Transactions ({txs.length})
          </h3>
          <span className="font-mono text-xs text-slate-400">explorer-tn10.kaspa.org</span>
        </div>

        {txs.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No on-chain transactions recorded yet. Approve a submission to watch it appear here.
          </p>
        ) : (
          <div className="space-y-2">
            {txs.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1E293B] bg-[#0B0F17] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                    <strong className="text-sm text-white">{tx.project_name}</strong>
                    <Badge color="#10B981">{tx.amount_tkas} TKAS</Badge>
                    {typeof tx.settlement_ms === "number" && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#49EACB]">
                        <Clock className="h-2.5 w-2.5" />
                        {tx.settlement_ms} ms
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-slate-400">
                    <span>TXID:</span>
                    <CopyText value={tx.tx_id} truncate={20} />
                  </div>
                </div>

                <a
                  href={tx.explorer_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#49EACB]/40 bg-[#49EACB]/10 px-3 py-1.5 font-semibold text-[#49EACB] transition hover:bg-[#49EACB]/20"
                >
                  Explorer <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
