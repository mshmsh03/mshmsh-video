# Aligns each scene's script to its voice, word by word, with OpenAI's Whisper
# (MIT) through faster-whisper (MIT). make-voice.mjs calls it for every scene
# whose voice gives no word times (Kokoro, Pocket, Supertonic, Gemini, the
# Sorani voices, a recording in a language Parakeet doesn't know), so each
# caption word lights up when it is said instead of at a guess from the pauses.
# It aligns the words already written, so nothing is misheard, and it needs no
# recognizer for the language: Whisper has no Kurdish, so Sorani is aligned as
# Persian, which shares its letters and most of its sounds.
#
# Measured 2026-12-19 against true word starts (Edge's word boundaries in
# English, Arabic, Persian and Turkish, and a Sorani voice's own letter
# lengths), with the "small" model: half the words within 25 to 40 ms, 95% within
# 90 to 124 ms. The pause timing it replaces, at its very best: 64 to 160 ms and
# 178 to 344 ms.
#
# Needs: python -m pip install faster-whisper
# The model downloads once from Hugging Face into the skill's model folder
# (~/.cache/mshmsh-video/models/whisper; MSHMSH_VIDEO_MODELS moves it): Whisper
# "small", about 480 MB, or "base", about 145 MB and nearly as good except in
# Sorani ("alignModel": "base" in story.json).
#
# Reads JSON from stdin:
#   {"model": "small", "jobs": [{"id": "hook", "audio": "public/voice/hook.wav",
#    "text": "the words as spoken", "lang": "ckb"}]}
# and prints {"hook": {"words": [[start, end], ...], "as": "fa"}}: one pair per
# word of "text" (split at spaces), in seconds from the start of the file, or
# {"hook": {"skipped": "why"}}. Exit 3 when faster-whisper isn't installed.

import json
import os
import sys

RATE = 16000
WINDOW = 30.0  # Whisper hears 30 s at a time
# Letters only Kurdish writes: a text with them is Kurdish whatever the story says.
KURDISH_ONLY = set("ڕڵێۆەڤ")
PERSIAN_LETTERS = set("پچژگکی")
# Whisper has no Kurdish. Sorani and Southern Kurdish (Arabic script) are aligned
# as Persian: measured within 40 ms (median) of the true word starts.
STAND_IN = {"ckb": "fa", "sdh": "fa"}


def resolve_lang(lang, text, known):
    """The Whisper language to align with, or None when Whisper can't stand in."""
    lang = (lang or "").lower()
    if lang in known:
        return lang
    if lang in STAND_IN:
        return STAND_IN[lang]
    arabic_script = any("\u0600" <= ch <= "\u06ff" for ch in text)
    if arabic_script and any(ch in KURDISH_ONLY for ch in text):
        return "fa"
    if lang:
        return None
    if arabic_script:
        return "fa" if any(ch in PERSIAN_LETTERS for ch in text) else "ar"
    return "en"


def find_pauses(samples, sr=RATE):
    """Gaps of at least 90 ms inside the speech, as make-voice.mjs finds them: 10 ms
    windows quieter than 5% of the loudest."""
    import numpy as np

    win = int(0.01 * sr)
    n = len(samples) // win
    if n == 0:
        return []
    levels = np.sqrt((samples[: n * win].reshape(n, win) ** 2).mean(axis=1))
    threshold = levels.max() * 0.05
    pauses, run = [], -1
    for k, level in enumerate(levels):
        if level < threshold:
            if run < 0:
                run = k
        else:
            if run > 0 and k - run >= 9:
                pauses.append([run * 0.01, k * 0.01])
            run = -1
    return pauses


def fix_edges(times, pauses):
    """A pause belongs to no word. Whisper, like Edge, starts a word that follows a pause
    inside the silence: such a word starts where the sound comes back. And it ends the
    word before the pause in there too: that one ends where the sound stops."""
    out = []
    for start, end in times:
        pause = next((p for p in pauses if p[0] - 0.02 <= start < p[1]), None)
        if pause:
            start = pause[1]
        silence = next((p for p in pauses if start < p[0] < end <= p[1] + 0.02), None)
        if silence:
            end = silence[0]
        out.append([round(start, 3), round(max(start, end), 3)])
    return out


def decode(path):
    """Mono 16 kHz samples. faster-whisper's own decoder passes an option PyAV 19 refuses."""
    import av
    import numpy as np

    resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
    chunks = []
    with av.open(path) as container:
        for frame in container.decode(audio=0):
            chunks.extend(f.to_ndarray().reshape(-1) for f in resampler.resample(frame))
        chunks.extend(f.to_ndarray().reshape(-1) for f in resampler.resample(None))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def align(model, samples, words, lang):
    """[start, end] for each word: Whisper's cross-attention, read by dynamic time
    warping, for the given words only (each word's tokens kept together)."""
    import numpy as np
    from faster_whisper.audio import pad_or_trim
    from faster_whisper.tokenizer import Tokenizer

    tokenizer = Tokenizer(model.hf_tokenizer, model.model.is_multilingual, task="transcribe", language=lang)
    pieces = [tokenizer.encode(" " + word) for word in words]
    tokens = [t for piece in pieces for t in piece]
    features = model.feature_extractor(samples)
    frames = min(features.shape[-1], int(WINDOW * RATE / model.feature_extractor.hop_length))
    encoded = model.encode(pad_or_trim(features[:, :frames]))
    result = model.model.align(encoded, tokenizer.sot_sequence, [tokens], frames, median_filter_width=7)[0]
    text_at = np.array([a[0] for a in result.alignments])
    time_at = np.array([a[1] for a in result.alignments])
    jumps = np.pad(np.diff(text_at), (1, 0), constant_values=1).astype(bool)
    jump_times = list(time_at[jumps] / model.tokens_per_second)
    while len(jump_times) < len(tokens) + 1:  # the end of the last word
        jump_times.append(len(samples) / RATE)
    bounds = np.cumsum([0] + [len(p) for p in pieces])
    return [[float(jump_times[a]), float(jump_times[b])] for a, b in zip(bounds[:-1], bounds[1:])]


def run(job, load_model, known):
    """Aligns every job; a scene that can't be aligned gets {"skipped": why}."""
    out = {}
    model = None
    for item in job.get("jobs", []):
        words = item["text"].split()
        lang = resolve_lang(item.get("lang"), item["text"], known)
        if lang is None:
            out[item["id"]] = {"skipped": "Whisper doesn't know %s and has no stand-in for it" % item.get("lang")}
            continue
        if not words:
            out[item["id"]] = {"skipped": "no words"}
            continue
        try:
            samples = decode(item["audio"])
            if len(samples) > WINDOW * RATE:
                out[item["id"]] = {"skipped": "longer than 30 s; split the scene to align it"}
                continue
            if model is None:
                model = load_model(job.get("model") or "small")
            times = align(model, samples, words, lang)
            out[item["id"]] = {"words": fix_edges(times, find_pauses(samples)), "as": lang}
        except Exception as error:  # one scene that fails keeps its pause timing; the rest still align
            out[item["id"]] = {"skipped": ("%s: %s" % (type(error).__name__, error))[:200]}
    return out


def models_dir():
    """The skill's shared model folder (voice-engines.mjs): one copy for every project."""
    base = os.environ.get("MSHMSH_VIDEO_MODELS") or os.path.join(os.path.expanduser("~"), ".cache", "mshmsh-video", "models")
    return os.path.join(base, "whisper")


def main():
    job = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    try:
        from faster_whisper import WhisperModel
        from faster_whisper.tokenizer import _LANGUAGE_CODES
    except ImportError:
        sys.stderr.write("faster-whisper is not installed for this Python. Run: python -m pip install faster-whisper\n")
        sys.exit(3)
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

    def load_model(name):
        sys.stderr.write("Aligning words with Whisper %s (downloads once, into %s)\n" % (name, models_dir()))
        return WhisperModel(name, device="cpu", compute_type="int8", download_root=models_dir())

    sys.stdout.write(json.dumps(run(job, load_model, set(_LANGUAGE_CODES))))


if __name__ == "__main__":
    main()
