# -*- coding: utf-8 -*-
import os
import re
from urllib.parse import quote_plus

import requests
from flask import Flask, jsonify, render_template, request

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
)

YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY", "").strip()
ITUNES_COUNTRY = os.getenv("ITUNES_COUNTRY", "PT").strip().upper() or "PT"

ITUNES_SEARCH_URL = "https://itunes.apple.com/search"
ITUNES_LOOKUP_URL = "https://itunes.apple.com/lookup"
YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"

BLOCK_WORDS = (
    "karaoke",
    "cover",
    "covers",
    "instrumental",
    "reaction",
    "reactions",
    "remix",
    "sped up",
    "slowed",
    "nightcore",
    "tradução",
    "traducao",
    "legendado",
    "lyrics",
    "letra",
    "live",
    "ao vivo",
)


def clean_text(value):
    value = str(value or "")
    value = re.sub(r"\s+", " ", value)
    return value.strip()


def artwork_600(url):
    url = clean_text(url)
    if not url:
        return ""
    return (
        url.replace("100x100bb", "600x600bb")
        .replace("60x60bb", "600x600bb")
        .replace("30x30bb", "600x600bb")
    )


def ms_to_time(ms):
    try:
        seconds = int(ms or 0) // 1000
    except Exception:
        seconds = 0
    minutes = seconds // 60
    seconds = seconds % 60
    return f"{minutes}:{seconds:02d}"


def api_get(url, params, timeout=12):
    try:
        r = requests.get(url, params=params, timeout=timeout)
        r.raise_for_status()
        return r.json(), None
    except requests.exceptions.Timeout:
        return None, "Tempo esgotado ao contactar a API."
    except requests.exceptions.HTTPError as exc:
        text = getattr(exc.response, "text", "")[:300]
        return None, f"Erro HTTP da API: {exc.response.status_code}. {text}"
    except Exception as exc:
        return None, f"Erro ao contactar a API: {type(exc).__name__}: {exc}"


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/health")
def health():
    return jsonify(
        {
            "ok": True,
            "app": "iTunes Albums + YouTube Player Super Deus",
            "youtube_api_key_ready": bool(YOUTUBE_API_KEY),
            "itunes_country": ITUNES_COUNTRY,
        }
    )


@app.route("/api/search-artists")
def search_artists():
    q = clean_text(request.args.get("q", ""))
    if not q:
        return jsonify({"ok": False, "error": "Escreve o nome de um artista.", "artists": []}), 400

    data, error = api_get(
        ITUNES_SEARCH_URL,
        {
            "term": q,
            "media": "music",
            "entity": "musicArtist",
            "attribute": "artistTerm",
            "country": ITUNES_COUNTRY,
            "limit": 12,
        },
    )
    if error:
        return jsonify({"ok": False, "error": error, "artists": []}), 502

    artists = []
    seen = set()
    for item in data.get("results", []):
        artist_id = item.get("artistId")
        name = clean_text(item.get("artistName"))
        if not artist_id or not name or artist_id in seen:
            continue
        seen.add(artist_id)
        artists.append(
            {
                "artistId": artist_id,
                "artistName": name,
                "artistLinkUrl": item.get("artistLinkUrl", ""),
                "primaryGenreName": item.get("primaryGenreName", "Music"),
            }
        )

    return jsonify({"ok": True, "query": q, "artists": artists})


@app.route("/api/artist/<int:artist_id>/albums")
def artist_albums(artist_id):
    data, error = api_get(
        ITUNES_LOOKUP_URL,
        {
            "id": artist_id,
            "entity": "album",
            "country": ITUNES_COUNTRY,
            "limit": 250,
        },
    )
    if error:
        return jsonify({"ok": False, "error": error, "albums": []}), 502

    artist = None
    albums = []
    seen = set()

    for item in data.get("results", []):
        wrapper = item.get("wrapperType")

        if wrapper == "artist":
            artist = {
                "artistId": item.get("artistId"),
                "artistName": item.get("artistName", ""),
                "primaryGenreName": item.get("primaryGenreName", "Music"),
                "artistLinkUrl": item.get("artistLinkUrl", ""),
            }
            continue

        if wrapper != "collection":
            continue

        collection_id = item.get("collectionId")
        name = clean_text(item.get("collectionName"))
        if not collection_id or not name:
            continue

        # Deduplica relançamentos com o mesmo nome quando a API devolve repetidos.
        key = (name.lower(), item.get("artistId"))
        if key in seen:
            continue
        seen.add(key)

        albums.append(
            {
                "collectionId": collection_id,
                "collectionName": name,
                "artistName": item.get("artistName", ""),
                "artworkUrl100": artwork_600(item.get("artworkUrl100")),
                "releaseDate": (item.get("releaseDate") or "")[:10],
                "trackCount": item.get("trackCount", 0),
                "primaryGenreName": item.get("primaryGenreName", "Music"),
                "collectionViewUrl": item.get("collectionViewUrl", ""),
                "copyright": item.get("copyright", ""),
            }
        )

    albums.sort(key=lambda a: a.get("releaseDate") or "", reverse=True)

    return jsonify({"ok": True, "artist": artist, "albums": albums})


@app.route("/api/album/<int:collection_id>/tracks")
def album_tracks(collection_id):
    data, error = api_get(
        ITUNES_LOOKUP_URL,
        {
            "id": collection_id,
            "entity": "song",
            "country": ITUNES_COUNTRY,
            "limit": 250,
        },
    )
    if error:
        return jsonify({"ok": False, "error": error, "album": None, "tracks": []}), 502

    album = None
    tracks = []

    for item in data.get("results", []):
        wrapper = item.get("wrapperType")

        if wrapper == "collection":
            album = {
                "collectionId": item.get("collectionId"),
                "collectionName": item.get("collectionName", ""),
                "artistName": item.get("artistName", ""),
                "artworkUrl100": artwork_600(item.get("artworkUrl100")),
                "releaseDate": (item.get("releaseDate") or "")[:10],
                "trackCount": item.get("trackCount", 0),
                "primaryGenreName": item.get("primaryGenreName", "Music"),
                "collectionViewUrl": item.get("collectionViewUrl", ""),
            }
            continue

        if wrapper != "track":
            continue

        if item.get("kind") and item.get("kind") != "song":
            continue

        track_name = clean_text(item.get("trackName"))
        if not track_name:
            continue

        tracks.append(
            {
                "trackId": item.get("trackId"),
                "trackName": track_name,
                "artistName": item.get("artistName", ""),
                "collectionName": item.get("collectionName", ""),
                "trackNumber": item.get("trackNumber", 0),
                "discNumber": item.get("discNumber", 1),
                "trackTimeMillis": item.get("trackTimeMillis", 0),
                "duration": ms_to_time(item.get("trackTimeMillis")),
                "artworkUrl100": artwork_600(item.get("artworkUrl100") or (album or {}).get("artworkUrl100")),
                "previewUrl": item.get("previewUrl", ""),
                "trackViewUrl": item.get("trackViewUrl", ""),
            }
        )

    tracks.sort(key=lambda t: (t.get("discNumber") or 1, t.get("trackNumber") or 0))

    return jsonify({"ok": True, "album": album, "tracks": tracks})


def score_youtube_item(item, wanted_artist, wanted_track):
    snippet = item.get("snippet", {}) or {}
    title = clean_text(snippet.get("title", "")).lower()
    channel = clean_text(snippet.get("channelTitle", "")).lower()
    haystack = f"{title} {channel}"

    score = 0

    artist_tokens = [t for t in re.split(r"\W+", wanted_artist.lower()) if len(t) >= 3]
    track_tokens = [t for t in re.split(r"\W+", wanted_track.lower()) if len(t) >= 3]

    for token in artist_tokens:
        if token in haystack:
            score += 3

    for token in track_tokens:
        if token in haystack:
            score += 4

    if "official" in haystack:
        score += 8
    if "audio" in haystack:
        score += 5
    if "music video" in haystack or "video oficial" in haystack:
        score += 4
    if "vevo" in channel:
        score += 6
    if "topic" in channel:
        score += 5

    for bad in BLOCK_WORDS:
        if bad in haystack:
            score -= 7

    return score


@app.route("/api/youtube/search")
def youtube_search():
    if not YOUTUBE_API_KEY:
        return jsonify(
            {
                "ok": False,
                "error": "Falta configurar a variável de ambiente YOUTUBE_API_KEY.",
                "videos": [],
            }
        ), 500

    artist = clean_text(request.args.get("artist", ""))
    track = clean_text(request.args.get("track", ""))
    album = clean_text(request.args.get("album", ""))

    if not artist or not track:
        return jsonify({"ok": False, "error": "Falta artista ou música.", "videos": []}), 400

    # Primeiro tenta uma pesquisa mais limpa e musical.
    queries = [
        f'{artist} "{track}" official audio',
        f'{artist} "{track}" official music video',
        f'{artist} {track} {album}'.strip(),
    ]

    collected = []
    seen_ids = set()
    last_error = None

    for q in queries:
        data, error = api_get(
            YOUTUBE_SEARCH_URL,
            {
                "key": YOUTUBE_API_KEY,
                "part": "snippet",
                "q": q,
                "type": "video",
                "videoEmbeddable": "true",
                "videoCategoryId": "10",
                "maxResults": 8,
                "safeSearch": "none",
                "order": "relevance",
            },
            timeout=10,
        )

        if error:
            last_error = error
            continue

        for item in data.get("items", []):
            video_id = ((item.get("id") or {}).get("videoId") or "").strip()
            if not video_id or video_id in seen_ids:
                continue
            seen_ids.add(video_id)

            snippet = item.get("snippet", {}) or {}
            collected.append(
                {
                    "videoId": video_id,
                    "title": snippet.get("title", ""),
                    "channelTitle": snippet.get("channelTitle", ""),
                    "thumbnail": ((snippet.get("thumbnails") or {}).get("high") or {}).get("url")
                    or ((snippet.get("thumbnails") or {}).get("medium") or {}).get("url")
                    or "",
                    "score": score_youtube_item(item, artist, track),
                    "query": q,
                }
            )

        if len(collected) >= 5:
            break

    collected.sort(key=lambda v: v.get("score", 0), reverse=True)

    if not collected:
        return jsonify(
            {
                "ok": False,
                "error": last_error or "Não encontrei vídeo embutível no YouTube para esta música.",
                "videos": [],
            }
        ), 404

    return jsonify({"ok": True, "artist": artist, "track": track, "album": album, "videos": collected[:6]})


@app.errorhandler(404)
def not_found(_):
    return render_template("index.html"), 404


if __name__ == "__main__":
    app.run(debug=True)
