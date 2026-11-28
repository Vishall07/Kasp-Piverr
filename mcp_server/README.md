# KAS-PIVERR MCP Server (`kas-piverr-mcp`)

Expose **KAS-PIVERR** (AI-verified micro-bounties + instant Kaspa `TN10` payouts) as an **MCP (Model Context Protocol)** server so Claude Desktop, Cursor, Antigravity, or any agent framework can post bounties, screen talent, verify deliverables, and settle Kaspa transactions directly.

## Exposed Tools

| Tool | Description |
|------|-------------|
| `list_projects` | List open or owned projects |
| `create_bounty` | Post a new bounty with `TKAS` budget and deliverable criteria |
| `list_applicants` | View applicants with AI-highlighted skills and junk-file alerts |
| `review_applicant` | Accept/reject an applicant or leave a comment |
| `submit_and_verify_deliverable` | Submit deliverables and run the 3-sub-agent LLM Market Router + Kaspa guardrails |
| `approve_and_release_kaspa_payout` | Release `TN10` payout for human-approved submissions |
| `verify_kaspa_tx` | Verify a `tx_hash` live against `api-tn10.kaspa.org` |
| `get_kaspa_telemetry` | Read live `TN10` RPC ping, BlockDAG DAA score, and recent settlement times |

## Quick Setup

```bash
cd mcp_server
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Client Configuration (Claude Desktop / Cursor / Antigravity)

```json
{
  "mcpServers": {
    "kas-piverr": {
      "command": "/Users/ashwinip/personal/coding/git_repo/Kasp-Piverr/mcp_server/.venv/bin/python",
      "args": ["/Users/ashwinip/personal/coding/git_repo/Kasp-Piverr/mcp_server/server.py"],
      "env": {
        "KAS_PIVERR_API_URL": "http://localhost:8000",
        "KAS_PIVERR_EMAIL": "your-email@example.com",
        "KAS_PIVERR_PASSWORD": "your-password"
      }
    }
  }
}
```

You can also pass `KAS_PIVERR_API_TOKEN` instead of email/password.
