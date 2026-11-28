import json
import os
from typing import Any

import requests
from mcp.server.fastmcp import FastMCP

API_BASE = os.getenv("KAS_PIVERR_API_URL", "http://localhost:8000").rstrip("/")
API_TOKEN = os.getenv("KAS_PIVERR_API_TOKEN", "").strip()
API_EMAIL = os.getenv("KAS_PIVERR_EMAIL", "").strip()
API_PASSWORD = os.getenv("KAS_PIVERR_PASSWORD", "").strip()

mcp = FastMCP("kas-piverr-mcp")
_cached_token: str | None = API_TOKEN or None


def _get_token() -> str:
    global _cached_token
    if _cached_token:
        return _cached_token
    if not (API_EMAIL and API_PASSWORD):
        raise RuntimeError(
            "Set KAS_PIVERR_API_TOKEN (or KAS_PIVERR_EMAIL + KAS_PIVERR_PASSWORD) in env."
        )
    resp = requests.post(
        f"{API_BASE}/api/auth/login",
        json={"email": API_EMAIL, "password": API_PASSWORD},
        timeout=15,
    )
    resp.raise_for_status()
    _cached_token = resp.json()["access_token"]
    return _cached_token


def _headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {_get_token()}"}


def _handle(resp: requests.Response) -> Any:
    if resp.status_code == 401 and API_EMAIL and API_PASSWORD:
        global _cached_token
        _cached_token = None
    resp.raise_for_status()
    return resp.json() if resp.content else {"status": "ok"}


@mcp.tool()
def list_projects() -> str:
    """List projects visible to the authenticated Client or Freelancer."""
    resp = requests.get(f"{API_BASE}/api/projects", headers=_headers(), timeout=15)
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def create_bounty(
    name: str,
    description: str,
    payment_tkas: float,
    deliverable_criteria: list[dict[str, Any]] | None = None,
    external_link: str | None = None,
) -> str:
    """
    Create a new micro-bounty project on KAS-PIVERR (Client role).
    deliverable_criteria items: {"label": str, "required_for_payout": bool, "artifact_type": "test_link"|"video_link"|"build_filename"|"comment"}.
    """
    final_desc = description.strip()
    if deliverable_criteria:
        lines = [
            f"- [{'REQUIRED' if c.get('required_for_payout', True) else 'OPTIONAL'}] "
            f"{c['label']} ({c.get('artifact_type', 'comment')})"
            for c in deliverable_criteria
        ]
        final_desc = f"{final_desc}\n\n[Deliverable Criteria]\n" + "\n".join(lines)

    data: dict[str, Any] = {
        "name": name,
        "description": final_desc,
        "payment_tkas": str(payment_tkas),
    }
    if external_link:
        data["external_link"] = external_link
    resp = requests.post(f"{API_BASE}/api/projects", headers=_headers(), data=data, timeout=20)
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def list_applicants(project_id: str) -> str:
    """List applicants for a project, including AI-highlighted skills and junk-file alerts."""
    resp = requests.get(
        f"{API_BASE}/api/projects/{project_id}/applications",
        headers=_headers(),
        timeout=20,
    )
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def review_applicant(
    application_id: str,
    status: str | None = None,
    client_comment: str | None = None,
) -> str:
    """Accept or reject an applicant (status: ACCEPTED | REJECTED) or leave a comment."""
    payload: dict[str, Any] = {}
    if status is not None:
        payload["status"] = status
    if client_comment is not None:
        payload["client_comment"] = client_comment
    resp = requests.patch(
        f"{API_BASE}/api/applications/{application_id}",
        headers={**_headers(), "Content-Type": "application/json"},
        json=payload,
        timeout=15,
    )
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def submit_and_verify_deliverable(
    project_id: str,
    test_link: str | None = None,
    video_link: str | None = None,
    comments: str | None = None,
) -> str:
    """
    Submit deliverables for an IN_PROGRESS project and trigger the 3-sub-agent LLM Market Router.
    Auto-pays on Kaspa TN10 if APPROVED and within guardrails; otherwise routes to NEEDS_HUMAN_APPROVAL or REQUEST_CHANGES.
    """
    data: dict[str, Any] = {}
    if test_link:
        data["link"] = test_link
        data["test_link"] = test_link
    if video_link:
        data["video_link"] = video_link
    if comments:
        data["comments"] = comments
    resp = requests.post(
        f"{API_BASE}/api/projects/{project_id}/submit",
        headers=_headers(),
        data=data,
        timeout=60,
    )
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def approve_and_release_kaspa_payout(submission_id: str) -> str:
    """Manually approve a submission and release the Kaspa Testnet-10 payout."""
    resp = requests.post(
        f"{API_BASE}/api/submissions/{submission_id}/approve",
        headers=_headers(),
        timeout=30,
    )
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def verify_kaspa_tx(tx_hash: str) -> str:
    """Verify a Kaspa Testnet-10 transaction hash against api-tn10.kaspa.org."""
    resp = requests.post(
        f"{API_BASE}/api/kaspa/verify-tx",
        headers={**_headers(), "Content-Type": "application/json"},
        json={"tx_hash": tx_hash},
        timeout=15,
    )
    return json.dumps(_handle(resp), indent=2)


@mcp.tool()
def get_kaspa_telemetry() -> str:
    """Fetch live Kaspa TN10 RPC latency, BlockDAG metrics, and recent settlement timings."""
    resp = requests.get(f"{API_BASE}/api/kaspa/telemetry", headers=_headers(), timeout=15)
    return json.dumps(_handle(resp), indent=2)


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
