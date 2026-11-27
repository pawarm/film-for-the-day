#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Import adapters: IMDb CSV, Letterboxd CSV, plain tt-id / IMDb URL text."""
from __future__ import annotations

import csv
import io
import re
from pathlib import Path

TT_RE = re.compile(r"(tt\d{7,})")
YEAR_RE = re.compile(r"(19\d{2}|20\d{2})")


def sniff(path: Path, text: str | None = None) -> str:
    """Return 'imdb_csv' | 'letterboxd_csv' | 'text_ids'."""
    raw = text if text is not None else Path(path).read_text(encoding="utf-8-sig", errors="replace")
    head = raw.lstrip("\ufeff").splitlines()[:5]
    first = head[0] if head else ""
    low = first.lower()
    if "const" in low and ("title" in low or "url" in low or "title type" in low):
        return "imdb_csv"
    if "letterboxd uri" in low or (low.startswith("date,name,year") or low.startswith("name,year")):
        return "letterboxd_csv"
    # Letterboxd watchlist sometimes is Name,Year,Letterboxd URI
    if "name" in low and "year" in low:
        return "letterboxd_csv"
    body = "\n".join(head)
    if TT_RE.search(body) and ("," not in first or first.strip().startswith("tt") or "imdb.com/title" in low):
        return "text_ids"
    # whole file of tt ids
    if all((not ln.strip() or ln.strip().startswith("#") or TT_RE.search(ln)) for ln in raw.splitlines()[:30]):
        return "text_ids"
    if "const" in low:
        return "imdb_csv"
    return "text_ids"


def parse_file(path: str | Path) -> tuple[str, list[dict]]:
    path = Path(path)
    raw = path.read_text(encoding="utf-8-sig", errors="replace")
    kind = sniff(path, raw)
    if kind == "imdb_csv":
        return kind, parse_imdb_csv(raw)
    if kind == "letterboxd_csv":
        return kind, parse_letterboxd_csv(raw)
    return kind, parse_text_ids(raw)


def _norm_row(row: dict) -> dict:
    return {(k or "").strip().lstrip("\ufeff"): (v or "").strip() for k, v in row.items()}


def _year(s: str) -> int | None:
    if not s:
        return None
    m = YEAR_RE.search(s)
    return int(m.group(1)) if m else None


def _type_from_imdb(s: str):
    s = (s or "").strip().lower()
    mapping = {
        "movie": "movie",
        "tv series": "tvSeries",
        "tv mini series": "tvMiniSeries",
        "tv miniseries": "tvMiniSeries",
        "tv special": "tvSpecial",
        "tv movie": "movie",
        "video": "movie",
        "short": "movie",
    }
    return mapping.get(s, s.replace(" ", "") or "movie")


def _parse_release(s: str):
    if not s:
        return None
    months = {m: i for i, m in enumerate(
        "January February March April May June July August September October November December".split(), 1
    )}
    months.update({m[:3]: i for m, i in list(months.items())})
    m = re.match(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$", s)
    if m:
        mon = months.get(m.group(2)) or months.get(m.group(2)[:3])
        if mon:
            return {"year": int(m.group(3)), "month": mon, "day": int(m.group(1))}
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})$", s)
    if m:
        return {"year": int(m.group(1)), "month": int(m.group(2)), "day": int(m.group(3))}
    y = _year(s)
    return {"year": y, "month": None, "day": None} if y else None


def parse_imdb_csv(text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(text))
    titles = []
    for i, row in enumerate(reader, 1):
        norm = _norm_row(row)
        tid = norm.get("Const") or norm.get("const") or ""
        if not TT_RE.fullmatch(tid):
            m = TT_RE.search(norm.get("URL") or norm.get("Url") or "")
            tid = m.group(1) if m else ""
        if not TT_RE.fullmatch(tid):
            continue
        directors = []
        for name in re.split(r",\s*", norm.get("Directors") or norm.get("Director") or ""):
            if name:
                directors.append({"nconst": None, "name": name})
        genres = [g for g in re.split(r",\s*", norm.get("Genres") or "") if g]
        rel = _parse_release(norm.get("Release Date") or "")
        year = _year(norm.get("Year") or "")
        if year is None and rel:
            year = rel.get("year")
        rating = None
        raw_r = norm.get("IMDb Rating") or ""
        if raw_r:
            try:
                rating = float(raw_r.replace(",", "."))
            except ValueError:
                pass
        titles.append({
            "position": i,
            "id": tid,
            "title": norm.get("Title") or tid,
            "original_title": norm.get("Original Title") or norm.get("Title") or tid,
            "type": _type_from_imdb(norm.get("Title Type") or ""),
            "type_text": norm.get("Title Type") or None,
            "year": year,
            "end_year": None,
            "imdb_rating": rating,
            "votes": None,
            "imdb_release": rel,
            "genres": genres,
            "plot": None,
            "directors": directors,
            "cast": [],
            "writers": [],
            "composers": [],
            "runtime_seconds": None,
            "source": "imdb_csv",
        })
    return titles


def parse_letterboxd_csv(text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(text))
    titles = []
    for i, row in enumerate(reader, 1):
        norm = _norm_row(row)
        # Official export uses Name + Year; some dumps use Title
        name = norm.get("Name") or norm.get("Title") or norm.get("name") or ""
        year = _year(norm.get("Year") or norm.get("year") or "")
        if not name:
            continue
        tid = None
        m = TT_RE.search(norm.get("IMDb ID") or norm.get("imdbID") or norm.get("URL") or "")
        if m:
            tid = m.group(1)
        titles.append({
            "position": i,
            "id": tid,  # may be None until resolved
            "title": name,
            "original_title": name,
            "type": "movie",
            "type_text": None,
            "year": year,
            "end_year": None,
            "imdb_rating": None,
            "votes": None,
            "imdb_release": None,
            "genres": [],
            "plot": None,
            "directors": [],
            "cast": [],
            "writers": [],
            "composers": [],
            "runtime_seconds": None,
            "letterboxd_uri": norm.get("Letterboxd URI") or None,
            "source": "letterboxd_csv",
        })
    return titles


def parse_text_ids(text: str) -> list[dict]:
    titles = []
    pos = 0
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        m = TT_RE.search(s)
        if not m:
            continue
        pos += 1
        tid = m.group(1)
        titles.append({
            "position": pos,
            "id": tid,
            "title": tid,
            "original_title": tid,
            "type": "movie",
            "type_text": None,
            "year": None,
            "end_year": None,
            "imdb_rating": None,
            "votes": None,
            "imdb_release": None,
            "genres": [],
            "plot": None,
            "directors": [],
            "cast": [],
            "writers": [],
            "composers": [],
            "runtime_seconds": None,
            "source": "text_ids",
        })
    return titles
