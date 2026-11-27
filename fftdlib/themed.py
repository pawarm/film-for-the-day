#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Match films against the themed-days calendar (holidays, world days)."""
from __future__ import annotations

import json
import re
from pathlib import Path

from . import paths

# Genre alone is not enough; only used when the calendar entry
# explicitly lists genres *and* a keyword/subject also hits,
# or when genres_only is set (we do not use that by default).


def load_calendar(path: Path | None = None) -> list[dict]:
    p = Path(path) if path else paths.CALENDAR
    if not p.exists():
        return []
    data = json.loads(p.read_text())
    return data.get("days") or data if isinstance(data, dict) else data


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())



def _keyword_hit(hay: str, kw: str) -> bool:
    """Phrase match with word boundaries (avoids 'easter' in 'eastern', 've day' in 'five days')."""
    if not kw:
        return False
    return re.search(r"(?<!\w)" + re.escape(kw) + r"(?!\w)", hay) is not None


def _haystack(title: dict, subjects: list[dict] | None) -> str:
    parts = [
        title.get("title") or "",
        title.get("title_pl") or "",
        title.get("original_title") or "",
        title.get("plot") or "",
        " ".join(title.get("genres") or []),
    ]
    for s in subjects or []:
        parts.append(s.get("label") or "")
        parts.append(s.get("rel") or "")
    return _norm(" | ".join(parts))


def _subject_labels(subjects: list[dict] | None) -> set[str]:
    out = set()
    for s in subjects or []:
        lab = _norm(s.get("label") or "")
        if lab:
            out.add(lab)
        qid = (s.get("qid") or "").lower()
        if qid:
            out.add(qid)
    return out


def matches_day(day: dict, title: dict, subjects: list[dict] | None) -> bool:
    """Conservative match: title, keywords, Wikidata subjects. Not genre alone."""
    titles_exact = [_norm(x) for x in (day.get("titles") or [])]
    film_titles = [
        _norm(title.get("title") or ""),
        _norm(title.get("title_pl") or ""),
        _norm(title.get("original_title") or ""),
    ]
    if titles_exact and any(t and t in titles_exact for t in film_titles):
        return True

    ids = set(day.get("imdb_ids") or [])
    if title.get("id") and title["id"] in ids:
        return True

    subj = _subject_labels(subjects)
    for s in day.get("subjects") or []:
        if _norm(s) and _norm(s) in subj:
            return True

    hay = _haystack(title, subjects)
    keywords = [_norm(k) for k in (day.get("keywords") or []) if k]
    if keywords and any(_keyword_hit(hay, k) for k in keywords):
        return True

    # Optional: genre + keyword already covered by haystack including genres.
    # Do not match on genre list alone.
    return False


def themed_dates_for(title: dict, subjects: list[dict] | None, calendar: list[dict] | None = None) -> list[dict]:
    calendar = calendar if calendar is not None else load_calendar()
    out = []
    for day in calendar:
        if not matches_day(day, title, subjects):
            continue
        item = {
            "date": day.get("date"),
            "year": day.get("year"),
            "kind": day.get("kind") or "thematic",
            "description": day.get("description") or day.get("name") or day.get("name_pl") or day.get("id"),
            "person": None,
            "confidence": day.get("confidence") or "medium",
            "source": "calendar",
        }
        if day.get("holiday_name"):
            item["holiday_name"] = day["holiday_name"]
        out.append(item)
    return out
