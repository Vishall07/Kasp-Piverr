import hashlib
import json
import re
from dataclasses import dataclass
from typing import Any

from app.services.llm_router import run_subagent_json

CRITERIA_MARKER = "\n\n[Deliverable Criteria]\n"


@dataclass(frozen=True)
class AIVerificationResult:
    outcome: str
    summary: str
    confidence: float
    proof_hash: str
    criteria_results: list[dict[str, Any]]
    sub_agents: list[dict[str, Any]]


def _parse_criteria_from_description(description: str) -> list[dict[str, Any]]:
    idx = description.find(CRITERIA_MARKER)
    if idx < 0:
        return []
    block = description[idx + len(CRITERIA_MARKER) :].strip()
    if block == "- [NONE]":
        return []
    parsed: list[dict[str, Any]] = []
    for line in block.splitlines():
        m = re.match(
            r"^- \[(REQUIRED|OPTIONAL)\]\s+(.+?)\s+\((test_link|video_link|build_filename|comment)\)\s*$",
            line.strip(),
        )
        if m:
            parsed.append(
                {
                    "required_for_payout": m.group(1) == "REQUIRED",
                    "criterion": m.group(2).strip(),
                    "artifact_type": m.group(3),
                }
            )
    return parsed


def _deterministic_criteria_eval(
    criteria: list[dict[str, Any]],
    submission: dict[str, Any],
) -> list[dict[str, Any]]:
    test_link = (submission.get("test_link") or submission.get("link") or "").strip()
    video_link = (submission.get("video_link") or "").strip()
    file_url = (submission.get("file_url") or "").strip()
    build_filename = (submission.get("build_filename") or "").strip()
    comments = (submission.get("comments") or "").strip()

    if not criteria:
        has_any = bool(test_link or video_link or file_url or len(comments) >= 12)
        return [
            {
                "criterion": "Deliverable submission completeness",
                "required_for_payout": True,
                "status": "PASSED" if has_any else "FAILED",
                "score": 0.90 if has_any else 0.35,
                "reason": (
                    "Deliverable evidence provided."
                    if has_any
                    else "Provide a valid link, file, or detailed QA notes."
                ),
            }
        ]

    results: list[dict[str, Any]] = []
    for item in criteria:
        atype = item["artifact_type"]
        if atype == "test_link":
            passed = bool(test_link)
        elif atype == "video_link":
            passed = bool(video_link or "video" in comments.lower() or "loom.com" in comments.lower())
        elif atype == "build_filename":
            passed = bool(file_url or build_filename or "log" in comments.lower())
        else:
            passed = len(comments) >= 12

        results.append(
            {
                "criterion": item["criterion"],
                "required_for_payout": item["required_for_payout"],
                "status": "PASSED" if passed else "FAILED",
                "score": 0.91 if passed else 0.40,
                "reason": (
                    f"Verified {atype} evidence in submission."
                    if passed
                    else f"Missing or insufficient {atype} evidence."
                ),
            }
        )
    return results


async def verify_submission_with_orchestrator(
    project_id: str,
    project_name: str,
    project_description: str,
    payment_tkas: float,
    submission: dict[str, Any],
) -> AIVerificationResult:
    """
    Orchestrates 3 sub-agents across the LLM Market Router:
      1. Sub-Agent A (fast): Draft / Classify submitted artifacts
      2. Sub-Agent B (mid): Evaluate each deliverable criterion
      3. Sub-Agent C (reasoning): Reason on confidence & apply deterministic Kaspa guardrails
    Falls back cleanly to deterministic evaluation if no LLM key is configured.
    """
    criteria = _parse_criteria_from_description(project_description)
    payload_str = json.dumps(
        {
            "project_id": project_id,
            "project_name": project_name,
            "payment_tkas": payment_tkas,
            "criteria": criteria,
            "submission": submission,
        },
        sort_keys=True,
    )
    proof_hash = "0x" + hashlib.sha256(payload_str.encode("utf-8")).hexdigest()[:24]

    # Sub-Agent A: Draft / Classify (fast tier)
    sub_a_json, sub_a_meta = await run_subagent_json(
        tier="fast",
        system_prompt=(
            "You are Sub-Agent A (Draft/Classify) in a micro-freelance QA orchestrator. "
            "Inspect the submission artifacts and return strict JSON: "
            '{"has_test_link": bool, "has_video_link": bool, "has_build_log": bool, '
            '"notes_quality": "high"|"medium"|"low", "classification_note": str}.'
        ),
        user_prompt=payload_str,
    )

    # Sub-Agent B: Criteria Verification (mid tier)
    sub_b_json, sub_b_meta = await run_subagent_json(
        tier="mid",
        system_prompt=(
            "You are Sub-Agent B (Criteria Verify) in a micro-freelance QA orchestrator. "
            "Evaluate each criterion against the submission & Sub-Agent A classification. "
            "Return strict JSON: "
            '{"criteria_results": [{"criterion": str, "required_for_payout": bool, '
            '"status": "PASSED"|"FAILED", "score": float, "reason": str}]}.'
        ),
        user_prompt=json.dumps(
            {
                "criteria": criteria,
                "submission": submission,
                "sub_agent_a": sub_a_json,
            }
        ),
    )

    fallback_results = _deterministic_criteria_eval(criteria, submission)
    if (
        sub_b_json
        and isinstance(sub_b_json.get("criteria_results"), list)
        and len(sub_b_json["criteria_results"]) > 0
    ):
        criteria_results = [
            {
                "criterion": str(r.get("criterion", "")),
                "required_for_payout": bool(r.get("required_for_payout", True)),
                "status": "PASSED" if str(r.get("status", "")).upper() == "PASSED" else "FAILED",
                "score": float(r.get("score", 0.85 if str(r.get("status", "")).upper() == "PASSED" else 0.4)),
                "reason": str(r.get("reason", "")),
            }
            for r in sub_b_json["criteria_results"]
        ]
    else:
        criteria_results = fallback_results

    # Sub-Agent C: Verify / Reason (reasoning tier)
    sub_c_json, sub_c_meta = await run_subagent_json(
        tier="reasoning",
        system_prompt=(
            "You are Sub-Agent C (Verify/Reason) in a Kaspa micro-freelance payout gate. "
            "Given the criteria evaluation and bounty amount, return strict JSON: "
            '{"confidence": float (0.0 to 1.0), "summary": str (1-2 concise sentences)}.'
        ),
        user_prompt=json.dumps(
            {
                "project_name": project_name,
                "payment_tkas": payment_tkas,
                "criteria_results": criteria_results,
            }
        ),
    )

    passed_count = sum(1 for r in criteria_results if r["status"] == "PASSED")
    total_count = max(1, len(criteria_results))
    avg_score = sum(float(r.get("score", 0.5)) for r in criteria_results) / total_count
    required_failed = any(
        r.get("required_for_payout") and r.get("status") != "PASSED" for r in criteria_results
    )

    if sub_c_json and isinstance(sub_c_json.get("confidence"), (int, float)):
        confidence = max(0.0, min(1.0, float(sub_c_json["confidence"])))
    else:
        confidence = round(avg_score, 2)

    # Enforce deterministic Kaspa payout guardrails
    if required_failed:
        outcome = "REQUEST_CHANGES"
    elif payment_tkas > 10.0 or confidence < 0.80:
        outcome = "NEEDS_HUMAN_APPROVAL"
    else:
        outcome = "APPROVED"

    if sub_c_json and isinstance(sub_c_json.get("summary"), str) and sub_c_json["summary"].strip():
        summary = sub_c_json["summary"].strip()
    elif outcome == "APPROVED":
        summary = (
            f"All {passed_count}/{total_count} deliverable checks passed "
            f"(confidence {confidence:.2f}). Ready for Kaspa TN10 settlement."
        )
    elif outcome == "NEEDS_HUMAN_APPROVAL":
        reason_tag = "bounty > 10.0 TKAS" if payment_tkas > 10.0 else f"confidence {confidence:.2f} < 0.80"
        summary = (
            f"Escalated to human approval ({reason_tag}). "
            f"{passed_count}/{total_count} criteria passed."
        )
    else:
        summary = (
            f"Changes requested: {passed_count}/{total_count} criteria passed; "
            "one or more required deliverables are missing or incomplete."
        )

    sub_agents = [
        {
            "role": "Sub-Agent A · Draft/Classify",
            "budget_share": "10%",
            "est_cost_usd": "$0.01",
            **sub_a_meta,
        },
        {
            "role": "Sub-Agent B · Criteria Verify",
            "budget_share": "30%",
            "est_cost_usd": "$0.06",
            **sub_b_meta,
        },
        {
            "role": "Sub-Agent C · Verify/Reason",
            "budget_share": "60%",
            "est_cost_usd": "$0.18",
            **sub_c_meta,
        },
    ]

    return AIVerificationResult(
        outcome=outcome,
        summary=summary,
        confidence=round(confidence, 2),
        proof_hash=proof_hash,
        criteria_results=criteria_results,
        sub_agents=sub_agents,
    )


def simulate_ai_verification(submission: Any) -> AIVerificationResult:
    """Backward-compatible synchronous fallback wrapper."""
    results = _deterministic_criteria_eval([], submission if isinstance(submission, dict) else {})
    passed = results[0]["status"] == "PASSED"
    return AIVerificationResult(
        outcome="APPROVED" if passed else "REQUEST_CHANGES",
        summary="Deterministic verification completed.",
        confidence=0.90 if passed else 0.40,
        proof_hash="0x" + hashlib.sha256(str(submission).encode("utf-8")).hexdigest()[:24],
        criteria_results=results,
        sub_agents=[],
    )
