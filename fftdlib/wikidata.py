#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Wikidata SPARQL: resolve titles, film facts, people dates."""
from __future__ import annotations

import json
import random
import time
import urllib.error
import urllib.parse
import urllib.request

SPARQL = "https://query.wikidata.org/sparql"
UA = "FilmowiecWatchlistDates/1.0 (personal research; contact: pawel-watchlist-dates)"
OPENER = urllib.request.build_opener()
SLEEP = 1.0


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i : i + n]


def quoted(ids):
    return " ".join(f'"{i}"' for i in ids)


def run_sparql(query, retries=6):
    last = None
    data = urllib.parse.urlencode({"query": query, "format": "json"}).encode()
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                SPARQL,
                data=data,
                headers={
                    "User-Agent": UA,
                    "Accept": "application/sparql-results+json",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                method="POST",
            )
            with OPENER.open(req, timeout=90) as r:
                body = r.read()
                if r.status == 200:
                    return json.loads(body.decode())["results"]["bindings"]
                last = f"{r.status} {body[:300]!r}"
        except urllib.error.HTTPError as e:
            last = f"{e.code} {(e.read()[:300] if e.fp else b'')!r}"
        except Exception as e:
            last = repr(e)
        time.sleep(2 + attempt * 3 + random.random())
    raise RuntimeError(f"SPARQL failed: {last}")


def val(row, key):
    v = row.get(key)
    return v.get("value") if v else None


def parse_dt(iso):
    if not iso:
        return None
    s = iso.replace("T00:00:00Z", "").replace("T00:00:00+00:00", "")
    if "T" in s:
        s = s.split("T")[0]
    bce = s.startswith("-")
    parts = s[1:].split("-") if bce else s.split("-")
    if len(parts) < 1 or not parts[0]:
        return None
    try:
        year = int(parts[0])
        if bce:
            year = -year
        month = int(parts[1]) if len(parts) > 1 else None
        day = int(parts[2]) if len(parts) > 2 else None
    except ValueError:
        return None
    if not month:
        month = None
        day = None
    if not day:
        day = None
    return {"year": year, "month": month, "day": day, "iso": iso}


def qid_from_uri(uri):
    if not uri:
        return None
    return uri.rsplit("/", 1)[-1]


def apply_precision(dt, prec):
    if not dt or prec is None:
        return dt
    p = int(float(prec))
    if p <= 9:
        dt["month"] = None
        dt["day"] = None
    elif p == 10:
        dt["day"] = None
    return dt


def resolve_title_year(title: str, year: int | None) -> list[dict]:
    """Return candidate {id, qid, label, year} matches, best first.

    Uses Wikidata EntitySearch (fast, accent-tolerant), then exact
    rdfs:label / skos:altLabel in en/pl/mul as a fallback.
    """
    title = (title or "").strip()
    if not title:
        return []
    escaped = title.replace("\\", "\\\\").replace('"', '\\"')
    year_filter = f"FILTER(?year = {int(year)})" if year else ""
    queries = [f"""
SELECT DISTINCT ?item ?imdb ?itemLabel ?year WHERE {{
  SERVICE wikibase:mwapi {{
    bd:serviceParam wikibase:api "EntitySearch" .
    bd:serviceParam wikibase:endpoint "www.wikidata.org" .
    bd:serviceParam mwapi:search "{escaped}" .
    bd:serviceParam mwapi:language "en" .
    ?item wikibase:apiOutputItem mwapi:item .
  }}
  ?item wdt:P345 ?imdb .
  FILTER(STRSTARTS(?imdb, "tt"))
  OPTIONAL {{ ?item wdt:P577 ?d . BIND(YEAR(?d) AS ?year) }}
  {year_filter}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
LIMIT 20
"""]
    for lang in ("en", "pl", "mul", "fr", "ja"):
        queries.append(f"""
SELECT DISTINCT ?item ?imdb ?itemLabel ?year WHERE {{
  {{ ?item rdfs:label "{escaped}"@{lang} }}
  UNION {{ ?item skos:altLabel "{escaped}"@{lang} }}
  ?item wdt:P345 ?imdb .
  FILTER(STRSTARTS(?imdb, "tt"))
  OPTIONAL {{ ?item wdt:P577 ?d . BIND(YEAR(?d) AS ?year) }}
  {year_filter}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
LIMIT 20
""")

    rows = []
    for q in queries:
        try:
            rows = run_sparql(q, retries=3)
        except Exception:
            rows = []
        if rows:
            break
        time.sleep(0.4)

    out = []
    seen = set()
    for row in rows:
        tt = val(row, "imdb")
        if not tt or tt in seen:
            continue
        seen.add(tt)
        y = val(row, "year")
        out.append({
            "id": tt,
            "qid": qid_from_uri(val(row, "item")),
            "label": val(row, "itemLabel") or title,
            "year": int(float(y)) if y else None,
        })
    if year:
        exact = [c for c in out if c.get("year") == int(year)]
        if exact:
            return exact
    return out


def fetch_film_data(ttids: list[str]) -> dict:
    """Film facts keyed by IMDb id. Empty list -> {}."""
    if not ttids:
        return {}
    out = {
        tt: {
            "id": tt,
            "qid": None,
            "label_pl": None,
            "label_en": None,
            "releases": [],
            "directors": [],
            "writers": [],
            "composers": [],
            "cast": [],
            "subjects": [],
            "credits_enriched": False,
        }
        for tt in ttids
    }

    q1 = f"""
SELECT ?imdb ?item ?itemLabelEn ?itemLabelPl ?pubDate ?prec ?place ?placeLabel ?placeCountry ?placeCountryLabel
WHERE {{
  VALUES ?imdb {{ {quoted(ttids)} }}
  ?item wdt:P345 ?imdb .
  OPTIONAL {{ ?item rdfs:label ?itemLabelEn FILTER(LANG(?itemLabelEn)="en") }}
  OPTIONAL {{ ?item rdfs:label ?itemLabelPl FILTER(LANG(?itemLabelPl)="pl") }}
  OPTIONAL {{
    ?item p:P577 ?stmt .
    ?stmt ps:P577 ?pubDate .
    OPTIONAL {{ ?stmt psv:P577 / wikibase:timePrecision ?prec }}
    OPTIONAL {{
      ?stmt pq:P291 ?place .
      OPTIONAL {{ ?place wdt:P17 ?placeCountry }}
    }}
  }}
}}
"""
    for row in run_sparql(q1):
        imdb = val(row, "imdb")
        rec = out[imdb]
        rec["qid"] = qid_from_uri(val(row, "item"))
        rec["label_en"] = rec["label_en"] or val(row, "itemLabelEn")
        rec["label_pl"] = rec["label_pl"] or val(row, "itemLabelPl")
        dt = parse_dt(val(row, "pubDate"))
        if dt:
            prec = val(row, "prec")
            rec["releases"].append({
                "date": dt,
                "precision": int(float(prec)) if prec else None,
                "place": val(row, "placeLabel"),
                "place_qid": qid_from_uri(val(row, "place")),
                "country": val(row, "placeCountryLabel"),
                "country_qid": qid_from_uri(val(row, "placeCountry")),
            })

    # Directors, writers, composers, cast (with optional order)
    q2 = f"""
SELECT ?imdb ?rel ?person ?personLabel ?nimdb ?ord
WHERE {{
  VALUES ?imdb {{ {quoted(ttids)} }}
  ?item wdt:P345 ?imdb .
  {{
    ?item p:P57 ?st . BIND("director" AS ?rel) .
    ?st ps:P57 ?person . OPTIONAL {{ ?st pq:P1545 ?ord }}
  }} UNION {{
    ?item p:P58 ?st . BIND("writer" AS ?rel) .
    ?st ps:P58 ?person . OPTIONAL {{ ?st pq:P1545 ?ord }}
  }} UNION {{
    ?item p:P86 ?st . BIND("composer" AS ?rel) .
    ?st ps:P86 ?person . OPTIONAL {{ ?st pq:P1545 ?ord }}
  }} UNION {{
    ?item p:P161 ?st . BIND("cast" AS ?rel) .
    ?st ps:P161 ?person . OPTIONAL {{ ?st pq:P1545 ?ord }}
  }}
  OPTIONAL {{ ?person wdt:P345 ?nimdb }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
"""
    bucket = {"director": "directors", "writer": "writers", "composer": "composers", "cast": "cast"}
    for row in run_sparql(q2):
        imdb = val(row, "imdb")
        rel = val(row, "rel")
        key = bucket.get(rel)
        if not key:
            continue
        ord_raw = val(row, "ord")
        try:
            order = int(str(ord_raw).split()[0]) if ord_raw else None
        except ValueError:
            order = None
        out[imdb][key].append({
            "qid": qid_from_uri(val(row, "person")),
            "name": val(row, "personLabel"),
            "nconst": val(row, "nimdb"),
            "order": order,
        })
        out[imdb]["credits_enriched"] = True

    q3 = f"""
SELECT ?imdb ?rel ?thing ?thingLabel ?point ?pointPrec ?start ?startPrec ?end ?endPrec ?dayInYear ?dayInYearLabel
WHERE {{
  VALUES ?imdb {{ {quoted(ttids)} }}
  ?item wdt:P345 ?imdb .
  VALUES ?rel {{ wdt:P921 wdt:P180 wdt:P793 wdt:P2408 wdt:P1080 }}
  ?item ?rel ?thing .
  OPTIONAL {{ ?thing wdt:P585 ?point . OPTIONAL {{ ?thing p:P585 / psv:P585 / wikibase:timePrecision ?pointPrec }} }}
  OPTIONAL {{ ?thing wdt:P580 ?start . OPTIONAL {{ ?thing p:P580 / psv:P580 / wikibase:timePrecision ?startPrec }} }}
  OPTIONAL {{ ?thing wdt:P582 ?end . OPTIONAL {{ ?thing p:P582 / psv:P582 / wikibase:timePrecision ?endPrec }} }}
  OPTIONAL {{ ?thing wdt:P837 ?dayInYear }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
"""
    rel_map = {
        "http://www.wikidata.org/prop/direct/P921": "main_subject",
        "http://www.wikidata.org/prop/direct/P180": "depicts",
        "http://www.wikidata.org/prop/direct/P793": "significant_event",
        "http://www.wikidata.org/prop/direct/P2408": "set_in_period",
        "http://www.wikidata.org/prop/direct/P1080": "narrative_universe",
    }
    for row in run_sparql(q3):
        imdb = val(row, "imdb")
        point = apply_precision(parse_dt(val(row, "point")), val(row, "pointPrec"))
        start = apply_precision(parse_dt(val(row, "start")), val(row, "startPrec"))
        end = apply_precision(parse_dt(val(row, "end")), val(row, "endPrec"))
        out[imdb]["subjects"].append({
            "rel": rel_map.get(val(row, "rel"), val(row, "rel")),
            "qid": qid_from_uri(val(row, "thing")),
            "label": val(row, "thingLabel"),
            "point": point,
            "start": start,
            "end": end,
            "day_in_year_qid": qid_from_uri(val(row, "dayInYear")),
            "day_in_year": val(row, "dayInYearLabel"),
        })

    # dedupe
    for rec in out.values():
        for field in ("releases",):
            seen, uniq = set(), []
            for r in rec[field]:
                key = (r["date"]["iso"] if r.get("date") else None, r.get("place_qid"), r.get("precision"))
                if key in seen:
                    continue
                seen.add(key)
                uniq.append(r)
            rec[field] = uniq
        for field in ("directors", "writers", "composers", "cast"):
            seen, uniq = set(), []
            items = rec[field]
            items.sort(key=lambda x: (x.get("order") is None, x.get("order") or 0))
            for d in items:
                key = d.get("qid") or d.get("nconst") or d.get("name")
                if key in seen:
                    continue
                seen.add(key)
                uniq.append(d)
            if field == "cast":
                uniq = uniq[:8]
            rec[field] = uniq
        seen, uniq = set(), []
        for s in rec["subjects"]:
            key = (s["rel"], s["qid"], json.dumps(s.get("point"), sort_keys=True) if s.get("point") else None)
            if key in seen:
                continue
            seen.add(key)
            uniq.append(s)
        rec["subjects"] = uniq
    return out


def fetch_people(nconsts: list[str]) -> dict:
    if not nconsts:
        return {}
    out = {}
    q = f"""
SELECT ?nimdb ?person ?personLabel ?birth ?birthPrec ?death ?deathPrec
WHERE {{
  VALUES ?nimdb {{ {quoted(nconsts)} }}
  ?person wdt:P345 ?nimdb .
  OPTIONAL {{ ?person wdt:P569 ?birth . OPTIONAL {{ ?person p:P569 / psv:P569 / wikibase:timePrecision ?birthPrec }} }}
  OPTIONAL {{ ?person wdt:P570 ?death . OPTIONAL {{ ?person p:P570 / psv:P570 / wikibase:timePrecision ?deathPrec }} }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
"""
    for row in run_sparql(q):
        nimdb = val(row, "nimdb")
        bp, dp = val(row, "birthPrec"), val(row, "deathPrec")
        rec = {
            "qid": qid_from_uri(val(row, "person")),
            "name": val(row, "personLabel"),
            "nconst": nimdb,
            "birth": apply_precision(parse_dt(val(row, "birth")), bp),
            "birth_precision": int(float(bp)) if bp else None,
            "death": apply_precision(parse_dt(val(row, "death")), dp),
            "death_precision": int(float(dp)) if dp else None,
        }
        out[nimdb] = rec
    return out


def fetch_people_by_qid(qids: list[str]) -> dict:
    """Look up birth/death for people who have no IMDb nconst."""
    if not qids:
        return {}
    values = " ".join(f"wd:{q}" for q in qids if q and q.startswith("Q"))
    if not values:
        return {}
    out = {}
    q = f"""
SELECT ?person ?personLabel ?nimdb ?birth ?birthPrec ?death ?deathPrec
WHERE {{
  VALUES ?person {{ {values} }}
  OPTIONAL {{ ?person wdt:P345 ?nimdb }}
  OPTIONAL {{ ?person wdt:P569 ?birth . OPTIONAL {{ ?person p:P569 / psv:P569 / wikibase:timePrecision ?birthPrec }} }}
  OPTIONAL {{ ?person wdt:P570 ?death . OPTIONAL {{ ?person p:P570 / psv:P570 / wikibase:timePrecision ?deathPrec }} }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en,pl". }}
}}
"""
    for row in run_sparql(q):
        qid = qid_from_uri(val(row, "person"))
        bp, dp = val(row, "birthPrec"), val(row, "deathPrec")
        rec = {
            "qid": qid,
            "name": val(row, "personLabel"),
            "nconst": val(row, "nimdb"),
            "birth": apply_precision(parse_dt(val(row, "birth")), bp),
            "birth_precision": int(float(bp)) if bp else None,
            "death": apply_precision(parse_dt(val(row, "death")), dp),
            "death_precision": int(float(dp)) if dp else None,
        }
        out[qid] = rec
        if rec["nconst"]:
            out[rec["nconst"]] = rec
    return out
