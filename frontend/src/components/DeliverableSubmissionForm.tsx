import { FormEvent, useEffect, useState } from "react";
import {
  CheckCircle2,
  Circle,
  FileCode2,
  Link2,
  Sparkles,
  Upload,
  Video,
} from "lucide-react";
import { DeliverableArtifactKey, DeliverableCriterion, Project } from "../lib/api";
import { ARTIFACT_LABELS, computeProofHash, extractProjectCriteria } from "../lib/criteria";
import { Badge, Button, Input, Textarea } from "./ui";

interface DeliverableSubmissionFormProps {
  project: Project;
  submitting: boolean;
  onSubmit: (formData: FormData) => Promise<void>;
  onCancel?: () => void;
}

export function DeliverableSubmissionForm({
  project,
  submitting,
  onSubmit,
  onCancel,
}: DeliverableSubmissionFormProps) {
  const criteria: DeliverableCriterion[] = extractProjectCriteria(project);

  const [testLink, setTestLink] = useState("");
  const [videoLink, setVideoLink] = useState("");
  const [buildFile, setBuildFile] = useState<File | null>(null);
  const [buildFilename, setBuildFilename] = useState("");
  const [qaNotes, setQaNotes] = useState("");
  const [selectedCriteriaIds, setSelectedCriteriaIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const initial: Record<string, boolean> = {};
    criteria.forEach((c) => {
      initial[c.id] = c.required_for_payout;
    });
    setSelectedCriteriaIds(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  function isArtifactProvided(type: DeliverableArtifactKey): boolean {
    if (type === "test_link") return testLink.trim().length > 0;
    if (type === "video_link") return videoLink.trim().length > 0;
    if (type === "build_filename") return Boolean(buildFile || buildFilename.trim());
    return qaNotes.trim().length >= 10;
  }

  function toggleCriterion(id: string) {
    setSelectedCriteriaIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function applyDemoPreset(mode: "pass" | "review") {
    const nextSelected: Record<string, boolean> = {};
    criteria.forEach((c) => {
      nextSelected[c.id] = true;
    });
    setSelectedCriteriaIds(nextSelected);

    if (mode === "pass") {
      setTestLink("https://staging.kas-piverr.demo/qa-build-42");
      setVideoLink("https://loom.com/share/kaspa-tn10-full-flow-demo");
      setBuildFilename("vite-build-tn10-pass.log");
      setQaNotes(
        "Verified full end-to-end flow on staging: wallet connection, escrow check, and Kaspa TN10 settlement confirmed with zero console errors."
      );
    } else {
      setTestLink("https://staging.kas-piverr.demo/partial-check");
      setVideoLink("");
      setBuildFilename("partial-console.log");
      setQaNotes("Initial smoke test completed; video walkthrough pending client review.");
    }
  }

  const requiredCriteria = criteria.filter((c) => c.required_for_payout);
  const fulfilledRequiredCount = requiredCriteria.filter(
    (c) => selectedCriteriaIds[c.id] && isArtifactProvided(c.artifact_type)
  ).length;
  const allRequiredReady =
    requiredCriteria.length === 0 || fulfilledRequiredCount === requiredCriteria.length;

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const selectedList = criteria.filter((c) => selectedCriteriaIds[c.id]);
    const proofHash = computeProofHash(
      `${project.id}:${testLink}:${videoLink}:${buildFile?.name || buildFilename}:${qaNotes}`
    );

    const summaryLines = [
      qaNotes.trim() || "Submitted project deliverable for verification.",
      videoLink.trim() ? `Video Walkthrough: ${videoLink.trim()}` : null,
      buildFile?.name || buildFilename.trim()
        ? `Build/Console Log: ${buildFile?.name || buildFilename.trim()}`
        : null,
      selectedList.length > 0
        ? `Mapped Criteria: ${selectedList.map((c) => c.label).join(", ")}`
        : null,
      `Proof Hash: ${proofHash}`,
    ].filter(Boolean);

    const form = new FormData();
    const primaryLink = testLink.trim() || videoLink.trim();
    if (primaryLink) form.append("link", primaryLink);
    form.append("comments", summaryLines.join("\n"));
    if (buildFile) form.append("file", buildFile);

    // Structured fields for extended backend/mock compatibility
    if (testLink.trim()) form.append("test_link", testLink.trim());
    if (videoLink.trim()) form.append("video_link", videoLink.trim());
    if (buildFile?.name || buildFilename.trim()) {
      form.append("build_filename", buildFile?.name || buildFilename.trim());
    }
    form.append(
      "selected_criteria",
      JSON.stringify(selectedList.map((c) => ({ id: c.id, label: c.label, artifact_type: c.artifact_type })))
    );
    form.append("submission_proof_hash", proofHash);

    await onSubmit(form);
  }

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4">
      {/* Demo Preset Quick-Fill */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1E293B] bg-[#0B0F17] px-3.5 py-2.5">
        <span className="text-xs font-semibold text-slate-400">Quick Demo Presets:</span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            tone="ghost"
            onClick={() => applyDemoPreset("pass")}
            className="px-2.5 py-1 text-xs"
          >
            <Sparkles className="h-3 w-3 text-[#10B981]" />
            High-Confidence Pass
          </Button>
          <Button
            type="button"
            tone="ghost"
            onClick={() => applyDemoPreset("review")}
            className="px-2.5 py-1 text-xs"
          >
            Needs Human Review
          </Button>
        </div>
      </div>

      {/* Deliverable Criteria Selection & Readiness */}
      <div className="space-y-2 rounded-xl border border-[#1E293B] bg-[#0B0F17] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Deliverable / Milestone Criteria ({fulfilledRequiredCount}/{requiredCriteria.length}{" "}
            required ready)
          </span>
          <Badge color={allRequiredReady ? "#10B981" : "#F59E0B"}>
            {allRequiredReady ? "Ready for Verification" : "Attach Required Artifacts"}
          </Badge>
        </div>

        <div className="space-y-1.5">
          {criteria.map((c) => {
            const checked = Boolean(selectedCriteriaIds[c.id]);
            const provided = isArtifactProvided(c.artifact_type);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCriterion(c.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                  checked
                    ? "border-[#49EACB]/40 bg-[#49EACB]/10 text-slate-100"
                    : "border-[#1E293B] bg-[#131A26] text-slate-400"
                }`}
              >
                <span className="flex items-center gap-2">
                  {checked && provided ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                  ) : (
                    <Circle
                      className={`h-4 w-4 shrink-0 ${
                        checked ? "text-[#49EACB]" : "text-slate-600"
                      }`}
                    />
                  )}
                  <span className="font-medium">{c.label}</span>
                </span>

                <span className="flex items-center gap-1.5">
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {ARTIFACT_LABELS[c.artifact_type]}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      c.required_for_payout
                        ? "bg-[#49EACB]/15 text-[#49EACB]"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {c.required_for_payout ? "Required" : "Optional"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Deliverable Artifact Inputs */}
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Link2 className="h-3.5 w-3.5 text-[#49EACB]" />
            Test Link (URL)
          </label>
          <Input
            type="url"
            placeholder="https://staging.example.com/..."
            value={testLink}
            onChange={(e) => setTestLink(e.target.value)}
          />
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Video className="h-3.5 w-3.5 text-[#49EACB]" />
            Test Video Link (URL)
          </label>
          <Input
            type="url"
            placeholder="https://loom.com/share/..."
            value={videoLink}
            onChange={(e) => setVideoLink(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <FileCode2 className="h-3.5 w-3.5 text-[#49EACB]" />
            Upload Build / Console Log
          </label>
          <input
            type="file"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setBuildFile(f);
              if (f) setBuildFilename(f.name);
            }}
            className="w-full rounded-lg border border-[#1E293B] bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#49EACB]/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#49EACB]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
            Build Log Reference (if no file)
          </label>
          <Input
            type="text"
            placeholder="vite-build-pass.log"
            value={buildFilename}
            onChange={(e) => setBuildFilename(e.target.value)}
            className="font-mono text-xs"
          />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-400">
          QA Findings &amp; Reproduction Notes
        </label>
        <Textarea
          rows={3}
          placeholder="Describe what you tested, reproduction steps, and verification results..."
          value={qaNotes}
          onChange={(e) => setQaNotes(e.target.value)}
        />
      </div>

      <div className="flex items-center justify-end gap-2.5 pt-1">
        {onCancel && (
          <Button type="button" tone="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          <Upload className="h-4 w-4" />
          {submitting ? "Verifying..." : "Submit for AI Verification"}
        </Button>
      </div>
    </form>
  );
}
