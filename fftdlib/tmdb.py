#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Optional TMDB fallback. Used only when TMDB_API_KEY is set."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://api.themoviedb.org/3"
UA = "FilmowiecWatchlistDates/1.0"
SLEEP = 0.25

TYPE_MAP = {
    1: "premiere",   # Premiere
    2: "premiere",   # Theatrical (limited)
    3: "theatrical", # Theatrical
    4: "digital",    # Digital
    5: "physical",
    6: "tv",
}


def api_key() -> str | None:
    key = os.environ.get("TMDB_API_KEY") or os.environ.get("TMDB_KEY")
    return key.strip() if key else None


def _get(path: str, params: dict | None = None) -> dict | None:
    key = api_key()
    if not key:
        return None
    params = dict(params or {})
    params["api_key"] = key
    url = BASE + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
        time.sleep(SLEEP)
        return json.loads(body.decode())
    except urllib.error.HTTPError as e:
        e.read()
        time.sleep(SLEEP)
        return None
    except Exception:
        return None


def search_movie(title: str, year: int | None) -> dict | None:
    params = {"query": title, "include_adult": "false"}
    if year:
        params["year"] = str(int(year))
    data = _get("/search/movie", params)
    if not data:
        return None
    results = data.get("results") or []
    if year:
        exact = [r for r in results if (r.get("release_date") or "")[:4] == str(int(year))]
        if exact:
            results = exact
    return results[0] if results else None


def search_tv(title: str, year: int | None) -> dict | None:
    params = {"query": title}
    if year:
        params["first_air_date_year"] = str(int(year))
    data = _get("/search/tv", params)
    if not data:
        return None
    results = data.get("results") or []
    return results[0] if results else None


def external_ids(kind: str, tmdb_id: int) -> str | None:
    data = _get(f"/{kind}/{tmdb_id}/external_ids")
    if not data:
        return None
    tt = data.get("imdb_id")
    return tt if tt and str(tt).startswith("tt") else None


def resolve_title_year(title: str, year: int | None) -> str | None:
    if not api_key():
        return None
    hit = search_movie(title, year)
    if hit:
        tt = external_ids("movie", hit["id"])
        if tt:
            return tt
    hit = search_tv(title, year)
    if hit:
        tt = external_ids("tv", hit["id"])
        if tt:
            return tt
    return None


def find_by_imdb(tt: str) -> tuple[str, int] | None:
    """Return ('movie'|'tv', tmdb_id) or None."""
    data = _get(f"/find/{tt}", {"external_source": "imdb_id"})
    if not data:
        return None
    if data.get("movie_results"):
        return "movie", data["movie_results"][0]["id"]
    if data.get("tv_results"):
        return "tv", data["tv_results"][0]["id"]
    return None


def release_dates(tt: str) -> list[dict]:
    """Normalized releases from TMDB, or []."""
    found = find_by_imdb(tt)
    if not found:
        return []
    kind, mid = found
    path = f"/movie/{mid}/release_dates" if kind == "movie" else f"/tv/{mid}/release_dates"
    # TV uses /tv/{id}/content_ratings or first_air; movie release_dates is the useful one
    if kind != "movie":
        return []
    data = _get(path)
    if not data:
        return []
    out = []
    for country in data.get("results") or []:
        cc = country.get("iso_3166_1")
        for rel in country.get("release_dates") or []:
            raw = (rel.get("release_date") or "")[:10]
            if len(raw) < 10:
                continue
            y, m, d = raw.split("-")
            typ = TYPE_MAP.get(rel.get("type"), "theatrical")
            note = (rel.get("note") or "").lower()
            if "festival" in note:
                typ = "festival"
            out.append({
                "date": {"year": int(y), "month": int(m), "day": int(d), "iso": raw},
                "precision": 11,
                "place": cc,
                "country": _country_name(cc),
                "country_code": cc,
                "kind_hint": typ,
                "source": "tmdb",
            })
    return out


def credits(tt: str) -> dict:
    found = find_by_imdb(tt)
    if not found:
        return {"directors": [], "writers": [], "composers": [], "cast": []}
    kind, mid = found
    data = _get(f"/{kind}/{mid}/credits")
    if not data:
        return {"directors": [], "writers": [], "composers": [], "cast": []}
    directors, writers, composers = [], [], []
    for c in data.get("crew") or []:
        job = (c.get("job") or "").lower()
        person = {"name": c.get("name"), "tmdb_id": c.get("id"), "nconst": None, "qid": None}
        if job == "director":
            directors.append(person)
        elif job in {"screenplay", "writer", "story", "teleplay"}:
            writers.append(person)
        elif job in {"original music composer", "music", "composer"}:
            composers.append(person)
    cast = []
    for i, c in enumerate(data.get("cast") or []):
        if i >= 8:
            break
        cast.append({
            "name": c.get("name"),
            "tmdb_id": c.get("id"),
            "nconst": None,
            "qid": None,
            "order": c.get("order", i),
        })
    return {"directors": directors, "writers": writers, "composers": composers, "cast": cast}


_CC = {"US": "United States", "PL": "Poland", "GB": "United Kingdom", "FR": "France",
       "DE": "Germany", "IT": "Italy", "ES": "Spain", "JP": "Japan", "KR": "South Korea",
       "CA": "Canada", "AU": "Australia"}


def _country_name(cc: str) -> str:
    return _CC.get(cc or "", cc or "")
