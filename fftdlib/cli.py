#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CLI helpers for fftd.py: import, build, pick, refresh."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import paths
from .adapters import parse_file
from .build import build_list, resolve_unresolved, save_list_titles
from .cache import Cache


USAGE = """Film for the Day (fftd)

  python3 fftd.py import FILE --list NAME [--force]
      Load a film list. Supported formats:
        • IMDb CSV export (watchlist, list, or ratings),
        • Letterboxd CSV export (watchlist.csv / films — title + year),
        • a plain text file of tt… ids or IMDb URLs.
      Letterboxd titles (no tt id) are resolved through Wikidata,
      and through TMDB as well when TMDB_API_KEY is set.
      An empty or unrecognized file does not overwrite the list (unless --force).

  python3 fftd.py build --list NAME
      Build the date set for a list (premieres, people, story dates, calendar).
      Uses the shared cache: a new list only fetches titles that are missing.
      The default list is watchlist.

  python3 fftd.py pick [YYYY-MM-DD] --list NAME [--top N] [--json]
      Pick a title from the list for a date (default: today, list: watchlist).
      python3 pick.py reads the same set as fftd.py pick.

  python3 fftd.py refresh [URL]
      Fetch the current watchlist from IMDb, write lists/watchlist/titles.json,
      and rebuild the date set. With no URL, uses lists/watchlist/source.json
      if it exists. If IMDb answers with a WAF challenge, the command writes
      nothing (a known limitation).

No extra libraries: the system Python 3 is enough.
"""


def cmd_import(argv: list[str]) -> int:
    p = argparse.ArgumentParser(
        prog="fftd.py import",
        description="Load a film list from a CSV or text file.",
    )
    p.add_argument("file", help="Path to an IMDb export, a Letterboxd export, or a file of tt ids")
    p.add_argument("--list", dest="list_name", default=paths.DEFAULT_LIST,
                   help=f"List name (default {paths.DEFAULT_LIST})")
    p.add_argument("--force", action="store_true",
                   help="Save the list even when the file contains no titles.")
    args = p.parse_args(argv)
    src = Path(args.file).expanduser()
    if not src.exists():
        print(f"File not found: {src}", file=sys.stderr)
        return 1
    kind, titles = parse_file(src)
    print(f"Recognized format: {kind} ({len(titles)} rows).")
    if not titles and not args.force:
        print(
            "No titles found — nothing was saved. "
            "Check that the file is an IMDb or Letterboxd export, or a list of tt… ids. "
            "To save an empty list anyway, add --force.",
            file=sys.stderr,
        )
        return 1
    if any(not t.get("id") for t in titles):
        cache = Cache()
        n = sum(1 for t in titles if not t.get("id"))
        print(f"Resolving {n} titles with no IMDb id…")
        titles = resolve_unresolved(titles, cache)
    missing = sum(1 for t in titles if not t.get("id"))
    source = {
        "kind": kind,
        "file": str(src),
        "resolved": len(titles) - missing,
        "unresolved": missing,
    }
    path = save_list_titles(args.list_name, titles, source)
    print(f"Saved {path} ({len(titles)} titles, missing tt: {missing}).")
    print(f"Next: python3 fftd.py build --list {args.list_name}")
    return 0 if missing == 0 or len(titles) > missing else 1


def cmd_build(argv: list[str]) -> int:
    p = argparse.ArgumentParser(
        prog="fftd.py build",
        description="Build the date set for a list.",
    )
    p.add_argument("--list", dest="list_name", default=paths.DEFAULT_LIST,
                   help=f"List name (default {paths.DEFAULT_LIST})")
    p.add_argument("--force", action="store_true",
                   help="Fetch film data from Wikidata again (instead of the cache).")
    args = p.parse_args(argv)
    try:
        build_list(args.list_name, force=args.force)
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1
    return 0


def cmd_pick(argv: list[str]) -> int:
    sys.path.insert(0, str(paths.ROOT))
    import pick as pick_mod
    return pick_mod.main(argv)


def cmd_refresh(argv: list[str]) -> int:
    sys.path.insert(0, str(paths.ROOT))
    from imdb_fetch import FetchError
    from refresh import refresh, watchlist_source_url
    p = argparse.ArgumentParser(prog="fftd.py refresh", description="Refresh the watchlist from IMDb.")
    p.add_argument(
        "url",
        nargs="?",
        default=None,
        help="URL of an IMDb watchlist or public list (default: lists/watchlist/source.json)",
    )
    p.add_argument("--data", default=None, help=argparse.SUPPRESS)
    args = p.parse_args(argv)
    url = args.url or watchlist_source_url()
    if not url:
        print(
            "Pass an IMDb watchlist or list URL, or save one in lists/watchlist/source.json.",
            file=sys.stderr,
        )
        return 2
    try:
        refresh(url)
    except FetchError:
        return 1
    return 0
