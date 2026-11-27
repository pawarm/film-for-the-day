#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "cache"
CACHE_FILMS = CACHE / "films.json"
CACHE_PEOPLE = CACHE / "people.json"
CACHE_RESOLVE = CACHE / "resolve.json"
OVERRIDES_STORY = DATA / "overrides" / "story_dates.json"
OVERRIDES_RELEASES = DATA / "overrides" / "releases.json"
CALENDAR = DATA / "calendar" / "themed_days.json"
LISTS = ROOT / "lists"
DEFAULT_LIST = "watchlist"


def list_dir(name: str) -> Path:
    return LISTS / name


def list_titles_path(name: str) -> Path:
    return list_dir(name) / "titles.json"


def list_dates_path(name: str) -> Path:
    return list_dir(name) / "dates.json"


def list_source_path(name: str) -> Path:
    return list_dir(name) / "source.json"


def dates_path_for(name: str | None, explicit: str | Path | None = None) -> Path:
    """Return the dates.json to read for a list.

    Canonical location is lists/<name>/dates.json. pick with and without
    --list watchlist must agree.
    """
    if explicit:
        return Path(explicit)
    return list_dates_path(name or DEFAULT_LIST)
