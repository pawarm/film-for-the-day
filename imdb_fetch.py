#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fetch an IMDb watchlist or public list without a browser.

Tries the watchlist/list HTML (__NEXT_DATA__), CSV export, and the
WatchListPageRefiner GraphQL API. Uses urllib first, then the curl
binary (HTTP/2, compressed) if urllib is blocked by WAF/CloudFront.
Never launches a browser.
"""
from __future__ import annotations

import csv
import io
import json
import re
import ssl
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

WATCHLIST_GQL_HASH = "bd16984d2dec070e278187d502321c785bdf3d7771b172cc4b72002a4a6ce715"
BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/142.0.0.0 Safari/537.36"
)

USER_RE = re.compile(r"/user/(ur\d+|p\.[A-Za-z0-9]+)/", re.I)
LIST_RE = re.compile(r"/list/(ls\d+)/", re.I)
WATCHLIST_RE = re.compile(r"/user/[^/]+/watchlist", re.I)
TT_RE = re.compile(r"^tt\d+$")
UR_RE = re.compile(r"\bur\d+\b")
LS_RE = re.compile(r"\bls\d+\b")


class FetchAttempt:
    def __init__(self, method: str, url: str, status, size: int, note: str):
        self.method = method
        self.url = url
        self.status = status
        self.size = size
        self.note = note

    def as_dict(self):
        return {
            "method": self.method,
            "url": self.url,
            "status": self.status,
            "size": self.size,
            "note": self.note,
        }

    def __str__(self):
        return f"{self.method} {self.url} -> status={self.status} size={self.size} {self.note}"


class FetchError(RuntimeError):
    def __init__(self, message: str, attempts: list[FetchAttempt]):
        super().__init__(message)
        self.attempts = attempts


def parse_imdb_url(url: str) -> dict:
    url = (url or "").strip()
    if not url:
        raise ValueError("IMDb URL is required")
    if not url.startswith("http"):
        url = "https://www.imdb.com/" + url.lstrip("/")
    parsed = urllib.parse.urlparse(url)
    path = parsed.path or "/"
    user = None
    m = USER_RE.search(path)
    if m:
        user = m.group(1)
    list_id = None
    m = LIST_RE.search(path)
    if m:
        list_id = m.group(1)
    is_watchlist = bool(WATCHLIST_RE.search(path)) or bool(user and not list_id)
    if path.rstrip("/").endswith("/export") and list_id:
        is_watchlist = False
    return {
        "url": f"https://www.imdb.com{path}" + (("?" + parsed.query) if parsed.query else ""),
        "user": user,
        "list_id": list_id,
        "is_watchlist": is_watchlist,
    }


def _headers(accept: str | None = None, content_type: str | None = None) -> dict:
    h = {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "en-US,en;q=0.9,pl;q=0.8",
        "Accept": accept
        or "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
        "Origin": "https://www.imdb.com",
        "Referer": "https://www.imdb.com/",
        "sec-ch-ua": '"Chromium";v="142", "Google Chrome";v="142", "Not_A Brand";v="99"',
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": '"macOS"',
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Upgrade-Insecure-Requests": "1",
    }
    if content_type:
        h["Content-Type"] = content_type
    return h


def _classify_body(body: bytes, status) -> str:
    text = body[:4000].decode("utf-8", "replace") if body else ""
    flags = []
    if status in (202, None) and ("awsWaf" in text or "challenge.js" in text):
        flags.append("WAF challenge")
    if b"The request could not be satisfied" in body[:1000]:
        flags.append("CloudFront 403")
    if b"__NEXT_DATA__" in body:
        flags.append("__NEXT_DATA__")
    if b"predefinedList" in body or b"titleListItemSearch" in body:
        flags.append("GraphQL list payload")
    if body.startswith(b"Const,") or b"\nConst," in body[:200] or body.startswith(b'"Const"'):
        flags.append("CSV export")
    if b"login" in body[:2000].lower() and b"imdb" in body[:2000].lower() and status in (301, 302, 200):
        flags.append("possible login wall")
    return ", ".join(flags) or "unrecognized body"


def http_urllib(method: str, url: str, data: bytes | None = None, headers: dict | None = None,
                timeout: int = 30):
    req = urllib.request.Request(url, data=data, headers=headers or _headers(), method=method)
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            return r.status, dict(r.headers), r.read(), r.geturl()
    except urllib.error.HTTPError as e:
        body = e.read() if e.fp else b""
        return e.code, dict(e.headers or {}), body, url


def http_curl(method: str, url: str, data: bytes | None = None, headers: dict | None = None,
              timeout: int = 30):
    headers = headers or _headers()
    cmd = [
        "curl", "-sS", "-L", "--compressed",
        "--max-time", str(timeout),
        "-X", method,
        "-w", "\n__FFT_META__:%{http_code} %{url_effective}",
        "-A", headers.get("User-Agent", BROWSER_UA),
    ]
    # HTTP/2 if this curl supports it
    cmd[4:4] = ["--http2"]
    for k, v in headers.items():
        if k.lower() == "user-agent":
            continue
        cmd.extend(["-H", f"{k}: {v}"])
    if data is not None:
        cmd.extend(["--data-binary", "@-"])
    cmd.append(url)
    try:
        proc = subprocess.run(
            cmd,
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout + 5,
        )
    except FileNotFoundError:
        raise RuntimeError("curl not found")
    except subprocess.TimeoutExpired:
        return None, {}, b"", url
    out = proc.stdout
    # If --http2 failed, retry without it
    err = proc.stderr.decode("utf-8", "replace")
    if proc.returncode != 0 and "http2" in err.lower():
        cmd = [c for c in cmd if c != "--http2"]
        proc = subprocess.run(
            cmd, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout + 5
        )
        out = proc.stdout
        err = proc.stderr.decode("utf-8", "replace")
    if b"\n__FFT_META__:" in out:
        body, _, meta = out.rpartition(b"\n__FFT_META__:")
        parts = meta.decode().strip().split(None, 1)
        status = int(parts[0]) if parts and parts[0].isdigit() else None
        final = parts[1] if len(parts) > 1 else url
        return status, {}, body, final
    if proc.returncode != 0:
        return None, {}, (err or "curl failed").encode(), url
    return None, {}, out, url


def http_request(method: str, url: str, data: bytes | None = None, headers: dict | None = None,
                 timeout: int = 30, via: str = "auto"):
    """Return (status, headers, body, final_url, via_used)."""
    if via in ("auto", "urllib"):
        status, hdrs, body, final = http_urllib(method, url, data, headers, timeout)
        note = _classify_body(body, status)
        blocked = status in (202, 403) or "WAF challenge" in note or "CloudFront 403" in note
        if via == "urllib" or not blocked:
            return status, hdrs, body, final, "urllib"
    try:
        status, hdrs, body, final = http_curl(method, url, data, headers, timeout)
        return status, hdrs, body, final, "curl"
    except RuntimeError:
        if via == "curl":
            raise
        status, hdrs, body, final = http_urllib(method, url, data, headers, timeout)
        return status, hdrs, body, final, "urllib"


def looks_useful(body: bytes, status) -> bool:
    if not body or status not in (200, 206):
        return False
    note = _classify_body(body, status)
    if "WAF challenge" in note or "CloudFront 403" in note:
        return False
    return (
        "__NEXT_DATA__" in note
        or "GraphQL list payload" in note
        or "CSV export" in note
        or body.startswith(b"{")
        or b'"data"' in body[:500]
    )


# --- parsers --------------------------------------------------------------

def _text(obj, *keys):
    cur = obj
    for k in keys:
        if not isinstance(cur, dict):
            return None
        cur = cur.get(k)
    if isinstance(cur, dict) and "text" in cur:
        return cur.get("text")
    return cur


def parse_graphql_item(edge: dict) -> dict | None:
    li = edge.get("listItem") or {}
    if not li:
        node = edge.get("node") or {}
        li = node.get("listItem") or node
    tid = li.get("id")
    if not isinstance(tid, str) or not TT_RE.match(tid):
        return None
    credits = {"directors": [], "cast": []}
    for g in li.get("principalCreditsV2") or []:
        kind = ((g.get("grouping") or {}).get("text") or "").lower()
        names = []
        for c in g.get("credits") or []:
            n = c.get("name") or {}
            names.append({
                "nconst": n.get("id"),
                "name": (n.get("nameText") or {}).get("text"),
            })
        if any(k in kind for k in ("director", "creator", "created")):
            credits["directors"].extend(names)
        else:
            credits["cast"].extend(names)
    rd = li.get("releaseDate") or {}
    ry = li.get("releaseYear") or {}
    plot = ((li.get("plot") or {}).get("plotText") or {}).get("plainText")
    genres = []
    for g in ((li.get("titleGenres") or {}).get("genres") or []):
        tx = ((g.get("genre") or {}).get("text"))
        if tx:
            genres.append(tx)
    pos = None
    node = edge.get("node") or {}
    if isinstance(node, dict):
        pos = node.get("absolutePosition")
    return {
        "position": pos,
        "id": tid,
        "title": _text(li, "titleText") or _text(li, "originalTitleText"),
        "original_title": _text(li, "originalTitleText"),
        "type": (li.get("titleType") or {}).get("id"),
        "type_text": (li.get("titleType") or {}).get("text"),
        "year": ry.get("year") if isinstance(ry, dict) else ry,
        "end_year": ry.get("endYear") if isinstance(ry, dict) else None,
        "imdb_rating": (li.get("ratingsSummary") or {}).get("aggregateRating"),
        "votes": (li.get("ratingsSummary") or {}).get("voteCount"),
        "imdb_release": {k: rd.get(k) for k in ("year", "month", "day")} if rd else None,
        "genres": genres,
        "plot": plot,
        "directors": credits["directors"],
        "cast": credits["cast"][:6],
        "runtime_seconds": (li.get("runtime") or {}).get("seconds"),
    }


def extract_next_data(html: bytes) -> dict | None:
    text = html.decode("utf-8", "replace")
    m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.+?)</script>', text, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except json.JSONDecodeError:
        return None


def walk_graphql_edges(obj, edges, meta):
    if isinstance(obj, dict):
        if "predefinedList" in obj and isinstance(obj["predefinedList"], dict):
            pl = obj["predefinedList"]
            if pl.get("id"):
                meta["list_id"] = pl["id"]
        if "titleListItemSearch" in obj and isinstance(obj["titleListItemSearch"], dict):
            tls = obj["titleListItemSearch"]
            if tls.get("total") is not None:
                meta["total"] = tls["total"]
            for e in tls.get("edges") or []:
                edges.append(e)
            info = tls.get("pageInfo") or {}
            if "hasNextPage" in info:
                meta["hasNextPage"] = info["hasNextPage"]
            if info.get("endCursor"):
                meta["endCursor"] = info["endCursor"]
        if isinstance(obj.get("id"), str) and obj["id"].startswith("ur"):
            meta.setdefault("ur_const", obj["id"])
        for v in obj.values():
            walk_graphql_edges(v, edges, meta)
    elif isinstance(obj, list):
        for v in obj:
            walk_graphql_edges(v, edges, meta)


def titles_from_json_payload(payload: dict) -> tuple[list[dict], dict]:
    edges: list = []
    meta: dict = {}
    walk_graphql_edges(payload, edges, meta)
    titles, seen = [], set()
    for e in edges:
        rec = parse_graphql_item(e) if isinstance(e, dict) else None
        if not rec or rec["id"] in seen:
            continue
        seen.add(rec["id"])
        rec["position"] = rec.get("position") or (len(titles) + 1)
        titles.append(rec)
    # Fallback: walk for raw title objects
    if not titles:
        def walk_titles(obj):
            if isinstance(obj, dict):
                tid = obj.get("id")
                if isinstance(tid, str) and TT_RE.match(tid) and (
                    "titleText" in obj or "originalTitleText" in obj or "titleType" in obj
                ):
                    rec = parse_graphql_item({"listItem": obj})
                    if rec and rec["id"] not in seen:
                        seen.add(rec["id"])
                        rec["position"] = len(titles) + 1
                        titles.append(rec)
                for v in obj.values():
                    walk_titles(v)
            elif isinstance(obj, list):
                for v in obj:
                    walk_titles(v)
        walk_titles(payload)
    # harvest ur/ls ids from the raw text as a last resort
    blob = json.dumps(payload)
    if not meta.get("ur_const"):
        found = UR_RE.findall(blob)
        if found:
            meta["ur_const"] = found[0]
    if not meta.get("list_id"):
        found = LS_RE.findall(blob)
        if found:
            meta["list_id"] = found[0]
    if meta.get("total") is None:
        meta["total"] = len(titles)
    return titles, meta


def parse_html_watchlist(html: bytes) -> tuple[list[dict], dict]:
    data = extract_next_data(html)
    if not data:
        return [], {}
    return titles_from_json_payload(data)


def _parse_csv_date(s: str):
    if not s:
        return None
    s = s.strip()
    # 27 Nov 1976 or 1976-11-27 or 1976
    months = {m: i for i, m in enumerate(
        "January February March April May June July August September October November December".split(), 1
    )}
    months.update({m[:3]: i for m, i in months.items()})
    m = re.match(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$", s)
    if m:
        mon = months.get(m.group(2)) or months.get(m.group(2)[:3])
        if mon:
            return {"year": int(m.group(3)), "month": mon, "day": int(m.group(1))}
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})$", s)
    if m:
        return {"year": int(m.group(1)), "month": int(m.group(2)), "day": int(m.group(3))}
    m = re.match(r"(\d{4})$", s)
    if m:
        return {"year": int(m.group(1)), "month": None, "day": None}
    return None


def _type_from_csv(s: str):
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
    return mapping.get(s, s.replace(" ", "") or None)


def parse_csv_export(body: bytes) -> list[dict]:
    # strip UTF-8 BOM
    text = body.decode("utf-8-sig", "replace")
    reader = csv.DictReader(io.StringIO(text))
    titles = []
    for i, row in enumerate(reader, 1):
        # headers vary slightly
        norm = {((k or "").strip().lstrip("\ufeff")): (v or "").strip() for k, v in row.items()}
        tid = norm.get("Const") or norm.get("const") or ""
        if not TT_RE.match(tid):
            m = re.search(r"(tt\d+)", norm.get("URL") or "")
            tid = m.group(1) if m else ""
        if not TT_RE.match(tid):
            continue
        directors = []
        for name in re.split(r",\s*", norm.get("Directors") or norm.get("Director") or ""):
            if name:
                directors.append({"nconst": None, "name": name})
        genres = [g for g in re.split(r",\s*", norm.get("Genres") or "") if g]
        rel = _parse_csv_date(norm.get("Release Date") or "")
        year = None
        if norm.get("Year"):
            ym = re.search(r"(\d{4})", norm["Year"])
            if ym:
                year = int(ym.group(1))
        if year is None and rel:
            year = rel.get("year")
        rating = None
        raw_r = norm.get("IMDb Rating") or norm.get("IMDb Rating") or ""
        if raw_r:
            try:
                rating = float(raw_r)
            except ValueError:
                pass
        titles.append({
            "position": i,
            "id": tid,
            "title": norm.get("Title") or tid,
            "original_title": norm.get("Title") or tid,
            "type": _type_from_csv(norm.get("Title Type") or ""),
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
            "runtime_seconds": None,
        })
    return titles


def parse_any(body: bytes, status=200) -> tuple[list[dict], dict]:
    if not looks_useful(body, status if status is not None else 200):
        # CSV might still be useful if status was 200 but classifier missed it
        if (body.startswith(b"Const,") or body.startswith(b"\xef\xbb\xbfConst,")) and status == 200:
            return parse_csv_export(body), {}
        return [], {}
    if body.lstrip().startswith(b"{") or body.lstrip().startswith(b"["):
        try:
            payload = json.loads(body.decode("utf-8"))
            return titles_from_json_payload(payload)
        except json.JSONDecodeError:
            pass
    if b"__NEXT_DATA__" in body:
        return parse_html_watchlist(body)
    if b"Const," in body[:400] or b'"Const"' in body[:400]:
        return parse_csv_export(body), {}
    return [], {}


# --- GraphQL --------------------------------------------------------------

def graphql_watchlist(ur_const: str, first: int = 250, jump: int | None = None):
    variables = {
        "first": first,
        "locale": "en-US",
        "sort": {"by": "LIST_ORDER", "order": "ASC"},
        "urConst": ur_const,
    }
    if jump:
        variables["jumpToPosition"] = jump
    payload = {
        "operationName": "WatchListPageRefiner",
        "variables": variables,
        "extensions": {"persistedQuery": {"sha256Hash": WATCHLIST_GQL_HASH, "version": 1}},
    }
    return payload


def fetch_watchlist(
    url: str,
    hints: dict | None = None,
) -> tuple[list[dict], dict, list[FetchAttempt]]:
    """Fetch titles from a watchlist or public list URL.

    hints may include ur_const / list_id from a previous dataset meta.
    Returns (titles, meta, attempts). Raises FetchError if nothing worked.
    """
    info = parse_imdb_url(url)
    hints = hints or {}
    attempts: list[FetchAttempt] = []
    titles: list[dict] = []
    meta: dict = {
        "source_url": info["url"],
        "user": info.get("user"),
        "list_id": info.get("list_id") or hints.get("list_id"),
        "ur_const": hints.get("ur_const") if _same_list_hint(info, hints) else None,
        "transport": None,
        "method": None,
    }
    # If the URL itself has urXXXX, that's the const.
    if info.get("user") and str(info["user"]).startswith("ur"):
        meta["ur_const"] = info["user"]

    def record(method, final_url, status, body, via, note_extra=""):
        note = _classify_body(body or b"", status)
        if via:
            note = f"via {via}; {note}" if note else f"via {via}"
        if note_extra:
            note = f"{note}; {note_extra}" if note else note_extra
        attempts.append(FetchAttempt(method, final_url, status, len(body or b""), note))

    def try_parse(method, req_url, status, body, final, via) -> bool:
        record(method, final or req_url, status, body, via)
        got, extra = parse_any(body, status if status is not None else 0)
        if not got:
            return False
        titles.extend(got)
        meta["transport"] = via
        meta["method"] = method
        if extra.get("list_id"):
            meta["list_id"] = extra["list_id"]
        if extra.get("ur_const"):
            meta["ur_const"] = extra["ur_const"]
        if extra.get("total") is not None:
            meta["total"] = extra["total"]
        return True

    # 1) HTML of the given URL (and pagination)
    html_urls = [info["url"]]
    if info.get("user") and info["is_watchlist"]:
        alt = f"https://www.imdb.com/user/{info['user']}/watchlist/"
        if alt.rstrip("/") != info["url"].rstrip("/"):
            html_urls.append(alt)
    if meta.get("ur_const"):
        alt = f"https://www.imdb.com/user/{meta['ur_const']}/watchlist/"
        if alt not in html_urls:
            html_urls.append(alt)
    if meta.get("list_id"):
        alt = f"https://www.imdb.com/list/{meta['list_id']}/"
        if alt not in html_urls:
            html_urls.append(alt)

    for page_url in html_urls:
        if titles:
            break
        for via in ("urllib", "curl"):
            status, hdrs, body, final, used = http_request("GET", page_url, via=via)
            if try_parse(f"GET HTML {page_url}", page_url, status, body, final, used):
                # paginate if the page advertises more titles
                total = meta.get("total") or 0
                if total > len(titles):
                    # try ?page=2,3,...
                    page = 2
                    while len(titles) < total and page <= 20:
                        sep = "&" if "?" in page_url else "?"
                        p_url = f"{page_url}{sep}page={page}"
                        st, _, b2, fin, used2 = http_request("GET", p_url, via=used)
                        rec_before = len(titles)
                        if not try_parse(f"GET HTML {p_url}", p_url, st, b2, fin, used2):
                            break
                        # dedupe
                        uniq, seen = [], set()
                        for t in titles:
                            if t["id"] in seen:
                                continue
                            seen.add(t["id"])
                            uniq.append(t)
                        titles[:] = uniq
                        if len(titles) == rec_before:
                            break
                        page += 1
                break
            if used == via:
                # already recorded; try next transport
                continue

    # 2) CSV export, if we have a list id (from URL, hints, or HTML)
    if not titles:
        list_id = meta.get("list_id")
        if list_id:
            exp = f"https://www.imdb.com/list/{list_id}/export"
            for via in ("urllib", "curl"):
                status, _, body, final, used = http_request("GET", exp, via=via)
                if try_parse(f"GET CSV {exp}", exp, status, body, final, used):
                    break

    # 3) GraphQL WatchListPageRefiner (needs urConst)
    if not titles:
        ur = meta.get("ur_const")
        if ur and str(ur).startswith("ur"):
            titles.extend(_fetch_graphql_all(ur, attempts, meta))

    # Dedupe / positional order
    uniq, seen = [], set()
    for t in titles:
        if t["id"] in seen:
            continue
        seen.add(t["id"])
        uniq.append(t)
    for i, t in enumerate(uniq, 1):
        t["position"] = t.get("position") or i
    titles = uniq
    meta["title_count"] = len(titles)

    if not titles:
        raise FetchError(
            "Could not fetch the watchlist from IMDb (no attempt returned a list of titles).",
            attempts,
        )
    return titles, meta, attempts


def _same_list_hint(info: dict, hints: dict) -> bool:
    """Use stored ur/list ids only when the URL looks like the same list."""
    if not hints:
        return False
    if info.get("list_id") and hints.get("list_id") and info["list_id"] != hints["list_id"]:
        return False
    user = info.get("user")
    if user and str(user).startswith("ur") and hints.get("ur_const") and user != hints["ur_const"]:
        return False
    # p.XXXX or bare watchlist default: allow hints (this project's default list)
    return True


def _fetch_graphql_all(ur_const: str, attempts: list[FetchAttempt], meta: dict) -> list[dict]:
    titles: list[dict] = []
    endpoints = [
        "https://caching.graphql.imdb.com/",
        "https://api.graphql.imdb.com/",
    ]
    headers = _headers(
        accept="application/graphql+json, application/json",
        content_type="application/json",
    )
    headers["Sec-Fetch-Dest"] = "empty"
    headers["Sec-Fetch-Mode"] = "cors"
    headers["Sec-Fetch-Site"] = "same-site"

    def one_page(jump=None):
        payload = graphql_watchlist(ur_const, first=250, jump=jump)
        raw = json.dumps(payload).encode()
        last_err = None
        for url in endpoints:
            for via in ("urllib", "curl"):
                status, _, body, final, used = http_request("POST", url, data=raw, headers=headers, via=via)
                note = _classify_body(body, status)
                attempts.append(FetchAttempt(
                    f"POST GraphQL WatchListPageRefiner jump={jump}",
                    final or url,
                    status,
                    len(body or b""),
                    f"via {used}; {note}",
                ))
                if looks_useful(body, status):
                    try:
                        data = json.loads(body.decode("utf-8"))
                    except json.JSONDecodeError:
                        continue
                    got, extra = titles_from_json_payload(data)
                    if extra.get("list_id"):
                        meta["list_id"] = extra["list_id"]
                    if extra.get("total") is not None:
                        meta["total"] = extra["total"]
                    if got:
                        meta["transport"] = used
                        meta["method"] = "graphql"
                        return got, extra
                last_err = status
        return [], {"error": last_err}

    page, extra = one_page(None)
    titles.extend(page)
    total = extra.get("total") or meta.get("total") or 0
    # Further pages
    jump = 251
    while total and len(titles) < total and jump < total + 250:
        page, extra = one_page(jump)
        if not page:
            break
        titles.extend(page)
        jump += 250
    return titles


def format_attempts(attempts: list[FetchAttempt]) -> str:
    lines = ["Fetch attempts:"]
    for a in attempts:
        lines.append(f"  - {a}")
    return "\n".join(lines)
