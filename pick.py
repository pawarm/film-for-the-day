#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pick a watchlist title for a given date, ranked by date connections.

Usage:
  python pick.py                 # today (Europe/Warsaw)
  python pick.py 2026-11-18
  python pick.py --date 2026-11-18 --top 8
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from fftdlib.paths import dates_path_for

MONTHS = {
    1: "January", 2: "February", 3: "March", 4: "April",
    5: "May", 6: "June", 7: "July", 8: "August",
    9: "September", 10: "October", 11: "November", 12: "December",
}
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

# Task: 5/10/25/50 are the strong rounds. Also honour 75/100.
STRONG_ROUNDS = {5, 10, 25, 50, 75, 100}
# milder extras, used only as a small bonus
SOFT_ROUNDS = {20, 30, 40, 60, 80, 150, 200}

KIND_BASE = {
    "premiere": 55,
    "release_pl": 50,
    "release_us": 42,
    "release_imdb": 40,
    "birth": 0,   # filled with role
    "death": 0,
    "story": 58,
    "event": 58,
    "thematic": 32,
    "holiday": 50,
}

ROLE_BIRTH = {"director": 48, "writer": 36, "composer": 34, "cast": 22, None: 20}
ROLE_DEATH = {"director": 52, "writer": 38, "composer": 36, "cast": 24, None: 22}

CONF_MULT = {"high": 1.0, "medium": 0.75, "low": 0.5}


def fmt_dmy(day, month, year=None):
    s = f"{int(day)} {MONTHS[int(month)]}"
    if year is not None:
        s += f" {int(year)}"
    return s


def ordinal(n):
    """e.g. 1 -> '1st', 22 -> '22nd', 37 -> '37th'."""
    n = int(n)
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def thanksgiving_date(year):
    """US Thanksgiving: 4th Thursday of November."""
    # weekday: Mon=0 ... Sun=6; Thursday=3
    d = date(year, 11, 1)
    # first Thursday
    offset = (3 - d.weekday()) % 7
    return date(year, 11, 1 + offset + 21)


def midsummer_eve_sweden(year):
    """Swedish Midsummer Eve: Friday between June 19 and June 25 inclusive."""
    for day in range(19, 26):
        d = date(year, 6, day)
        if d.weekday() == 4:
            return d
    return date(year, 6, 20)


def easter_date(year):
    """Gregorian (Western) Easter — Meeus/Jones/Butcher."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month, day = divmod(h + l - 7 * m + 114, 31)
    return date(year, month, day + 1)


def holiday_on(name, year):
    if name == "thanksgiving":
        return thanksgiving_date(year)
    if name == "midsummer_eve":
        return midsummer_eve_sweden(year)
    if name == "easter":
        return easter_date(year)
    if name == "christmas":
        return date(year, 12, 25)
    if name == "christmas_eve":
        return date(year, 12, 24)
    if name == "new_year":
        return date(year, 1, 1)
    if name == "new_year_eve":
        return date(year, 12, 31)
    if name == "halloween":
        return date(year, 10, 31)
    if name == "monday":
        return None  # handled specially
    return None


def parse_mmdd(s):
    if not s:
        return None, None
    m, d = s.split("-")
    return int(m), int(d)


def years_since(then_year, then_month, then_day, on: date):
    return anniversary_age(then_year, then_month, then_day, on)


def anniversary_age(then_year, then_month, then_day, occ: date):
    """Full years from the original date to the occurrence we are scoring."""
    if then_year is None or not then_month or not then_day:
        return None
    try:
        then = date(int(then_year), int(then_month), int(then_day))
    except ValueError:
        return None
    if then > occ:
        return None
    return occ.year - then.year


def reason_text(item, on: date, delta: int) -> str:
    """Human-readable reason, including anniversary age when applicable."""
    month, day = parse_mmdd(item.get("date"))
    year = item.get("year")
    kind = item.get("kind")
    person = item.get("person")
    desc = item.get("description") or ""

    when = None
    if month and day:
        when = fmt_dmy(day, month, year)

    # Age is measured on the occurrence we matched (on + delta), not on.year,
    # so a 1 January date scored on 31 December is next year's anniversary.
    occ = on + timedelta(days=delta)
    age = anniversary_age(year, month, day, occ) if month and day else None

    near = ""
    if delta != 0:
        if delta == -1:
            near = " (yesterday)"
        elif delta == 1:
            near = " (tomorrow)"
        elif delta < 0:
            near = f" ({abs(delta)} days ago)"
        else:
            near = f" (in {delta} days)"

    if kind == "birth" and person and when:
        if age and age > 0:
            return f"{person}: {ordinal(age)} birthday ({when}){near}"
        return f"Birthday: {person} ({when}){near}"
    if kind == "death" and person and when:
        if age and age > 0:
            return f"{person}: {ordinal(age)} anniversary of their death ({when}){near}"
        return f"Anniversary of the death of {person} ({when}){near}"

    if kind in {"premiere", "release_pl", "release_us", "release_imdb"} and when:
        # Prefer the stored wording when it is more precise
        # (e.g. city premiere vs. national release).
        if desc:
            label = desc.rstrip(".")
            if age == 0:
                return f"{label} — today{near}"
            if age and age > 0:
                return f"{label} – {ordinal(age)} anniversary{near}"
            return label + near
        label = {
            "premiere": "World premiere",
            "release_pl": "Polish premiere",
            "release_us": "US premiere",
            "release_imdb": "Premiere (IMDb date)",
        }[kind]
        if age == 0:
            return f"{label} today, {when}{near}"
        if age and age > 0:
            return f"{label} {when} – {ordinal(age)} anniversary{near}"
        return f"{label} {when}{near}"

    # story / event / thematic / holiday
    extra = ""
    if age and age > 0 and year:
        extra = f" – {ordinal(age)} anniversary"
    text = desc if desc else (when or "")
    if extra and "anniversary" not in text.lower():
        text = text.rstrip(".") + extra
    return text + near


def score_item(item, on: date, delta: int) -> float:
    kind = item.get("kind")
    role = item.get("role")
    conf = CONF_MULT.get(item.get("confidence") or "high", 1.0)
    month, day = parse_mmdd(item.get("date"))
    year = item.get("year")

    if kind == "birth":
        base = ROLE_BIRTH.get(role, 20)
    elif kind == "death":
        base = ROLE_DEATH.get(role, 22)
    else:
        base = KIND_BASE.get(kind, 20)

    bonus = 0
    occ = on + timedelta(days=delta)
    age = anniversary_age(year, month, day, occ) if month and day else None
    if month and day and year is not None:
        if age == 0 and kind in {"premiere", "release_pl", "release_us", "release_imdb"}:
            bonus += 25  # premieres today
        if age in STRONG_ROUNDS:
            # especially strong for releases, still nice for births/deaths/events
            if kind in {"premiere", "release_pl", "release_us", "release_imdb"}:
                bonus += 40 if age in {25, 50, 75, 100} else 30
            else:
                bonus += 18
        elif age in SOFT_ROUNDS:
            bonus += 8

    score = (base + bonus) * conf
    if delta == 0:
        return score
    # near miss decay
    decay = {1: 0.45, 2: 0.25}.get(abs(delta), 0.1)
    return score * decay


def expand_holiday_dates(item, on: date):
    """Return (mm-dd, year or None) for a holiday item this season, or None."""
    name = item.get("holiday_name")
    if not name:
        return item.get("date"), item.get("year")
    if name == "monday":
        if on.weekday() == 0:
            return f"{on.month:02d}-{on.day:02d}", on.year
        # near miss: not applied to weekdays (too noisy)
        return None, None
    # check this year and also the occurrence in adjacent years for ±2 around year boundary
    for y in (on.year - 1, on.year, on.year + 1):
        d = holiday_on(name, y)
        if d is None:
            continue
        if abs((d - on).days) <= 2:
            return f"{d.month:02d}-{d.day:02d}", d.year
    return None, None


def collect(titles, on: date, near=2):
    results = []  # one entry per title
    for t in titles:
        reasons = []
        for item in t.get("dates") or []:
            if item.get("holiday_name"):
                mm, yr = expand_holiday_dates(item, on)
                if not mm:
                    continue
                item = dict(item)
                item["date"] = mm
                if yr is not None:
                    item["year"] = yr
            month, day = parse_mmdd(item.get("date"))
            if not month or not day:
                continue
            try:
                occ = date(on.year, month, day)
            except ValueError:
                continue
            # also consider previous/next year occurrence for dates around New Year
            candidates = [occ]
            try:
                candidates.append(date(on.year - 1, month, day))
                candidates.append(date(on.year + 1, month, day))
            except ValueError:
                pass
            best_delta = None
            for c in candidates:
                delta = (c - on).days
                if abs(delta) <= near:
                    if best_delta is None or abs(delta) < abs(best_delta):
                        best_delta = delta
            if best_delta is None:
                continue
            sc = score_item(item, on, best_delta)
            text = reason_text(item, on, best_delta)
            reasons.append({
                "score": sc,
                "delta": best_delta,
                "kind": item.get("kind"),
                "role": item.get("role"),
                "person": item.get("person"),
                "confidence": item.get("confidence") or "high",
                "text": text,
                "date": item.get("date"),
                "year": item.get("year"),
            })
        if not reasons:
            continue
        reasons.sort(key=lambda r: -r["score"])
        total = total_score(reasons)
        exact = [r for r in reasons if r["delta"] == 0]
        results.append({
            "title": t["title"],
            "title_pl": t.get("title_pl") or t["title"],
            "year": t.get("year"),
            "id": t["id"],
            "type": t.get("type"),
            "imdb_rating": t.get("imdb_rating"),
            "directors": t.get("directors") or [],
            "score": total,
            "reasons": reasons,
            "has_exact": bool(exact),
        })
    results.sort(key=lambda r: (-int(r["has_exact"]), -r["score"], -(r.get("imdb_rating") or 0)))
    return results


def total_score(reasons: list[dict]) -> float:
    """Best reason per calendar day, then best + 30% of the other day-bests.

    Premiere / US / IMDb copies of the same day, or a curated holiday plus a
    calendar hit, must not stack. Distinct days (e.g. 24 and 25 December)
    still combine.
    """
    best_by_day: dict = {}
    for r in reasons:
        key = (r.get("date"), r.get("delta"))
        sc = r["score"]
        if key not in best_by_day or sc > best_by_day[key]:
            best_by_day[key] = sc
    scores = sorted(best_by_day.values(), reverse=True)
    if not scores:
        return 0.0
    return scores[0] + 0.3 * sum(scores[1:])


def type_label(t):
    return {
        "movie": "movie",
        "tvSeries": "series",
        "tvMiniSeries": "miniseries",
        "tvSpecial": "special",
    }.get(t, t)


def format_report(results, on: date, top=8, data_meta=None):
    wd = WEEKDAYS[on.weekday()]
    lines = []
    lines.append(f"Suggestions for {wd}, {fmt_dmy(on.day, on.month, on.year)}")
    lines.append("")
    exact = [r for r in results if r["has_exact"]]
    near_only = [r for r in results if not r["has_exact"]]

    def emit(block, n, header):
        if not block:
            lines.append(header + " — none.")
            lines.append("")
            return
        lines.append(header)
        for i, r in enumerate(block[:n], 1):
            shown = r["title"] or r["title_pl"]
            year = f" ({r['year']})" if r.get("year") else ""
            typ = type_label(r.get("type"))
            rating = f", IMDb {r['imdb_rating']}" if r.get("imdb_rating") is not None else ""
            lines.append(f"{i}. {shown}{year} — {typ}{rating}")
            # reasons: exact first, then near; cap at 4
            exact_rs = [x for x in r["reasons"] if x["delta"] == 0]
            near_rs = [x for x in r["reasons"] if x["delta"] != 0]
            shown_rs = exact_rs + near_rs
            for rs in shown_rs[:4]:
                mark = "•" if rs["delta"] == 0 else "◦"
                lines.append(f"   {mark} {rs['text']}")
            lines.append("")

    emit(exact, top, "Exact matches for this day:")
    emit(near_only, max(3, top // 2), "Nearby dates (±2 days):")

    if data_meta:
        cov = data_meta.get("coverage") or {}
        lines.append(
            "Data coverage: "
            f"{cov.get('titles', '?')} titles on the list, "
            f"{cov.get('with_any_date', '?')} with at least one date, "
            f"{cov.get('with_release_day', '?')} with a month-and-day premiere, "
            f"{cov.get('with_person_day', '?')} with a director or lead birth or death date, "
            f"{cov.get('with_story_or_event', '?')} with a story, historical, or themed date, "
            f"{cov.get('with_polish_premiere', '?')} with a Polish premiere in Wikidata."
        )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Pick a film from a list for a given date.")
    p.add_argument("date", nargs="?", help="YYYY-MM-DD (default: today)")
    p.add_argument("--date", dest="date_opt", help="YYYY-MM-DD")
    p.add_argument("--top", type=int, default=8, help="How many entries to show (default 8)")
    p.add_argument("--json", action="store_true", help="Print raw JSON instead of text")
    p.add_argument("--data", default=None, help="Path to a dates.json file")
    p.add_argument("--list", dest="list_name", default=None,
                   help="List name (directory lists/<name>/dates.json); default watchlist")
    args = p.parse_args(argv)
    if not args.data:
        args.data = str(dates_path_for(args.list_name))
    data_path = Path(args.data)
    if not data_path.exists():
        name = args.list_name or "watchlist"
        print(
            f"No built date set for list {name!r} ({data_path}).\n"
            f"First: python3 fftd.py import FILE --list {name}\n"
            f"then:  python3 fftd.py build --list {name}",
            file=sys.stderr,
        )
        return 1
    raw = args.date_opt or args.date
    if raw:
        on = datetime.strptime(raw, "%Y-%m-%d").date()
    else:
        on = date.today()

    payload = json.loads(data_path.read_text())
    titles = payload["titles"] if isinstance(payload, dict) and "titles" in payload else payload
    meta = payload.get("meta") if isinstance(payload, dict) else None
    results = collect(titles, on, near=2)
    if args.json:
        out = []
        for r in results[: args.top]:
            out.append({
                "title": r["title"],
                "title_pl": r["title_pl"],
                "year": r["year"],
                "id": r["id"],
                "type": r["type"],
                "imdb_rating": r["imdb_rating"],
                "score": round(r["score"], 2),
                "has_exact": r["has_exact"],
                "reasons": [
                    {k: v for k, v in rs.items() if k != "score"} | {"score": round(rs["score"], 2)}
                    for rs in r["reasons"]
                ],
            })
        print(json.dumps({"date": on.isoformat(), "results": out}, ensure_ascii=False, indent=2))
    else:
        print(format_report(results, on, top=args.top, data_meta=meta))
    return 0


if __name__ == "__main__":
    sys.exit(main())
