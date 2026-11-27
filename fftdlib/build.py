#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build a date-connections dataset for any named list."""
from __future__ import annotations

import json
import re
import time
from datetime import date
from pathlib import Path

from . import paths
from . import tmdb
from . import wikidata
from .cache import Cache
from .themed import load_calendar, themed_dates_for

POLAND_QIDS = {"Q36"}
POLAND_NAMES = {"Poland", "Polska", "Polish People's Republic"}
US_NAMES = {"United States", "USA", "United States of America"}
US_QIDS = {"Q30"}
FIRST_CYCLE_YEARS = 2
RELEASE_KINDS = {"premiere", "release_pl", "release_us", "release_imdb"}
FILM_BATCH = 60
PEOPLE_BATCH = 120

_MONTHS = (
    "", "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)


def fmt_date(day, month, year=None) -> str:
    s = f"{int(day)} {_MONTHS[int(month)]}"
    if year is not None:
        s += f" {int(year)}"
    return s

# Subject labels that are too broad to turn into a calendar date.
# Polish alternatives stay so labels returned in Polish still match.
_GENERIC_SUBJECT = re.compile(
    r"""(?ix)
    ^(world\s+war\s*(i{1,2}|1|2|one|two)
      |pierwsza\s+wojna\s+światowa
      |druga\s+wojna\s+światowa
      |ww[i1]{1,2}
      |cold\s+war
      |wojna\s+korea[nń]ska
      |vietnam\s+war
      |contemporary\s+(era|history|times)
      |modern\s+(era|times|history)
      |middle\s+ages
      |średniowiecze
      |\d{1,2}(st|nd|rd|th)\s+century
      |[xvi]+\s+wiek
      |\d{4}s
      |lata\s+\d{2}
    )$
    """
)
_DECADE = re.compile(r"^\d{3}0s$|^\d{4}s$|^lata\s+\d{2}", re.I)


def mmdd(month, day):
    if not month or not day:
        return None
    return f"{int(month):02d}-{int(day):02d}"


def is_day(dt, precision=None):
    if not dt or not dt.get("month") or not dt.get("day"):
        return False
    if precision is not None and precision < 11:
        return False
    return True


def earliest_day_release(releases):
    best = None
    for r in releases:
        if not is_day(r.get("date"), r.get("precision")):
            continue
        d = r["date"]
        key = (d["year"], d["month"], d["day"])
        if best is None or key < best[0]:
            best = (key, r)
    return best[1] if best else None


def is_poland(r):
    if r.get("country_qid") in POLAND_QIDS or r.get("place_qid") in POLAND_QIDS:
        return True
    cc = (r.get("country_code") or "").upper()
    if cc == "PL":
        return True
    if (r.get("country") or "") in POLAND_NAMES or (r.get("place") or "") in POLAND_NAMES:
        return True
    return False


def is_us(r):
    if r.get("country_qid") in US_QIDS or r.get("place_qid") in US_QIDS:
        return True
    cc = (r.get("country_code") or "").upper()
    if cc == "US":
        return True
    if (r.get("country") or "") in US_NAMES or (r.get("place") or "") in US_NAMES:
        return True
    place = (r.get("place") or "").lower()
    if any(x in place for x in ("united states", "new york", "los angeles", "hollywood",
                                  "telluride", "sundance", "toronto")):
        return True
    return False


def place_label(r):
    return r.get("place") or r.get("country")


def add_date(dates, item):
    key = (item.get("date"), item.get("year"), item.get("kind"),
           item.get("person"), item.get("holiday_name"))
    for existing in dates:
        ekey = (existing.get("date"), existing.get("year"), existing.get("kind"),
                existing.get("person"), existing.get("holiday_name"))
        if ekey == key:
            return
    dates.append(item)


def load_json(path: Path, default=None):
    if not path.exists():
        return default if default is not None else {}
    return json.loads(path.read_text())


def load_story_overrides() -> dict:
    data = load_json(paths.OVERRIDES_STORY, {})
    titles = data.get("titles") or {}
    return {tid: rec.get("dates") or rec if isinstance(rec, dict) else rec
            for tid, rec in titles.items()}


def load_release_overrides() -> dict:
    data = load_json(paths.OVERRIDES_RELEASES, {})
    titles = data.get("titles") or data
    out = {}
    for tid, rec in titles.items():
        if tid.startswith("_"):
            continue
        out[tid] = rec.get("dates") if isinstance(rec, dict) and "dates" in rec else rec
    return out


def apply_release_overrides(tt_id, dates, overrides=None):
    ov = (overrides if overrides is not None else load_release_overrides()).get(tt_id)
    if not ov:
        return dates
    kept = [d for d in dates if d.get("kind") not in RELEASE_KINDS]
    return [dict(x) for x in ov] + kept


def _generic_subject(label: str | None) -> bool:
    lab = (label or "").strip()
    if not lab:
        return True
    if _GENERIC_SUBJECT.match(lab) or _DECADE.match(lab):
        return True
    if re.search(r"\d{1,2}(st|nd|rd|th)\s+century", lab, re.I):
        return True
    specific = re.search(
        r"\b(battle|bitwa|massacre|masakra|assassination|zamach|landing|sinking|zatonięcie|raid|offensive)\b",
        lab, re.I,
    )
    if re.search(r"\b(century|wiek|decade|millennium|era)\b", lab, re.I) and not re.search(r"\d{4}-\d{2}-\d{2}", lab):
        if not specific:
            return True
    # Whole wars / conflicts as a subject are too broad (a battle name is OK).
    if re.search(r"\b(civil\s+war|world\s+war|cold\s+war|wojna(\s+secesyjna|\s+światowa)?|conflict|wojna)\b", lab, re.I):
        if not specific:
            return True
    return False


def auto_story_dates(subjects: list[dict]) -> list[dict]:
    """LLM-free, conservative dates from Wikidata subjects. Day precision only."""
    out = []
    for s in subjects or []:
        label = s.get("label") or ""
        if _generic_subject(label):
            continue
        point = s.get("point")
        # Qualifier-less start/end of a long period is not a "story date".
        if not is_day(point):
            continue
        if point["month"] == 1 and point["day"] == 1:
            continue
        start, end = s.get("start"), s.get("end")
        if start and end and start.get("year") is not None and end.get("year") is not None:
            if int(end["year"]) - int(start["year"]) > 1:
                continue
        kind = "event"
        if s.get("rel") in {"set_in_period", "narrative_universe"}:
            kind = "story"
        desc = f"Wikidata subject / event: {label} ({fmt_date(point['day'], point['month'], point['year'])})."
        out.append({
            "date": mmdd(point["month"], point["day"]),
            "year": point.get("year"),
            "kind": kind,
            "description": desc,
            "person": None,
            "confidence": "medium",
            "source": "wikidata",
            "subject_qid": s.get("qid"),
        })
    return out


def _festival(r):
    place = (r.get("place") or "").lower() + " " + (r.get("kind_hint") or "")
    hints = (
        "film festival", "festival", "fest ", "fest,", "sundance", "cannes",
        "telluride", "toronto", "venice", "berlinale", "tiff", "festivalu",
    )
    return any(h in place for h in hints) or r.get("kind_hint") == "festival"


def _us_national_or_city(r):
    if (r.get("country") or "") in US_NAMES or r.get("country_qid") in US_QIDS:
        return True
    if (r.get("country_code") or "").upper() == "US":
        return True
    place = r.get("place") or ""
    if place in US_NAMES or r.get("place_qid") in US_QIDS:
        return True
    if place in {"New York City", "New York", "Los Angeles", "Hollywood",
                 "Chicago", "San Francisco", "US"}:
        return True
    return False


def emit_releases(dates, releases, imdb_release=None):
    orig = earliest_day_release(releases)
    orig_year = None
    if orig:
        d = orig["date"]
        orig_year = d["year"]
        where = place_label(orig)
        desc = "World premiere"
        if where:
            desc += f" ({where})"
        desc += f" {fmt_date(d['day'], d['month'], d['year'])}"
        src = orig.get("source") or "wikidata"
        add_date(dates, {
            "date": mmdd(d["month"], d["day"]),
            "year": d["year"],
            "kind": "premiere",
            "description": desc,
            "person": None,
            "confidence": "high",
            "source": src,
        })

    for r in releases:
        if not is_day(r.get("date"), r.get("precision")):
            continue
        d = r["date"]
        if orig_year and d["year"] > orig_year + FIRST_CYCLE_YEARS:
            continue
        src = r.get("source") or "wikidata"
        if is_poland(r):
            add_date(dates, {
                "date": mmdd(d["month"], d["day"]),
                "year": d["year"],
                "kind": "release_pl",
                "description": f"Polish premiere {fmt_date(d['day'], d['month'], d['year'])}",
                "person": None,
                "confidence": "high",
                "source": src,
            })
        elif _us_national_or_city(r) and not _festival(r):
            where = place_label(r)
            desc = f"US premiere {fmt_date(d['day'], d['month'], d['year'])}"
            if where and where not in US_NAMES and where not in {"US", "USA"}:
                desc = f"US premiere ({where}) {fmt_date(d['day'], d['month'], d['year'])}"
            add_date(dates, {
                "date": mmdd(d["month"], d["day"]),
                "year": d["year"],
                "kind": "release_us",
                "description": desc,
                "person": None,
                "confidence": "high",
                "source": src,
            })

    ird = imdb_release or {}
    if is_day(ird, 11):
        add_date(dates, {
            "date": mmdd(ird["month"], ird["day"]),
            "year": ird.get("year"),
            "kind": "release_imdb",
            "description": (
                f"Premiere date according to IMDb {fmt_date(ird['day'], ird['month'], ird.get('year'))}"
            ),
            "person": None,
            "confidence": "high",
            "source": "imdb",
        })


def _person_info(p, people: dict):
    nconst = p.get("nconst")
    qid = p.get("qid")
    info = None
    if nconst and nconst in people:
        info = people[nconst]
    elif qid and qid in people:
        info = people[qid]
    elif nconst:
        for rec in people.values():
            if rec.get("nconst") == nconst:
                info = rec
                break
    return info


def emit_person(dates, p, role_key, people, looked=None, matched=None):
    nconst = p.get("nconst")
    qid = p.get("qid")
    name = p.get("name")
    if nconst and looked is not None:
        looked.add(nconst)
    elif qid and looked is not None:
        looked.add(qid)
    info = _person_info(p, people)
    if info and not info.get("unmatched"):
        if matched is not None:
            if nconst:
                matched.add(nconst)
            elif qid:
                matched.add(qid)
        name = info.get("name") or name
        birth, death = info.get("birth"), info.get("death")
        bp, dp = info.get("birth_precision"), info.get("death_precision")
    else:
        # Some older film cache entries embed birth/death on the credit itself.
        birth, death = p.get("birth"), p.get("death")
        bp, dp = p.get("birth_precision"), p.get("death_precision")
    if is_day(birth, bp) and not (birth["month"] == 1 and birth["day"] == 1):
        add_date(dates, {
            "date": mmdd(birth["month"], birth["day"]),
            "year": birth["year"],
            "kind": "birth",
            "description": f"{name} was born {fmt_date(birth['day'], birth['month'], birth['year'])}",
            "person": name,
            "role": role_key,
            "confidence": "high",
            "source": "wikidata",
        })
    if is_day(death, dp) and not (death["month"] == 1 and death["day"] == 1):
        add_date(dates, {
            "date": mmdd(death["month"], death["day"]),
            "year": death["year"],
            "kind": "death",
            "description": f"{name} died {fmt_date(death['day'], death['month'], death['year'])}",
            "person": name,
            "role": role_key,
            "confidence": "high",
            "source": "wikidata",
        })


def _merge_people(*lists, limit=None):
    seen, out = set(), []
    for lst in lists:
        for p in lst or []:
            key = p.get("nconst") or p.get("qid") or p.get("name")
            if not key or key in seen:
                continue
            seen.add(key)
            out.append(p)
            if limit and len(out) >= limit:
                return out
    return out


def build_one_record(
    t,
    rec_f=None,
    people=None,
    looked=None,
    matched=None,
    story_overrides=None,
    release_overrides=None,
    calendar=None,
):
    rec_f = rec_f or {}
    people = people or {}
    dates = []
    story_overrides = story_overrides if story_overrides is not None else load_story_overrides()
    release_overrides = release_overrides if release_overrides is not None else load_release_overrides()
    calendar = calendar if calendar is not None else load_calendar()

    releases = list(rec_f.get("releases") or [])
    emit_releases(dates, releases, t.get("imdb_release"))

    directors = _merge_people(t.get("directors"), rec_f.get("directors"))
    writers = _merge_people(t.get("writers"), rec_f.get("writers"))
    composers = _merge_people(t.get("composers"), rec_f.get("composers"))
    # Prefer IMDb/list order when present (existing watchlist behaviour: top 5).
    # Fall back to Wikidata/TMDB ordered cast (up to 8, use 5 for dates).
    list_cast = t.get("cast") or []
    wd_cast = rec_f.get("cast") or []
    if list_cast:
        cast = _merge_people(list_cast, wd_cast, limit=5)
    else:
        cast = _merge_people(wd_cast, limit=5)

    for d in directors:
        emit_person(dates, d, "director", people, looked, matched)
    for w in writers:
        emit_person(dates, w, "writer", people, looked, matched)
    for c in composers:
        emit_person(dates, c, "composer", people, looked, matched)
    for c in cast:
        emit_person(dates, c, "cast", people, looked, matched)

    curated = story_overrides.get(t["id"]) or []
    for s in curated:
        item = {
            "date": s.get("date"),
            "year": s.get("year"),
            "kind": s.get("kind"),
            "description": s.get("description"),
            "person": s.get("person"),
            "confidence": s.get("confidence", "high"),
            "source": s.get("source", "curated"),
        }
        if s.get("holiday_name"):
            item["holiday_name"] = s["holiday_name"]
        add_date(dates, item)

    # Auto Wikidata story/event dates — overrides win on (date, year, kind)
    # and also skip auto dates when a curated entry already covers that day.
    curated_days = {(s.get("date"), s.get("kind")) for s in curated}
    if not curated:
        for s in auto_story_dates(rec_f.get("subjects") or []):
            add_date(dates, s)
    else:
        for s in auto_story_dates(rec_f.get("subjects") or []):
            if (s.get("date"), s.get("kind")) in curated_days:
                continue
            # curated list is the authority for this title's story; skip auto
            # to avoid generic dates sneaking in beside hand-checked ones.
            continue

    for item in themed_dates_for(
        {
            **t,
            "title_pl": rec_f.get("label_pl") or t.get("title_pl") or t.get("title"),
        },
        rec_f.get("subjects") or [],
        calendar,
    ):
        add_date(dates, item)

    dates = apply_release_overrides(t["id"], dates, release_overrides)
    title_pl = rec_f.get("label_pl") or t.get("title")
    record = {
        "title": t["title"],
        "title_pl": title_pl,
        "original_title": t.get("original_title"),
        "year": t.get("year"),
        "id": t["id"],
        "type": t.get("type"),
        "imdb_rating": t.get("imdb_rating"),
        "genres": t.get("genres") or [],
        "directors": [d.get("name") for d in directors if d.get("name")],
        "writers": [d.get("name") for d in writers if d.get("name")],
        "composers": [d.get("name") for d in composers if d.get("name")],
        "cast": [c.get("name") for c in cast if c.get("name")],
        "dates": dates,
    }
    return record


def coverage_stats(records):
    stats = {
        "titles": len(records),
        "with_any_date": 0,
        "with_release_day": 0,
        "with_polish_premiere": 0,
        "with_person_day": 0,
        "with_story_or_event": 0,
    }
    for r in records:
        dates = r.get("dates") or []
        if dates:
            stats["with_any_date"] += 1
        if any(d.get("kind") in RELEASE_KINDS and d.get("date") for d in dates):
            stats["with_release_day"] += 1
        if any(d.get("kind") == "release_pl" for d in dates):
            stats["with_polish_premiere"] += 1
        if any(d.get("kind") in {"birth", "death"} and d.get("date") for d in dates):
            stats["with_person_day"] += 1
        if any(d.get("kind") in {"story", "event", "thematic", "holiday"} for d in dates):
            stats["with_story_or_event"] += 1
    return stats


def ensure_film_cache(ttids: list[str], cache: Cache, force: bool = False) -> None:
    missing = [tt for tt in ttids if force or tt not in cache.films]
    if not missing:
        return
    print(f"Fetching film data from Wikidata ({len(missing)} titles)…")
    for i, batch in enumerate(wikidata.chunks(missing, FILM_BATCH), 1):
        print(f"  film batch {i} ({len(batch)})")
        part = wikidata.fetch_film_data(batch)
        for tt, rec in part.items():
            if tmdb.api_key():
                rec = _enrich_with_tmdb(tt, rec)
            cache.films[tt] = rec
        cache.save()
        print(f"    matched {sum(1 for v in part.values() if v.get('qid'))}/{len(batch)}")
        time.sleep(1.0)


def _enrich_with_tmdb(tt: str, rec: dict) -> dict:
    """Optional TMDB fallback for releases and credits. Never required."""
    try:
        tmdb_rel = tmdb.release_dates(tt)
    except Exception as e:
        print(f"    TMDB release_dates {tt}: {e}")
        tmdb_rel = []
    if tmdb_rel:
        existing = {(
            (r.get("date") or {}).get("iso"),
            r.get("country_code") or r.get("country_qid") or r.get("place"),
        ) for r in rec.get("releases") or []}
        for r in tmdb_rel:
            key = ((r.get("date") or {}).get("iso"), r.get("country_code"))
            if key in existing:
                continue
            rec.setdefault("releases", []).append(r)
            existing.add(key)
    if not rec.get("credits_enriched") or not (rec.get("directors") or rec.get("cast")):
        try:
            creds = tmdb.credits(tt)
        except Exception as e:
            print(f"    TMDB credits {tt}: {e}")
            creds = None
        if creds:
            for field in ("directors", "writers", "composers", "cast"):
                if not rec.get(field) and creds.get(field):
                    rec[field] = creds[field]
            rec["credits_enriched"] = True
    return rec



def ensure_credits_when_list_has_none(titles: list[dict], cache: Cache, force: bool = False) -> None:
    """If the imported list has no directors/cast (Letterboxd, plain tt ids),
    fill credits from Wikidata for cache entries that were seeded without them.
    """
    need = []
    for t in titles:
        tt = t.get("id")
        if not tt:
            continue
        has_list_credits = bool(t.get("directors") or t.get("cast") or t.get("writers"))
        if has_list_credits and not force:
            continue
        rec = cache.films.get(tt) or {}
        if rec.get("credits_enriched") and (rec.get("cast") or rec.get("writers") or rec.get("directors")):
            continue
        if not rec.get("credits_enriched"):
            need.append(tt)
    # unique, stable
    seen, missing = set(), []
    for tt in need:
        if tt not in seen:
            seen.add(tt)
            missing.append(tt)
    if not missing:
        return
    print(f"Filling cast and crew from Wikidata ({len(missing)} titles)…")
    for i, batch in enumerate(wikidata.chunks(missing, FILM_BATCH), 1):
        print(f"  credits batch {i} ({len(batch)})")
        part = wikidata.fetch_film_data(batch)
        for tt, rec in part.items():
            prev = cache.films.get(tt) or {}
            # keep earlier releases/subjects if the new fetch is thinner, else replace
            merged = dict(prev)
            merged.update(rec)
            if not rec.get("releases") and prev.get("releases"):
                merged["releases"] = prev["releases"]
            if not rec.get("subjects") and prev.get("subjects"):
                merged["subjects"] = prev["subjects"]
            if tmdb.api_key():
                merged = _enrich_with_tmdb(tt, merged)
            cache.films[tt] = merged
        cache.save()
        time.sleep(1.0)


def collect_person_keys(titles: list[dict], cache: Cache) -> tuple[list[str], list[str]]:
    nconsts, qids = [], []
    seen_n, seen_q = set(), set()
    for t in titles:
        rec_f = cache.films.get(t["id"]) or {}
        for p in _merge_people(
            t.get("directors"), t.get("writers"), t.get("composers"), t.get("cast"),
            rec_f.get("directors"), rec_f.get("writers"), rec_f.get("composers"), rec_f.get("cast"),
        ):
            n = p.get("nconst")
            q = p.get("qid")
            if n and n not in seen_n and n not in cache.people:
                # also skip if cached under a different key with same nconst
                if cache.person_by_nconst(n) is None:
                    seen_n.add(n)
                    nconsts.append(n)
            elif q and not n and q not in seen_q and q not in cache.people:
                seen_q.add(q)
                qids.append(q)
    return nconsts, qids


def ensure_people_cache(nconsts: list[str], qids: list[str], cache: Cache) -> None:
    if nconsts:
        print(f"Fetching people dates from Wikidata ({len(nconsts)} nconst)…")
        for i, batch in enumerate(wikidata.chunks(nconsts, PEOPLE_BATCH), 1):
            print(f"  people batch {i} ({len(batch)})")
            part = wikidata.fetch_people(batch)
            for key, rec in part.items():
                cache.people[key] = rec
            for n in batch:
                if n not in cache.people:
                    cache.people[n] = {
                        "nconst": n, "qid": None, "name": None,
                        "birth": None, "death": None, "unmatched": True,
                    }
            cache.save()
            print(f"    matched {len(part)}/{len(batch)}")
            time.sleep(1.0)
    if qids:
        print(f"Fetching people dates from Wikidata ({len(qids)} Q-ids)…")
        for i, batch in enumerate(wikidata.chunks(qids, PEOPLE_BATCH), 1):
            print(f"  Q-id batch {i} ({len(batch)})")
            part = wikidata.fetch_people_by_qid(batch)
            for key, rec in part.items():
                cache.people[key] = rec
            for q in batch:
                if q not in cache.people:
                    cache.people[q] = {
                        "qid": q, "nconst": None, "name": None,
                        "birth": None, "death": None, "unmatched": True,
                    }
            cache.save()
            print(f"    matched {len(part)}/{len(batch)}")
            time.sleep(1.0)



def resolve_from_film_cache(cache: Cache, title: str, year: int | None) -> str | None:
    """Match a title+year against films already in the shared cache (no network)."""
    cached = cache.resolve_title(title, year)
    if cached:
        return cached
    want = " ".join((title or "").lower().split())
    if not want:
        return None
    hits = []
    for tt, rec in cache.films.items():
        labels = [
            rec.get("label_en"), rec.get("label_pl"),
            rec.get("original_title"), rec.get("title"),
        ]
        names = {" ".join((x or "").lower().split()) for x in labels if x}
        if want not in names:
            continue
        years = set()
        for r in rec.get("releases") or []:
            d = r.get("date") or {}
            if d.get("year"):
                years.add(int(d["year"]))
        if year is None or not years or int(year) in years:
            hits.append(tt)
    return hits[0] if len(hits) == 1 or (hits and year is not None) else (hits[0] if hits else None)


def resolve_unresolved(titles: list[dict], cache: Cache) -> list[dict]:
    """Fill missing IMDb ids via Wikidata, then optional TMDB."""
    out = []
    for t in titles:
        if t.get("id"):
            cache.remember_title(t.get("title") or "", t.get("year"), t["id"])
            out.append(t)
            continue
        title, year = t.get("title") or "", t.get("year")
        cached = resolve_from_film_cache(cache, title, year)
        if cached:
            t = dict(t)
            t["id"] = cached
            t["resolved_via"] = "cache"
            cache.remember_title(title, year, cached)
            out.append(t)
            print(f"  {title} ({year or '?'}) → {cached} (cache)")
            continue
        print(f"  Looking up on Wikidata: {title} ({year or '?'})…")
        try:
            hits = wikidata.resolve_title_year(title, year)
        except Exception as e:
            print(f"    SPARQL error: {e}")
            hits = []
        time.sleep(0.8)
        tt = hits[0]["id"] if hits else None
        via = "wikidata" if tt else None
        if not tt and tmdb.api_key():
            print("    not in Wikidata, trying TMDB…")
            try:
                tt = tmdb.resolve_title_year(title, year)
            except Exception as e:
                print(f"    TMDB error: {e}")
                tt = None
            via = "tmdb" if tt else via
        if not tt:
            print(f"    No IMDb id found for: {title} ({year or '?'})")
            out.append(t)
            continue
        t = dict(t)
        t["id"] = tt
        t["resolved_via"] = via
        cache.remember_title(title, year, tt)
        cache.save()
        print(f"    → {tt} ({via})")
        out.append(t)
        time.sleep(0.4)
    return out


def load_list_titles(name: str) -> list[dict]:
    path = paths.list_titles_path(name)
    if not path.exists():
        raise FileNotFoundError(f"No list {name!r}: {path} was not found. First: fftd.py import FILE --list {name}")
    data = json.loads(path.read_text())
    if isinstance(data, dict):
        return data.get("titles") or []
    return data


def load_list_source(name: str) -> dict:
    path = paths.list_source_path(name)
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text())
    except (OSError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def _previous_dates_meta(name: str) -> dict:
    path = paths.list_dates_path(name)
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text())
    except (OSError, json.JSONDecodeError):
        return {}
    if isinstance(data, dict):
        meta = data.get("meta") or {}
        return meta if isinstance(meta, dict) else {}
    return {}


def save_list_titles(name: str, titles: list[dict], source: dict | None = None) -> Path:
    d = paths.list_dir(name)
    d.mkdir(parents=True, exist_ok=True)
    payload = {
        "meta": {
            "list": name,
            "title_count": len(titles),
            "imported_at": date.today().isoformat(),
        },
        "titles": titles,
    }
    if source:
        payload["meta"]["source"] = source
        paths.list_source_path(name).write_text(json.dumps(source, ensure_ascii=False, indent=2) + "\n")
    path = paths.list_titles_path(name)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    return path


def write_dates(name: str, records: list[dict], meta_extra: dict | None = None) -> Path:
    stats = coverage_stats(records)
    meta = {
        "list": name,
        "title_count": len(records),
        "coverage": stats,
        "built_at": date.today().isoformat(),
    }
    source = load_list_source(name)
    prev = _previous_dates_meta(name)
    url = (source.get("url") or prev.get("source_watchlist") or "").strip()
    list_id = source.get("list_id") or prev.get("list_id")
    if url:
        meta.setdefault("source_watchlist", url)
    if list_id:
        meta.setdefault("list_id", list_id)
    if meta_extra:
        meta.update(meta_extra)
    stats_people = meta_extra.get("coverage_people") if meta_extra else None
    if stats_people:
        stats.update(stats_people)
        meta["coverage"] = stats
    out = {"meta": meta, "titles": records}
    text = json.dumps(out, ensure_ascii=False, indent=2) + "\n"
    path = paths.list_dates_path(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


def build_list(name: str, force: bool = False, cache: Cache | None = None) -> dict:
    cache = cache or Cache()
    titles = load_list_titles(name)
    unresolved = [t for t in titles if not t.get("id")]
    if unresolved:
        print(f"Resolving {len(unresolved)} titles with no IMDb id…")
        titles = resolve_unresolved(titles, cache)
        save_list_titles(name, titles)
    skipped = [t for t in titles if not t.get("id")]
    usable = [t for t in titles if t.get("id")]
    if skipped:
        print(f"Skipping {len(skipped)} titles with no tt id.")
    ttids = [t["id"] for t in usable]
    ensure_film_cache(ttids, cache, force=force)
    ensure_credits_when_list_has_none(usable, cache)
    nconsts, qids = collect_person_keys(usable, cache)
    ensure_people_cache(nconsts, qids, cache)

    story_ov = load_story_overrides()
    rel_ov = load_release_overrides()
    calendar = load_calendar()
    looked, matched = set(), set()
    records = []
    for t in usable:
        rec_f = cache.films.get(t["id"]) or {}
        records.append(build_one_record(
            t, rec_f, cache.people, looked, matched,
            story_overrides=story_ov,
            release_overrides=rel_ov,
            calendar=calendar,
        ))
    extra = {"coverage_people": {"people_looked_up": len(looked), "people_matched": len(matched)}}
    path = write_dates(name, records, extra)
    stats = coverage_stats(records)
    stats["people_looked_up"] = len(looked)
    stats["people_matched"] = len(matched)
    print(f"Saved {path} ({len(records)} titles)")
    for k, v in stats.items():
        print(f"  {k}: {v}")
    return {"path": str(path), "records": records, "stats": stats}
