#!/usr/bin/env python3
"""Search YouTube Music via ytmusicapi and print JSON results."""

import argparse
import json
import sys
import time


def emit_phase(phase, started_at=None):
    payload = {"phase": phase}
    if started_at is not None:
        payload["elapsedMs"] = round((time.perf_counter() - started_at) * 1000, 3)
    print(f"[seyn-python] {json.dumps(payload)}", file=sys.stderr, flush=True)


def get_artist_name(item):
    artists = item.get("artists") or []
    names = [artist.get("name") for artist in artists if artist.get("name")]
    if names:
        return ", ".join(names)
    return item.get("artist") or "Unknown artist"


def thumbnail_urls(item):
    thumbnails = item.get("thumbnails") or item.get("thumbnail") or []
    if isinstance(thumbnails, str):
        return [thumbnails]
    return [thumb.get("url") for thumb in thumbnails if thumb.get("url")]


def main():
    script_started_at = time.perf_counter()
    emit_phase("script-start", script_started_at)
    parser = argparse.ArgumentParser(description="Search YouTube Music via ytmusicapi web requests.")
    parser.add_argument("query", nargs="*", help="Song title and artist to search for")
    parser.add_argument("--radio", metavar="VIDEO_ID", help="Get radio tracks for a song")
    args = parser.parse_args()

    query = " ".join(args.query)

    try:
        imports_started_at = time.perf_counter()
        from ytmusicapi import YTMusic
        emit_phase("imports-complete", imports_started_at)
        client_started_at = time.perf_counter()
        ytm = YTMusic()
        emit_phase("client-ready", client_started_at)
        network_started_at = time.perf_counter()
        if args.radio:
            playlist = ytm.get_watch_playlist(videoId=args.radio, radio=True, limit=25)
            results = playlist.get("tracks") or []
        else:
            results = ytm.search(query, filter="songs", limit=25)
        emit_phase("network-complete", network_started_at)
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        return 1

    mapping_started_at = time.perf_counter()
    items = []
    for item in results[:25]:
        video_id = item.get("videoId")
        if not video_id:
            continue
        title = item.get("title") or "Unknown title"
        artist = get_artist_name(item)

        thumbnails = thumbnail_urls(item)
        smallest = thumbnails[0] if thumbnails else item.get("thumbnail") or ""
        medium = thumbnails[len(thumbnails) // 2] if thumbnails else smallest
        best = thumbnails[-1] if thumbnails else smallest
        items.append({
            "id": video_id,
            "videoId": video_id,
            "title": title,
            "artist": artist,
            "duration": item.get("duration") or item.get("length") or "0:00",
            "thumbnail": smallest,
            "thumbnailMedium": medium,
            "thumbnailLarge": best,
            "thumbnailVariants": thumbnails,
            "url": f"https://music.youtube.com/watch?v={video_id}" if video_id else "",
            "streamUrl": None,
            "lyrics": "",
        })

    emit_phase("response-ready", mapping_started_at)
    print(json.dumps(items))
    return 0


if __name__ == "__main__":
    sys.exit(main())
