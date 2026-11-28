import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ChainVerificationResult, verifyTxOnTn10 } from "../lib/api";
import { Badge, Button, CopyText } from "./ui";

interface PayoutReceiptCardProps {
  token: string;
  txId: string;
  amountTkas?: number | null;
  explorerUrl?: string | null;
  submissionProofHash?: string | null;
  settlementMode?: string | null;
  fromAddress?: string | null;
  toAddress?: string | null;
  settlementMs?: number | null;
  summaryText?: string | null;
}

export function PayoutReceiptCard({
  token,
  txId,
  amountTkas,
  explorerUrl,
  submissionProofHash,
  settlementMode,
  fromAddress,
  toAddress,
  settlementMs,
  summaryText,
}: PayoutReceiptCardProps) {
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<ChainVerificationResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const isLiveTn10 =
    settlementMode === "TN10" ||
    (!settlementMode && /^[0-9a-fA-F]{64}$/.test((txId || "").trim()));
  const finalExplorerUrl = explorerUrl || `https://explorer-tn10.kaspa.org/txs/${txId}`;

  async function handleVerify() {
    if (!txId) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await verifyTxOnTn10(token, txId);
      setVerifyResult(res);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : "Could not verify on TN10");
    } finally {
      setVerifying(false);
    }
  }

  function handleDownloadProof() {
    const payload = {
      network: "kaspa-testnet-10",
      settlement_mode: isLiveTn10 ? "TN10" : "SIMULATED",
      tx_hash: txId,
      amount_tkas: amountTkas ?? null,
      from_address: fromAddress ?? null,
      to_address: toAddress ?? null,
      submission_proof_hash: submissionProofHash ?? null,
      explorer_url: finalExplorerUrl,
      chain_verification: verifyResult ?? null,
      exported_at: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kaspa-tn10-proof-${txId.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-3 rounded-xl border-2 border-[#49EACB]/60 bg-gradient-to-br from-[#49EACB]/15 via-[#131A26] to-[#10B981]/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#49EACB]">
            <ShieldCheck className="h-4 w-4" />
            Kaspa Settlement Receipt
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
              isLiveTn10
                ? "border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]"
                : "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]"
            }`}
          >
            {isLiveTn10 ? "Live TN10 Tx" : "Simulated Fallback"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof settlementMs === "number" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#49EACB]/30 bg-[#49EACB]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#49EACB]">
              <Clock className="h-2.5 w-2.5" />
              {settlementMs} ms
            </span>
          )}
          {typeof amountTkas === "number" && (
            <Badge color="#10B981">{amountTkas} TKAS Paid</Badge>
          )}
        </div>
      </div>

      {summaryText && <p className="text-sm text-slate-100">{summaryText}</p>}

      <div className="space-y-1.5 rounded-lg border border-[#1E293B] bg-[#0B0F17]/90 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-slate-400">TX Hash</span>
          <CopyText value={txId} truncate={22} />
        </div>

        {submissionProofHash && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              SHA-256 Proof
            </span>
            <CopyText value={submissionProofHash} truncate={22} />
          </div>
        )}

        {(fromAddress || toAddress) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            {fromAddress && (
              <span>
                From: <CopyText value={fromAddress} truncate={12} />
              </span>
            )}
            {toAddress && (
              <span>
                → To: <CopyText value={toAddress} truncate={12} />
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <a
          href={finalExplorerUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#49EACB]/40 bg-[#49EACB]/10 px-3 py-1.5 text-xs font-semibold text-[#49EACB] transition hover:bg-[#49EACB]/20"
        >
          View on TN10 Explorer
          <ExternalLink className="h-3 w-3" />
        </a>

        <Button
          type="button"
          tone="ghost"
          disabled={verifying}
          onClick={handleVerify}
          className="px-3 py-1.5 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${verifying ? "animate-spin" : ""}`} />
          {verifying ? "Checking TN10..." : "Verify on TN10"}
        </Button>

        <Button
          type="button"
          tone="ghost"
          onClick={handleDownloadProof}
          className="px-3 py-1.5 text-xs"
        >
          <Download className="h-3.5 w-3.5" />
          Export Proof JSON
        </Button>
      </div>

      {verifyError && <p className="text-xs text-rose-400">{verifyError}</p>}

      {verifyResult && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            verifyResult.verified_on_chain
              ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]"
              : "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
            {verifyResult.verified_on_chain ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            {verifyResult.chain_status}
          </span>
          <span className="font-mono text-[10px] opacity-80">
            Checked: {new Date(verifyResult.checked_at).toLocaleTimeString()}
            {verifyResult.note ? ` · ${verifyResult.note}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}
