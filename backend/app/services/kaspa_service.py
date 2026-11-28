import asyncio
import logging
import re
import secrets
import time
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import requests

#region Kaspa SDK Imports

try:
    from kaspa import (
        PrivateKey,
        Resolver,
        RpcClient,
        create_transactions,
    )

    KASPA_SDK_AVAILABLE = True
except ImportError:  # pragma: no cover - allows local inspection without SDK installed
    PrivateKey = None  # type: ignore[assignment]
    Resolver = None  # type: ignore[assignment]
    RpcClient = None  # type: ignore[assignment]
    create_transactions = None  # type: ignore[assignment]
    KASPA_SDK_AVAILABLE = False

#endregion

logger = logging.getLogger(__name__)

SOMPI_PER_KAS = Decimal("100000000")
NETWORK_ID = "testnet-10"
EXPLORER_TX_BASE = "https://explorer-tn10.kaspa.org/txs"

#region Kaspa Tesdocker compose up -d --build -Vtnet-10 Service


class KaspaService:
    """Async wrapper around the official Kaspa Python SDK for Testnet-10."""

    def __init__(self, network_id: str = NETWORK_ID) -> None:
        self.network_id = network_id
        self.client: Any = None
        self._connected = False
        self._tx_lock = asyncio.Lock()
        self._connect_lock = asyncio.Lock()

    async def connect(self) -> bool:
        if not KASPA_SDK_AVAILABLE:
            logger.warning("Kaspa Python SDK (`kaspa`) is not installed.")
            return False

        async with self._connect_lock:
            if self._connected and self.client is not None:
                return True
            try:
                self.client = RpcClient(resolver=Resolver(), network_id=self.network_id)
                await self.client.connect()
                self._connected = True
                logger.info("Connected to Kaspa %s via official Resolver.", self.network_id)
                return True
            except Exception as exc:
                self._connected = False
                logger.warning("Could not connect to Kaspa %s on startup: %s", self.network_id, exc)
                return False

    async def disconnect(self) -> None:
        if self.client is not None and self._connected:
            try:
                await self.client.disconnect()
            except Exception as exc:
                logger.warning("Error disconnecting Kaspa RPC client: %s", exc)
        self._connected = False
        self.client = None

    async def _ensure_connected(self) -> None:
        if not KASPA_SDK_AVAILABLE:
            raise RuntimeError("Kaspa Python SDK (`kaspa`) is not installed in this environment.")
        is_conn_attr = getattr(self.client, "is_connected", None) if self.client is not None else False
        client_alive = is_conn_attr() if callable(is_conn_attr) else bool(is_conn_attr) if is_conn_attr is not None else True
        if not self._connected or self.client is None or not client_alive:
            self._connected = False
            self.client = None
            ok = await self.connect()
            if not ok:
                raise RuntimeError(
                    f"Unable to connect to Kaspa {self.network_id} public RPC nodes."
                )

    async def _reconnect(self) -> None:
        await self.disconnect()
        ok = await self.connect()
        if not ok:
            raise RuntimeError(
                f"Unable to reconnect to Kaspa {self.network_id} public RPC nodes."
            )

    @staticmethod
    def _is_ws_disconnect(exc: Exception) -> bool:
        msg = str(exc).lower()
        return "websocket" in msg or "not connected" in msg or "closed" in msg

    def generate_wallet(self) -> dict[str, str]:
        """Generate a fresh Testnet-10 private key and kaspatest:... address."""
        if not KASPA_SDK_AVAILABLE:
            raise RuntimeError("Kaspa Python SDK (`kaspa`) is not installed.")
        private_key_hex = secrets.token_hex(32)
        priv = PrivateKey(private_key_hex)
        address = priv.to_public_key().to_address("testnet").to_string()
        return {
            "kaspa_address": address,
            "kaspa_private_key": private_key_hex,
        }

    def derive_address(self, private_key_hex: str) -> str:
        """Derive a Testnet-10 address from a 64-char hex private key."""
        if not KASPA_SDK_AVAILABLE:
            raise RuntimeError("Kaspa Python SDK (`kaspa`) is not installed.")
        priv = PrivateKey(private_key_hex.strip())
        return priv.to_public_key().to_address("testnet").to_string()

    async def get_balance(self, address: str) -> dict[str, Any]:
        """Fetch live Testnet-10 balance (in TKAS) and UTXO count for an address."""
        await self._ensure_connected()
        try:
            resp = await self.client.get_utxos_by_addresses({"addresses": [address]})
        except Exception as exc:
            if self._is_ws_disconnect(exc):
                await self._reconnect()
                resp = await self.client.get_utxos_by_addresses({"addresses": [address]})
            else:
                raise
        entries = resp.get("entries", []) if isinstance(resp, dict) else []

        total_sompi = 0
        for entry in entries:
            utxo_entry = entry.get("utxoEntry", {}) if isinstance(entry, dict) else {}
            amount = utxo_entry.get("amount", 0)
            total_sompi += int(amount)

        balance_tkas = (Decimal(total_sompi) / SOMPI_PER_KAS).quantize(Decimal("0.00000001"))
        return {
            "address": address,
            "network": self.network_id,
            "balance_tkas": float(balance_tkas),
            "balance_sompi": total_sompi,
            "utxo_count": len(entries),
        }

    async def send_tkas(
        self,
        sender_private_key: str,
        sender_address: str,
        receiver_address: str,
        amount_tkas: Decimal | float | str,
    ) -> dict[str, str]:
        """Send TKAS on Testnet-10 with an asyncio.Lock to prevent double-spend collisions."""
        await self._ensure_connected()

        amount_dec = Decimal(str(amount_tkas))
        if amount_dec <= 0:
            raise ValueError("Payment amount must be greater than 0 TKAS.")

        amount_sompi = int((amount_dec * SOMPI_PER_KAS).to_integral_value())

        async with self._tx_lock:
            try:
                utxo_resp = await self.client.get_utxos_by_addresses({"addresses": [sender_address]})
            except Exception as exc:
                if self._is_ws_disconnect(exc):
                    await self._reconnect()
                    utxo_resp = await self.client.get_utxos_by_addresses({"addresses": [sender_address]})
                else:
                    raise
            entries = utxo_resp.get("entries", []) if isinstance(utxo_resp, dict) else []
            if not entries:
                raise ValueError(
                    "No UTXOs available on sender Testnet-10 address. Fund it via the TN10 faucet first."
                )

            priv = PrivateKey(sender_private_key.strip())
            created = create_transactions(
                network_id=self.network_id,
                entries=entries,
                change_address=sender_address,
                outputs=[{"address": receiver_address, "amount": amount_sompi}],
                priority_fee=0,
            )

            pending_list = (
                created.get("transactions", []) if isinstance(created, dict) else list(created)
            )
            if not pending_list:
                raise RuntimeError("Kaspa SDK returned no pending transactions to submit.")

            started = time.perf_counter()
            last_tx_id = ""
            for pending in pending_list:
                pending.sign([priv])
                last_tx_id = str(await pending.submit(self.client))
            settlement_ms = int((time.perf_counter() - started) * 1000)

            explorer_url = f"{EXPLORER_TX_BASE}/{last_tx_id}"
            return {
                "tx_id": last_tx_id,
                "explorer_url": explorer_url,
                "settlement_ms": settlement_ms,
            }

    async def get_network_telemetry(self) -> dict[str, Any]:
        """Measure live Kaspa Testnet-10 RPC latency and fetch BlockDAG metrics."""
        started = time.perf_counter()
        try:
            await self._ensure_connected()
            dag_info: dict[str, Any] = {}
            if hasattr(self.client, "get_block_dag_info"):
                try:
                    raw = await self.client.get_block_dag_info({})
                except Exception as exc:
                    if self._is_ws_disconnect(exc):
                        await self._reconnect()
                        raw = await self.client.get_block_dag_info({})
                    else:
                        raise
                if isinstance(raw, dict):
                    dag_info = raw
            rpc_ping_ms = int((time.perf_counter() - started) * 1000)
            return {
                "connected": True,
                "network": self.network_id,
                "rpc_ping_ms": rpc_ping_ms,
                "block_count": dag_info.get("blockCount"),
                "header_count": dag_info.get("headerCount"),
                "virtual_daa_score": dag_info.get("virtualDaaScore"),
                "difficulty": dag_info.get("difficulty"),
            }
        except Exception as exc:
            return {
                "connected": False,
                "network": self.network_id,
                "rpc_ping_ms": int((time.perf_counter() - started) * 1000),
                "error": str(exc),
            }

    async def verify_transaction_on_tn10(self, tx_hash: str) -> dict[str, Any]:
        """Verify a transaction hash against the public Kaspa Testnet-10 REST API."""
        clean_hash = (tx_hash or "").strip()
        checked_at = datetime.now(timezone.utc).isoformat()
        explorer_url = f"{EXPLORER_TX_BASE}/{clean_hash}" if clean_hash else EXPLORER_TX_BASE

        is_real_hash = bool(re.fullmatch(r"[0-9a-fA-F]{64}", clean_hash))
        if not is_real_hash:
            return {
                "tx_hash": clean_hash,
                "verified_on_chain": False,
                "chain_status": "SIMULATED",
                "explorer_url": explorer_url,
                "checked_at": checked_at,
                "note": "Simulated or non-64-hex transaction ID.",
            }

        url = f"https://api-tn10.kaspa.org/transactions/{clean_hash}"
        try:
            resp = await asyncio.to_thread(requests.get, url, timeout=5)
            if resp.status_code == 200:
                payload = resp.json() if resp.content else {}
                is_accepted = bool(payload.get("is_accepted", True))
                return {
                    "tx_hash": clean_hash,
                    "verified_on_chain": True,
                    "chain_status": "CONFIRMED_ON_TN10" if is_accepted else "PENDING_OR_UNINDEXED",
                    "explorer_url": explorer_url,
                    "checked_at": checked_at,
                    "accepting_block_hash": payload.get("accepting_block_hash"),
                    "block_time": payload.get("block_time"),
                }
            return {
                "tx_hash": clean_hash,
                "verified_on_chain": False,
                "chain_status": "PENDING_OR_UNINDEXED",
                "explorer_url": explorer_url,
                "checked_at": checked_at,
                "note": f"Explorer API returned HTTP {resp.status_code}.",
            }
        except Exception as exc:
            return {
                "tx_hash": clean_hash,
                "verified_on_chain": False,
                "chain_status": "PENDING_OR_UNINDEXED",
                "explorer_url": explorer_url,
                "checked_at": checked_at,
                "note": f"TN10 API unreachable ({str(exc)[:100]}).",
            }


kaspa_service = KaspaService()

#endregion
