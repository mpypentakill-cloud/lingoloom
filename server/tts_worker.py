#!/usr/bin/env python3
"""LingoLoom TTS worker.

Invoked by the Node gateway as:

    <python> server/tts_worker.py <provider> <output-file>

The request arrives as JSON on stdin:

    {"text": "...", "voice": "...", "lang": "en", "rate": 1.0, "slow": false}

Supported providers: edge (edge-tts, MP3), gtts (gTTS, MP3), espeak
(espeak-ng / espeak, WAV). On success the audio is written to <output-file>
and the process exits 0. On failure a concise one-line diagnostic is printed
to stderr and the process exits non-zero:

    2  missing/invalid request, or missing Python module
    3  missing espeak-ng/espeak executable
    1  synthesis failed (network error, invalid voice, ...)

Never logs the text being spoken or any credentials.
"""

from __future__ import annotations

import asyncio
import inspect
import json
import os
import re
import shutil
import subprocess
import sys

TEXT_MAX = 1800
EDGE_DEFAULT_VOICE = "en-US-AvaMultilingualNeural"
EDGE_CONNECT_TIMEOUT = 5
EDGE_ATTEMPTS = 2
ESPEAK_DEFAULT_SPEED = 175


def fail(message: object, code: int = 1) -> "NoReturn":  # type: ignore[name-defined]
    """Print one concise line to stderr and exit with ``code``."""
    clean = " ".join(str(message).split())
    if len(clean) > 700:
        clean = clean[:700] + "..."
    print(clean, file=sys.stderr, flush=True)
    raise SystemExit(code)


def sanitize_exception(exc: BaseException) -> str:
    """Turn an exception into a short, single-line message without URLs."""
    text = f"{type(exc).__name__}: {exc}"
    text = re.sub(r"wss?://\S+", "[url]", text)
    text = re.sub(r"https?://\S+", "[url]", text)
    text = " ".join(text.split())
    if len(text) > 300:
        text = text[:300] + "..."
    return text


def clamp(value: object, low: float, high: float, default: float) -> float:
    try:
        number = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    if number != number:  # NaN
        return default
    return max(low, min(high, number))


def edge_rate(rate: object) -> str:
    """Map 1.0 -> "+0%", 0.8 -> "-20%", 1.2 -> "+20%" (edge-tts format)."""
    percent = int(round((clamp(rate, 0.25, 2.5, 1.0) - 1.0) * 100))
    return f"{percent:+d}%"


def remove_partial(path: str) -> None:
    try:
        if os.path.exists(path):
            os.remove(path)
    except OSError:
        pass


def audio_ready(path: str) -> bool:
    try:
        return os.path.isfile(path) and os.path.getsize(path) > 0
    except OSError:
        return False


# --------------------------------------------------------------------------- #
# Providers
# --------------------------------------------------------------------------- #


def synthesize_edge(text: str, voice: str, rate: object, out: str) -> None:
    try:
        import edge_tts  # type: ignore[import-not-found]
    except Exception as exc:  # pragma: no cover - depends on the environment
        fail(
            f"edge-tts Python module is not installed for {sys.executable} "
            f"(pip install edge-tts): {sanitize_exception(exc)}",
            2,
        )

    chosen_voice = (voice or "").strip() or EDGE_DEFAULT_VOICE
    kwargs: dict[str, object] = {"rate": edge_rate(rate)}
    # Newer edge-tts releases expose a connect timeout. A short value lets
    # aiohttp fail over to the next DNS address when one edge IP is slow.
    try:
        if "connect_timeout" in inspect.signature(edge_tts.Communicate.__init__).parameters:
            kwargs["connect_timeout"] = EDGE_CONNECT_TIMEOUT
    except (TypeError, ValueError):
        pass

    last_error: BaseException | None = None
    for _attempt in range(EDGE_ATTEMPTS):
        try:
            communicator = edge_tts.Communicate(text, chosen_voice, **kwargs)
            asyncio.run(communicator.save(out))
            if audio_ready(out):
                return
            last_error = RuntimeError("edge-tts produced no audio")
        except Exception as exc:  # network errors, bad voice, ...
            last_error = exc
        remove_partial(out)

    fail(
        f"edge-tts synthesis failed after {EDGE_ATTEMPTS} attempt(s) "
        f"(it needs network access to the Microsoft Edge TTS service): {sanitize_exception(last_error or RuntimeError('unknown error'))}",
        1,
    )


def synthesize_gtts(text: str, lang: str, slow: bool, out: str) -> None:
    try:
        from gtts import gTTS  # type: ignore[import-not-found]
    except Exception as exc:  # pragma: no cover - depends on the environment
        fail(
            f"gTTS Python module is not installed for {sys.executable} "
            f"(pip install gTTS): {sanitize_exception(exc)}",
            2,
        )
    try:
        gTTS(text=text, lang=lang or "en", slow=bool(slow)).save(out)
    except Exception as exc:
        remove_partial(out)
        fail(
            f"gTTS synthesis failed (it needs network access to Google Translate): {sanitize_exception(exc)}",
            1,
        )
    if not audio_ready(out):
        fail("gTTS produced no audio", 1)


def synthesize_espeak(text: str, voice: str, lang: str, rate: object, slow: bool, out: str) -> None:
    executable = shutil.which("espeak-ng") or shutil.which("espeak")
    if not executable:
        fail(
            "espeak-ng/espeak executable is not installed (install espeak-ng, "
            "or use provider 'edge' or 'gtts')",
            3,
        )

    speed = int(round(ESPEAK_DEFAULT_SPEED * clamp(rate, 0.25, 2.5, 1.0) * (0.7 if slow else 1.0)))
    speed = max(80, min(450, speed))
    voice_name = espeak_voice(voice, lang)
    # A leading "-" would be parsed as an option by espeak; a leading space
    # keeps it as text without relying on "--" support across espeak builds.
    spoken_text = f" {text}" if text.startswith("-") else text
    args = [executable, "-w", out, "-v", voice_name, "-s", str(speed), spoken_text]
    try:
        proc = subprocess.run(args, capture_output=True, text=True, timeout=45)
    except FileNotFoundError:
        fail("espeak-ng/espeak executable is not installed", 3)
    except subprocess.TimeoutExpired:
        fail("espeak synthesis timed out", 1)
    except OSError as exc:
        fail(f"espeak could not be started: {sanitize_exception(exc)}", 3)

    if proc.returncode != 0:
        detail_lines = [line.strip() for line in (proc.stderr or proc.stdout or "").splitlines() if line.strip()]
        detail = f": {detail_lines[-1][:200]}" if detail_lines else ""
        fail(f"espeak synthesis failed (exit code {proc.returncode}){detail}", 1)
    if not audio_ready(out):
        fail("espeak produced no audio", 1)


def espeak_voice(voice: str, lang: str) -> str:
    """Pick the espeak ``-v`` value.

    The web UI stores Edge neural voice ids (e.g. ``en-GB-HollieNeural``) and
    sends them to every TTS provider. Those ids are not valid espeak voices,
    so fall back to the language code in that case. A plain espeak voice
    override (``en-gb``, ``fr``, ``en-us+whisper``...) is honoured as-is.
    """
    candidate = (voice or "").strip()
    looks_like_edge_voice = "Neural" in candidate or bool(re.match(r"^[a-z]{2,3}-[A-Z]{2}-", candidate))
    if not candidate or looks_like_edge_voice:
        return (lang or "en").strip() or "en"
    return candidate


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #


def main(argv: list[str]) -> None:
    # Node writes UTF-8; make sure stdin/stdout/stderr use UTF-8 on Windows too.
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
        except Exception:
            pass

    if len(argv) < 3:
        fail("usage: tts_worker.py <edge|gtts|espeak> <output-file>", 2)
    provider = argv[1].strip().lower()
    out = argv[2]
    if provider not in ("edge", "gtts", "espeak"):
        fail(f"unsupported TTS provider: {provider}", 2)
    if not out:
        fail("output file is required", 2)

    try:
        raw = sys.stdin.read()
    except Exception as exc:
        fail(f"could not read the request from stdin: {sanitize_exception(exc)}", 2)
    if not raw.strip():
        fail("empty request on stdin", 2)
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        fail("invalid JSON request on stdin", 2)
    if not isinstance(payload, dict):
        fail("invalid request on stdin (expected a JSON object)", 2)

    text = payload.get("text")
    if not isinstance(text, str) or not text.strip():
        fail("text must be a non-empty string", 2)
    if len(text) > TEXT_MAX:
        fail(f"text must be at most {TEXT_MAX} characters", 2)

    voice = payload.get("voice") if isinstance(payload.get("voice"), str) else ""
    lang_value = payload.get("lang") if isinstance(payload.get("lang"), str) else "en"
    lang = (lang_value or "en").strip()[:16] or "en"
    rate = payload.get("rate", 1.0)
    slow = payload.get("slow") is True

    if provider == "edge":
        synthesize_edge(text, voice or "", rate, out)
    elif provider == "gtts":
        synthesize_gtts(text, lang, slow, out)
    else:
        synthesize_espeak(text, voice or "", lang, rate, slow, out)

    if not audio_ready(out):
        fail("worker finished without producing audio", 1)


if __name__ == "__main__":
    main(sys.argv)
