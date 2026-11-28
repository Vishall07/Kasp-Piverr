import asyncio
import json
from typing import Any

import websockets

from app.config import settings


async def kaspa_wrpc_call(method: str, params: dict[str, Any] | None = None, timeout: float = 3.0) -> dict[str, Any]:
    """Send a single JSON wRPC request to the local rusty-kaspad node."""
    payload = {
        "id": 1,
        "method": method,
        "params": params or {},
    }
    async with websockets.connect(settings.kaspa_wrpc_json_url, open_timeout=timeout) as ws:
        await ws.send(json.dumps(payload))
        raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
        return json.loads(raw)


async def get_kaspa_status() -> dict[str, Any]:
    """Query server info and block DAG info from the local Kaspa node."""
    try:
        server_info = await kaspa_wrpc_call("getServerInfo")
        dag_info = await kaspa_wrpc_call("getBlockDagInfo")
        return {
            "connected": True,
            "endpoint": settings.kaspa_wrpc_json_url,
            "server_info": server_info.get("params", server_info),
            "dag_info": dag_info.get("params", dag_info),
        }
    except Exception as exc:
        return {
            "connected": False,
            "endpoint": settings.kaspa_wrpc_json_url,
            "error": str(exc),
        }
