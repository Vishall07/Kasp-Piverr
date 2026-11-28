import asyncio
import json
import logging
import re
import time
from typing import Any

import requests

from app.config import settings

logger = logging.getLogger(__name__)

# Tier-to-provider model routing table
_PROVIDER_MODELS: dict[str, dict[str, str]] = {
    "openai": {
        "fast": "gpt-4o-mini",
        "mid": "gpt-4o-mini",
        "reasoning": "gpt-4o",
    },
    "openrouter": {
        "fast": "openai/gpt-4o-mini",
        "mid": "anthropic/claude-3.5-sonnet",
        "reasoning": "openai/gpt-4o",
    },
    "deepseek": {
        "fast": "deepseek-chat",
        "mid": "deepseek-chat",
        "reasoning": "deepseek-reasoner",
    },
    "mistral": {
        "fast": "mistral-small-latest",
        "mid": "mistral-medium-latest",
        "reasoning": "mistral-large-latest",
    },
    "anthropic": {
        "fast": "claude-3-5-haiku-latest",
        "mid": "claude-3-5-sonnet-latest",
        "reasoning": "claude-3-5-sonnet-latest",
    },
    "gemini": {
        "fast": "gemini-2.0-flash",
        "mid": "gemini-2.0-flash",
        "reasoning": "gemini-2.5-pro",
    },
}

_OPENAI_COMPAT_URLS: dict[str, str] = {
    "openai": "https://api.openai.com/v1/chat/completions",
    "openrouter": "https://openrouter.ai/api/v1/chat/completions",
    "deepseek": "https://api.deepseek.com/chat/completions",
    "mistral": "https://api.mistral.ai/v1/chat/completions",
}


def _extract_json(text: str) -> dict[str, Any] | None:
    text = text.strip()
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            try:
                parsed = json.loads(text[start : end + 1])
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
        return None


def _select_provider() -> tuple[str, str] | None:
    if not settings.llm_enabled:
        return None
    candidates = [
        ("openai", settings.openai_api_key),
        ("openrouter", settings.openrouter_api_key),
        ("gemini", settings.gemini_api_key),
        ("anthropic", settings.anthropic_api_key),
        ("deepseek", settings.deepseek_api_key),
        ("mistral", settings.mistral_api_key),
    ]
    for name, key in candidates:
        if key and key.strip():
            return name, key.strip()
    return None


def _extract_usage(provider: str, data: dict[str, Any]) -> dict[str, Any]:
    """Extract live token consumption (and cost if reported) from provider JSON."""
    if provider in _OPENAI_COMPAT_URLS:
        usage = data.get("usage") or {}
        prompt_t = int(usage.get("prompt_tokens") or 0)
        comp_t = int(usage.get("completion_tokens") or 0)
        total_t = int(usage.get("total_tokens") or (prompt_t + comp_t))
        raw_cost = usage.get("cost")
        cost_usd = float(raw_cost) if isinstance(raw_cost, (int, float)) else None
        return {
            "prompt_tokens": prompt_t,
            "completion_tokens": comp_t,
            "total_tokens": total_t,
            "cost_usd": cost_usd,
        }
    if provider == "anthropic":
        usage = data.get("usage") or {}
        prompt_t = int(usage.get("input_tokens") or 0)
        comp_t = int(usage.get("output_tokens") or 0)
        return {
            "prompt_tokens": prompt_t,
            "completion_tokens": comp_t,
            "total_tokens": prompt_t + comp_t,
            "cost_usd": None,
        }
    if provider == "gemini":
        usage = data.get("usageMetadata") or {}
        prompt_t = int(usage.get("promptTokenCount") or 0)
        comp_t = int(usage.get("candidatesTokenCount") or 0)
        total_t = int(usage.get("totalTokenCount") or (prompt_t + comp_t))
        return {
            "prompt_tokens": prompt_t,
            "completion_tokens": comp_t,
            "total_tokens": total_t,
            "cost_usd": None,
        }
    return {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0, "cost_usd": None}


def _call_provider_sync(
    provider: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    if provider in _OPENAI_COMPAT_URLS:
        body: dict[str, Any] = {
            "model": model,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if provider == "openrouter":
            body["usage"] = {"include": True}
        resp = requests.post(
            _OPENAI_COMPAT_URLS[provider],
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=body,
            timeout=25,
        )
        resp.raise_for_status()
        payload = resp.json()
        content = payload["choices"][0]["message"]["content"]
        return _extract_json(content), _extract_usage(provider, payload)

    if provider == "anthropic":
        resp = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "max_tokens": 1024,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_prompt}],
            },
            timeout=25,
        )
        resp.raise_for_status()
        payload = resp.json()
        blocks = payload.get("content", [])
        text = "\n".join(b.get("text", "") for b in blocks if isinstance(b, dict))
        return _extract_json(text), _extract_usage(provider, payload)

    if provider == "gemini":
        resp = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            params={"key": api_key},
            headers={"Content-Type": "application/json"},
            json={
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {
                    "temperature": 0.1,
                    "responseMimeType": "application/json",
                },
            },
            timeout=25,
        )
        resp.raise_for_status()
        payload = resp.json()
        candidates = payload.get("candidates", [])
        parts = candidates[0]["content"]["parts"] if candidates else []
        text = "\n".join(p.get("text", "") for p in parts if isinstance(p, dict))
        return _extract_json(text), _extract_usage(provider, payload)

    return None, {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0, "cost_usd": None}


async def run_subagent_json(
    tier: str,
    system_prompt: str,
    user_prompt: str,
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """Route a sub-agent JSON call to the configured LLM provider, or fall back cleanly."""
    selected = _select_provider()
    if selected is None:
        return None, {
            "provider": "deterministic",
            "model": f"deterministic-{tier}",
            "used_llm": False,
            "latency_ms": 0,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
            "cost_usd": None,
        }

    provider, api_key = selected
    model = _PROVIDER_MODELS.get(provider, {}).get(tier, "default")
    started = time.perf_counter()
    try:
        result, usage = await asyncio.to_thread(
            _call_provider_sync, provider, api_key, model, system_prompt, user_prompt
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        if result is not None:
            return result, {
                "provider": provider,
                "model": model,
                "used_llm": True,
                "latency_ms": latency_ms,
                **usage,
            }
    except Exception as exc:
        logger.warning("LLM router (%s/%s) failed, using deterministic fallback: %s", provider, model, exc)

    latency_ms = int((time.perf_counter() - started) * 1000)
    return None, {
        "provider": "deterministic",
        "model": f"fallback-{tier}",
        "used_llm": False,
        "latency_ms": latency_ms,
        "prompt_tokens": 0,
        "completion_tokens": 0,
        "total_tokens": 0,
        "cost_usd": None,
    }
