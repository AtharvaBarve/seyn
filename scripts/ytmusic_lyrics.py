#!/usr/bin/env python3
"""Fetch YouTube Music lyrics by video ID via ytmusicapi."""

import argparse
import json
import sys
import time


def emit_phase(phase, started_at=None):
    payload = {"phase": phase}
    if started_at is not None:
        payload["elapsedMs"] = round((time.perf_counter() - started_at) * 1000, 3)
    print(f"[seyn-python] {json.dumps(payload)}", file=sys.stderr, flush=True)


def main():
    script_started_at = time.perf_counter()
    emit_phase("script-start", script_started_at)
    parser = argparse.ArgumentParser(description="Fetch YouTube Music lyrics via ytmusicapi.")
    parser.add_argument("video_id", help="YouTube video id")
    args = parser.parse_args()

    try:
        imports_started_at = time.perf_counter()
        from ytmusicapi import YTMusic
        emit_phase("imports-complete", imports_started_at)
        client_started_at = time.perf_counter()
        ytm = YTMusic()
        emit_phase("client-ready", client_started_at)
        network_started_at = time.perf_counter()
        watch_playlist = ytm.get_watch_playlist(args.video_id)
        emit_phase("watch-playlist-complete", network_started_at)
        lyrics_id = watch_playlist.get("lyrics")
        if not lyrics_id:
            emit_phase("response-ready", script_started_at)
            print(json.dumps({"lyrics": ""}))
            return 0

        lyrics_started_at = time.perf_counter()
        lyrics_data = ytm.get_lyrics(lyrics_id, timestamps=True)
        emit_phase("lyrics-network-complete", lyrics_started_at)
        if not isinstance(lyrics_data, dict):
            emit_phase("response-ready", script_started_at)
            print(json.dumps({"lyrics": ""}))
            return 0

        raw_lyrics = lyrics_data.get("lyrics") or ""
        if isinstance(raw_lyrics, list):
            lines = [
                {
                    "text": str(line.text or "").strip(),
                    "start": float(line.start_time or 0) / 1000,
                    "end": float(line.end_time or 0) / 1000,
                }
                for line in raw_lyrics
                if str(line.text or "").strip()
            ]
            emit_phase("response-ready", script_started_at)
            print(json.dumps({"lyrics": "\n".join(line["text"] for line in lines), "lines": lines}))
        else:
            emit_phase("response-ready", script_started_at)
            print(json.dumps({"lyrics": str(raw_lyrics).strip(), "lines": []}))
        return 0
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
