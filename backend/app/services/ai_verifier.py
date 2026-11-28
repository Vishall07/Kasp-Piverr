import random
from dataclasses import dataclass
from typing import Any

#region Simulated AI Verification Service

OUTCOMES = ("APPROVED", "NEEDS_HUMAN_APPROVAL", "REQUEST_CHANGES")

OUTCOME_SUMMARIES = {
    "APPROVED": (
        "Simulated AI Verification passed all deliverable checks. "
        "Automatic Kaspa Testnet-10 payout is triggered."
    ),
    "NEEDS_HUMAN_APPROVAL": (
        "Simulated AI Verification completed with partial confidence. "
        "Client review is required before releasing the Testnet-10 payout."
    ),
    "REQUEST_CHANGES": (
        "Simulated AI Verification flagged missing requirements. "
        "Please review the feedback and resubmit updated work."
    ),
}


@dataclass(frozen=True)
class AIVerificationResult:
    outcome: str
    summary: str


def simulate_ai_verification(submission: Any) -> AIVerificationResult:
    """
    Isolated simulated AI verifier.

    Randomly returns one of: APPROVED, NEEDS_HUMAN_APPROVAL, REQUEST_CHANGES.
    Replace this function body with a real LLM/agent call later without changing routes.
    """
    _ = submission  # Reserved for future LLM inspection of link, comments, and file_url
    outcome = random.choice(OUTCOMES)
    return AIVerificationResult(
        outcome=outcome,
        summary=OUTCOME_SUMMARIES[outcome],
    )


#endregion
