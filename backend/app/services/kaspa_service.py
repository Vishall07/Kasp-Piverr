import asyncio
import logging
import secrets
from decimal import Decimal
from typing import Any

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
        if not self._connected or self.client is None:
            ok = await self.connect()
            if not ok:
                raise RuntimeError(
                    f"Unable to connect to Kaspa {self.network_id} public RPC nodes."
                )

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
        resp = await self.client.get_utxos_by_addresses({"addresses": [address]})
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
            utxo_resp = await self.client.get_utxos_by_addresses({"addresses": [sender_address]})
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

            last_tx_id = ""
            for pending in pending_list:
                pending.sign([priv])
                last_tx_id = str(await pending.submit(self.client))

            explorer_url = f"{EXPLORER_TX_BASE}/{last_tx_id}"
            return {
                "tx_id": last_tx_id,
                "explorer_url": explorer_url,
            }


kaspa_service = KaspaService()

#endregion
