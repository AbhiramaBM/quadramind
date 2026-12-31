import json
import re

import httpx

import config


class AIUnavailable(Exception):
    def __init__(self, message, code="ollama_down"):
        super().__init__(message)
        self.message = message
        self.code = code


def make_client():
    return httpx.AsyncClient(base_url=config.OLLAMA_URL, timeout=httpx.Timeout(config.OLLAMA_TIMEOUT, connect=4.0))


def _ready(names):
    m = config.MODEL
    return m in names or (":" not in m and f"{m}:latest" in names)


async def health():
    out = {"up": False, "model": config.MODEL, "model_ready": False, "models": []}
    try:
        async with make_client() as c:
            r = await c.get("/api/tags", timeout=4)
            names = [m["name"] for m in r.json().get("models", [])]
    except Exception:
        return out
    out.update(up=True, models=names, model_ready=_ready(names))
    return out


def _payload(messages, stream, json_mode, temperature):
    p = {
        "model": config.MODEL,
        "messages": messages,
        "stream": stream,
        "keep_alive": "30m",
        "options": {"temperature": temperature, "num_ctx": config.NUM_CTX},
    }
    if json_mode:
        p["format"] = "json"
    return p


def _wrap(e):
    if isinstance(e, httpx.ConnectError):
        return AIUnavailable("The local AI (Ollama) is not running. Start Ollama and try again.", "ollama_down")
    if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
        return AIUnavailable(f"The model '{config.MODEL}' is not installed. Run: ollama pull {config.MODEL}", "model_missing")
    if isinstance(e, httpx.TimeoutException):
        return AIUnavailable("The local model took too long to answer. A smaller model may suit this computer better.", "timeout")
    return AIUnavailable("The local AI returned an error. Check the Ollama window for details.", "ollama_error")


async def chat(messages, json_mode=False, temperature=0.6):
    try:
        async with make_client() as c:
            r = await c.post("/api/chat", json=_payload(messages, False, json_mode, temperature))
            r.raise_for_status()
            return r.json()["message"]["content"]
    except AIUnavailable:
        raise
    except Exception as e:
        raise _wrap(e)


async def stream(messages, temperature=0.8):
    try:
        async with make_client() as c:
            async with c.stream("POST", "/api/chat", json=_payload(messages, True, False, temperature)) as r:
                if r.status_code >= 400:
                    await r.aread()
                    r.raise_for_status()
                async for line in r.aiter_lines():
                    if not line.strip():
                        continue
                    obj = json.loads(line)
                    piece = obj.get("message", {}).get("content", "")
                    if piece:
                        yield piece
                    if obj.get("done"):
                        break
    except Exception as e:
        raise _wrap(e)


def parse_json(text):
    text = text.strip()
    text = re.sub(r"^```(?:json)?|```$", "", text, flags=re.M).strip()
    try:
        return json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, flags=re.S)
        if m:
            return json.loads(m.group(0))
        raise


async def chat_json(messages, temperature=0.4):
    # small local models slip now and then, so one retry with a firmer instruction
    last = None
    for attempt in range(2):
        msgs = messages if attempt == 0 else messages + [
            {"role": "user", "content": "Your last reply was not valid JSON. Reply again with only the JSON object."}]
        raw = await chat(msgs, json_mode=True, temperature=temperature)
        try:
            obj = parse_json(raw)
            if isinstance(obj, dict):
                return obj
        except ValueError as e:
            last = e
    raise AIUnavailable("The model did not return a usable answer. Try again, or use a larger model.", "bad_json")
