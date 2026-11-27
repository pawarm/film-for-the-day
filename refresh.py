#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Refresh the default watchlist from a live IMDb URL, then rebuild dates."""
from __future__ import annotations

import json
from datetime import datetime, timezone, timedelta
from pathlib import Path

from imdb_fetch import (
    FetchError,
    fetch_watchlist,
    format_attempts,
    parse_imdb_url,
)
from fftdlib import paths
from fftdlib.build import build_list, load_list_source, load_list_titles, save_list_titles

WARSAW = timezone(timedelta(hours=1))


def _now_label():
    try:
        from zoneinfo import ZoneInfo
        now = datetime.now(ZoneInfo("Europe/Warsaw"))
    except Exception:
        now = datetime.now(WARSAW)
    return now.strftime("%Y-%m-%d %H:%M %Z")


def _hints_from_meta(meta: dict, url: str) -> dict:
    hints = {}
    if meta.get("list_id"):
        hints["list_id"] = meta["list_id"]
    src = meta.get("source_watchlist") or ""
    parsed = parse_imdb_url(src) if src else {}
    if parsed.get("user") and str(parsed["user"]).startswith("ur"):
        hints["ur_const"] = parsed["user"]
    if meta.get("ur_const"):
        hints["ur_const"] = meta["ur_const"]
    return hints


def _existing_meta() -> dict:
    path = paths.dates_path_for(paths.DEFAULT_LIST)
    if path.exists():
        try:
            return json.loads(path.read_text()).get("meta") or {}
        except json.JSONDecodeError:
            return {}
    return {}


def _existing_titles() -> list[dict]:
    try:
        return load_list_titles(paths.DEFAULT_LIST)
    except FileNotFoundError:
        return []


def _label(rec: dict) -> str:
    title = rec.get("title") or rec.get("title_pl") or rec.get("id")
    year = rec.get("year")
    if year:
        return f"{title} ({year})"
    return title


def watchlist_source_url() -> str | None:
    """Return the IMDb URL stored in lists/watchlist/source.json, if any."""
    url = (load_list_source(paths.DEFAULT_LIST).get("url") or "").strip()
    return url or None


def refresh(url: str | None = None, data_path: Path | None = None) -> dict:
    """Fetch the live IMDb list, write lists/watchlist/titles.json, rebuild dates.

    With no URL, uses lists/watchlist/source.json. data_path is accepted for
    compatibility and ignored: dates always go through build_list into
    lists/watchlist/dates.json. Nothing is written if the fetch fails.
    """
    del data_path
    url = (url or "").strip() or watchlist_source_url() or ""
    if not url:
        raise FetchError(
            "Pass an IMDb watchlist or list URL, or save one in lists/watchlist/source.json.",
            [],
        )
    existing = _existing_titles()
    by_id = {t["id"]: t for t in existing if t.get("id")}
    meta = _existing_meta()

    print(f"Fetching list: {url}")
    try:
        live, fetch_meta, attempts = fetch_watchlist(url, hints=_hints_from_meta(meta, url))
    except FetchError as e:
        print(format_attempts(e.attempts))
        print()
        print(str(e))
        print(
            "IMDb often blocks requests that do not come from a browser (AWS WAF 202 or CloudFront 403). "
            "This command does not open a browser."
        )
        raise

    print(format_attempts(attempts))
    print(
        f"Fetched {len(live)} titles "
        f"(method: {fetch_meta.get('method')}, transport: {fetch_meta.get('transport')})."
    )

    live_ids = [t["id"] for t in live if t.get("id")]
    live_set = set(live_ids)
    added_ids = [i for i in live_ids if i not in by_id]
    removed_ids = [i for i in (t.get("id") for t in existing) if i and i not in live_set]

    source = {
        "kind": "imdb_watchlist",
        "url": url,
        "list_id": fetch_meta.get("list_id") or meta.get("list_id"),
        "ur_const": fetch_meta.get("ur_const") or meta.get("ur_const"),
        "method": fetch_meta.get("method"),
        "transport": fetch_meta.get("transport"),
        "fetched_at": _now_label(),
    }
    save_list_titles(paths.DEFAULT_LIST, live, source)
    result = build_list(paths.DEFAULT_LIST)

    def names(ids, pool):
        labels = []
        for i in ids:
            rec = pool.get(i) or next((t for t in live if t.get("id") == i), {"id": i, "title": i})
            labels.append(_label(rec))
        return labels

    new_by_id = {r["id"]: r for r in (result.get("records") or [])}
    summary = {
        "added": added_ids,
        "removed": removed_ids,
        "total": result.get("stats", {}).get("titles", len(live_ids)),
        "added_labels": names(added_ids, new_by_id),
        "removed_labels": names(removed_ids, by_id),
        "path": result.get("path"),
    }
    print()
    print("Watchlist refreshed.")
    if added_ids:
        print(f"Added ({len(added_ids)}): " + ", ".join(summary["added_labels"]))
    else:
        print("Added (0).")
    if removed_ids:
        print(f"Removed ({len(removed_ids)}): " + ", ".join(summary["removed_labels"]))
    else:
        print("Removed (0).")
    print(f"Total: {summary['total']}")
    print(f"Saved: {summary['path']}")
    return summary
