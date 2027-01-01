"""Provider-independent optional hosted LLM adapter.

Disabled by default. QuadraMinds never requires a local model or a single paid API
provider, never hardcodes keys, and never fakes AI generation when unconfigured.
When QM_LLM_PROVIDER, QM_LLM_BASE_URL, QM_LLM_API_KEY, and QM_LLM_MODEL are all
configured, callers may optionally enhance grounded responses through OpenAI-compatible
or Anthropic-compatible HTTP endpoints.
"""
import httpx

import config


class HostedLLMError(Exception):
    def __init__(self, message, code="llm_unavailable"):
        super().__init__(message)
        self.message = message
        self.code = code


def is_configured():
    return bool(
        config.LLM_PROVIDER in ("openai_compatible", "anthropic_compatible")
        and config.LLM_BASE_URL
        and config.LLM_API_KEY
        and config.LLM_MODEL
    )


def status():
    return {
        "configured": is_configured(),
        "provider": config.LLM_PROVIDER or "none",
        "model": config.LLM_MODEL if is_configured() else None,
        "mode": "hosted_adapter" if is_configured() else "retrieval_only",
    }


async def generate(system_prompt, messages, temperature=0.4, max_tokens=450):
    if not is_configured():
        return None
    timeout = httpx.Timeout(config.LLM_TIMEOUT, connect=5.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            if config.LLM_PROVIDER == "openai_compatible":
                payload = {
                    "model": config.LLM_MODEL,
                    "messages": [{"role": "system", "content": system_prompt}, *messages],
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
                r = await client.post(
                    f"{config.LLM_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {config.LLM_API_KEY}", "Content-Type": "application/json"},
                    json=payload,
                )
                r.raise_for_status()
                data = r.json()
                return data["choices"][0]["message"]["content"].strip()

            if config.LLM_PROVIDER == "anthropic_compatible":
                payload = {
                    "model": config.LLM_MODEL,
                    "system": system_prompt,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                }
                r = await client.post(
                    f"{config.LLM_BASE_URL}/v1/messages",
                    headers={
                        "x-api-key": config.LLM_API_KEY,
                        "anthropic-version": "2023-06-01",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
                r.raise_for_status()
                data = r.json()
                blocks = [b.get("text", "") for b in (data.get("content") or []) if b.get("type") == "text"]
                return "\n".join(blocks).strip()
    except Exception as e:
        raise HostedLLMError(f"Configured hosted LLM request failed ({type(e).__name__}). Falling back to retrieval mode.")
    return None
