#!/usr/bin/env python3
# -*- coding: utf-8 -*-
from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import pick  # noqa: E402
from fftdlib import paths  # noqa: E402
from fftdlib.cli import cmd_import, cmd_refresh  # noqa: E402
from fftdlib.paths import dates_path_for, list_dates_path  # noqa: E402


def _title(tid, name, dates):
    return {"id": tid, "title": name, "dates": dates}


class DatesPathTests(unittest.TestCase):
    def test_default_and_watchlist_are_the_same_file(self):
        a = dates_path_for(None)
        b = dates_path_for("watchlist")
        self.assertEqual(a, b)
        self.assertEqual(a, list_dates_path("watchlist"))

    def test_named_list_stays_in_lists_dir(self):
        p = dates_path_for("sample")
        self.assertEqual(p, list_dates_path("sample"))
        self.assertNotEqual(p, list_dates_path("watchlist"))


class AnniversaryTests(unittest.TestCase):
    def test_new_year_near_miss_uses_the_occurrence_year(self):
        item = {
            "date": "01-01",
            "year": 1990,
            "kind": "premiere",
            "description": "World premiere 1 January 1990",
        }
        res = pick.collect([_title("tt1", "X", [item])], date(2026, 12, 31))
        self.assertTrue(res)
        self.assertIn("37th anniversary", res[0]["reasons"][0]["text"])

        item = {
            "date": "12-31",
            "year": 1990,
            "kind": "premiere",
            "description": "World premiere 31 December 1990",
        }
        res = pick.collect([_title("tt1", "X", [item])], date(2027, 1, 1))
        self.assertIn("36th anniversary", res[0]["reasons"][0]["text"])

    def test_round_anniversary_bonus_across_new_year(self):
        item = {"date": "01-01", "year": 1977, "kind": "premiere", "description": "P"}
        # 50th is 2027-01-01; scored from 2026-12-31 as "tomorrow"
        self.assertAlmostEqual(pick.score_item(item, date(2026, 12, 31), 1), 42.75)
        same_year = {"date": "12-31", "year": 1976, "kind": "premiere"}
        self.assertAlmostEqual(pick.score_item(same_year, date(2026, 12, 30), 1), 42.75)


class SameDayScoreTests(unittest.TestCase):
    def test_duplicate_release_kinds_do_not_stack(self):
        zoo = _title("a", "Zoo", [
            {"date": "11-26", "year": 2025, "kind": k, "description": k}
            for k in ("release_pl", "release_us", "release_imdb")
        ])
        casa = _title("b", "Casa", [
            {
                "date": "11-26",
                "year": 1942,
                "kind": "premiere",
                "description": "World premiere (New York City) 26 November 1942",
            }
        ])
        res = pick.collect([zoo, casa], date(2026, 11, 26))
        self.assertEqual([r["title"] for r in res], ["Casa", "Zoo"])
        # Three copies of the 1st-anniversary PL/US/IMDb day used to beat an 84th
        # world premiere; after grouping, premiere 55 > single-day 50.
        self.assertAlmostEqual(res[0]["score"], 55.0)
        self.assertAlmostEqual(res[1]["score"], 50.0)
        self.assertEqual(len(res[1]["reasons"]), 3)

    def test_curated_and_calendar_same_day_do_not_stack(self):
        elf = _title("e", "Elf", [
            {"date": "12-24", "kind": "story", "description": "Christmas Eve in NYC", "confidence": "high"},
            {"date": "12-24", "kind": "holiday", "description": "Christmas Eve", "confidence": "medium"},
        ])
        res = pick.collect([elf], date(2026, 12, 24))
        self.assertAlmostEqual(res[0]["score"], 58.0)
        self.assertEqual(len(res[0]["reasons"]), 2)

    def test_distinct_days_still_combine(self):
        t = _title("t", "T", [
            {"date": "12-24", "year": 2000, "kind": "story", "description": "Christmas Eve"},
            {"date": "12-25", "year": 2000, "kind": "story", "description": "Christmas"},
        ])
        res = pick.collect([t], date(2026, 12, 24))
        # exact 58 + 30% of tomorrow's 58 * 0.45
        self.assertAlmostEqual(res[0]["score"], 58.0 + 0.3 * (58.0 * 0.45))


class WriteDatesTests(unittest.TestCase):
    def test_watchlist_dates_stay_in_lists_dir(self):
        from fftdlib.build import write_dates

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            lists = tmp_path / "lists"
            with patch.object(paths, "LISTS", lists):
                path = write_dates("watchlist", [{"id": "tt1", "title": "X", "dates": []}])
            self.assertEqual(path, lists / "watchlist" / "dates.json")
            self.assertTrue(path.exists())
            self.assertFalse((tmp_path / "watchlist_dates.json").exists())

    def test_does_not_hardcode_a_watchlist_url(self):
        from fftdlib.build import write_dates

        with tempfile.TemporaryDirectory() as tmp:
            lists = Path(tmp) / "lists"
            with patch.object(paths, "LISTS", lists):
                path = write_dates("watchlist", [{"id": "tt1", "title": "X", "dates": []}])
            meta = json.loads(path.read_text())["meta"]
            self.assertNotIn("source_watchlist", meta)
            self.assertNotIn("list_id", meta)

    def test_copies_url_from_source_json(self):
        from fftdlib.build import write_dates

        with tempfile.TemporaryDirectory() as tmp:
            lists = Path(tmp) / "lists"
            src_dir = lists / "watchlist"
            src_dir.mkdir(parents=True)
            (src_dir / "source.json").write_text(json.dumps({
                "kind": "imdb_watchlist",
                "url": "https://www.imdb.com/user/urXXXXXXXX/watchlist/",
                "list_id": "lsXXXXXXXX",
            }))
            with patch.object(paths, "LISTS", lists):
                path = write_dates("watchlist", [{"id": "tt1", "title": "X", "dates": []}])
            meta = json.loads(path.read_text())["meta"]
            self.assertEqual(
                meta["source_watchlist"],
                "https://www.imdb.com/user/urXXXXXXXX/watchlist/",
            )
            self.assertEqual(meta["list_id"], "lsXXXXXXXX")

    def test_copies_url_from_previous_dates_meta(self):
        from fftdlib.build import write_dates

        with tempfile.TemporaryDirectory() as tmp:
            lists = Path(tmp) / "lists"
            dest = lists / "watchlist"
            dest.mkdir(parents=True)
            (dest / "dates.json").write_text(json.dumps({
                "meta": {
                    "source_watchlist": "https://www.imdb.com/list/lsXXXXXXXX/",
                    "list_id": "lsXXXXXXXX",
                },
                "titles": [],
            }))
            with patch.object(paths, "LISTS", lists):
                path = write_dates("watchlist", [{"id": "tt1", "title": "X", "dates": []}])
            meta = json.loads(path.read_text())["meta"]
            self.assertEqual(meta["source_watchlist"], "https://www.imdb.com/list/lsXXXXXXXX/")
            self.assertEqual(meta["list_id"], "lsXXXXXXXX")


class ImportEmptyTests(unittest.TestCase):
    def test_empty_file_is_not_saved(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "garbage.csv"
            src.write_text("foo,bar\n1,2\n", encoding="utf-8")
            lists = tmp_path / "lists"
            dest = lists / "probe" / "titles.json"
            dest.parent.mkdir(parents=True)
            dest.write_text('{"titles": [{"id": "tt1", "title": "Keep me"}]}\n')
            with patch.object(paths, "LISTS", lists), \
                 patch("sys.stdout", io.StringIO()), \
                 patch("sys.stderr", io.StringIO()):
                rc = cmd_import([str(src), "--list", "probe"])
            self.assertEqual(rc, 1)
            saved = json.loads(dest.read_text())
            self.assertEqual(saved["titles"][0]["id"], "tt1")

    def test_force_allows_empty_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "garbage.csv"
            src.write_text("foo,bar\n1,2\n", encoding="utf-8")
            lists = tmp_path / "lists"
            with patch.object(paths, "LISTS", lists), \
                 patch("sys.stdout", io.StringIO()), \
                 patch("sys.stderr", io.StringIO()):
                rc = cmd_import([str(src), "--list", "probe", "--force"])
            self.assertEqual(rc, 0)
            saved = json.loads((lists / "probe" / "titles.json").read_text())
            self.assertEqual(saved["titles"], [])


class RefreshPipelineTests(unittest.TestCase):
    def test_refresh_writes_titles_then_builds(self):
        import refresh as refresh_mod

        live = [
            {"id": "tt1", "title": "Keep", "year": 2000},
            {"id": "tt2", "title": "New", "year": 2024},
        ]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            lists = tmp_path / "lists"
            titles_dir = lists / "watchlist"
            titles_dir.mkdir(parents=True)
            (titles_dir / "titles.json").write_text(json.dumps({
                "titles": [
                    {"id": "tt1", "title": "Keep", "year": 2000},
                    {"id": "tt3", "title": "Gone", "year": 1999},
                ]
            }))
            built = {}

            def fake_build(name, force=False):
                built["name"] = name
                built["titles"] = json.loads((lists / "watchlist" / "titles.json").read_text())["titles"]
                return {
                    "path": str(lists / "watchlist" / "dates.json"),
                    "records": [{"id": t["id"], "title": t["title"], "year": t.get("year")} for t in built["titles"]],
                    "stats": {"titles": len(built["titles"])},
                }

            with patch.object(paths, "LISTS", lists), \
                 patch.object(refresh_mod, "fetch_watchlist",
                              return_value=(live, {"method": "stub", "transport": "stub", "list_id": "ls1"}, [])), \
                 patch.object(refresh_mod, "format_attempts", return_value="(stub)"), \
                 patch.object(refresh_mod, "build_list", side_effect=fake_build), \
                 patch.object(refresh_mod, "_existing_meta", return_value={}), \
                 patch("sys.stdout", io.StringIO()):
                summary = refresh_mod.refresh("https://www.imdb.com/list/ls1/")

            self.assertEqual(built["name"], "watchlist")
            self.assertEqual([t["id"] for t in built["titles"]], ["tt1", "tt2"])
            self.assertEqual(summary["added"], ["tt2"])
            self.assertEqual(summary["removed"], ["tt3"])
            self.assertEqual(summary["total"], 2)

    def test_refresh_without_url_uses_source_json(self):
        import refresh as refresh_mod

        with tempfile.TemporaryDirectory() as tmp:
            lists = Path(tmp) / "lists"
            src_dir = lists / "watchlist"
            src_dir.mkdir(parents=True)
            (src_dir / "source.json").write_text(json.dumps({
                "url": "https://www.imdb.com/list/ls1/",
            }))
            captured = {}

            def fake_fetch(url, hints=None):
                captured["url"] = url
                return ([{"id": "tt1", "title": "Keep"}], {"method": "stub", "list_id": "ls1"}, [])

            with patch.object(paths, "LISTS", lists), \
                 patch.object(refresh_mod, "fetch_watchlist", side_effect=fake_fetch), \
                 patch.object(refresh_mod, "format_attempts", return_value="(stub)"), \
                 patch.object(refresh_mod, "build_list",
                              return_value={"path": str(src_dir / "dates.json"),
                                            "records": [], "stats": {"titles": 1}}), \
                 patch("sys.stdout", io.StringIO()):
                refresh_mod.refresh()
            self.assertEqual(captured["url"], "https://www.imdb.com/list/ls1/")


class RefreshUrlTests(unittest.TestCase):
    def test_watchlist_source_url_reads_source_json(self):
        import refresh as refresh_mod

        with tempfile.TemporaryDirectory() as tmp:
            lists = Path(tmp) / "lists"
            src_dir = lists / "watchlist"
            src_dir.mkdir(parents=True)
            (src_dir / "source.json").write_text(json.dumps({
                "url": "https://www.imdb.com/user/urXXXXXXXX/watchlist/",
            }))
            with patch.object(paths, "LISTS", lists):
                self.assertEqual(
                    refresh_mod.watchlist_source_url(),
                    "https://www.imdb.com/user/urXXXXXXXX/watchlist/",
                )

    def test_watchlist_source_url_missing_is_none(self):
        import refresh as refresh_mod

        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(paths, "LISTS", Path(tmp) / "lists"):
                self.assertIsNone(refresh_mod.watchlist_source_url())

    def test_parse_imdb_url_requires_a_url(self):
        from imdb_fetch import parse_imdb_url

        with self.assertRaises(ValueError):
            parse_imdb_url("")

    def test_cmd_refresh_without_url_or_source_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(paths, "LISTS", Path(tmp) / "lists"), \
                 patch("sys.stderr", io.StringIO()) as err:
                rc = cmd_refresh([])
            self.assertEqual(rc, 2)
            self.assertIn("source.json", err.getvalue())


if __name__ == "__main__":
    unittest.main()
