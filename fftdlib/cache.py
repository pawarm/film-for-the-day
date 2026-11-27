#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Shared on-disk cache keyed by IMDb title id and person id."""
from __future__ import annotations

import json
from pathlib import Path

from . import paths


class Cache:
    def __init__(self, root: Path | None = None):
        self.root = Path(root) if root else paths.CACHE
        self.films_path = self.root / "films.json"
        self.people_path = self.root / "people.json"
        self.resolve_path = self.root / "resolve.json"
        self.root.mkdir(parents=True, exist_ok=True)
        self.films: dict = self._load(self.films_path)
        self.people: dict = self._load(self.people_path)
        self.resolve: dict = self._load(self.resolve_path)

    @staticmethod
    def _load(path: Path) -> dict:
        if not path.exists():
            return {}
        return json.loads(path.read_text())

    def save(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)
        self.films_path.write_text(json.dumps(self.films, ensure_ascii=False, indent=2) + "\n")
        self.people_path.write_text(json.dumps(self.people, ensure_ascii=False, indent=2) + "\n")
        self.resolve_path.write_text(json.dumps(self.resolve, ensure_ascii=False, indent=2) + "\n")

    def get_film(self, tt: str) -> dict | None:
        return self.films.get(tt)

    def set_film(self, tt: str, rec: dict, flush: bool = False) -> None:
        self.films[tt] = rec
        if flush:
            self.save()

    def get_person(self, key: str) -> dict | None:
        return self.people.get(key)

    def set_person(self, key: str, rec: dict, flush: bool = False) -> None:
        self.people[key] = rec
        if flush:
            self.save()

    def person_by_nconst(self, nconst: str) -> dict | None:
        if nconst in self.people:
            return self.people[nconst]
        for rec in self.people.values():
            if rec.get("nconst") == nconst:
                return rec
        return None

    def resolve_title(self, title: str, year: int | None) -> str | None:
        key = self._resolve_key(title, year)
        return self.resolve.get(key)

    def remember_title(self, title: str, year: int | None, tt: str, flush: bool = False) -> None:
        self.resolve[self._resolve_key(title, year)] = tt
        if year is not None:
            # also store without year as a weak hint only if unique later
            pass
        if flush:
            self.save()

    @staticmethod
    def _resolve_key(title: str, year: int | None) -> str:
        t = " ".join((title or "").lower().split())
        return f"{t}|{year}" if year else t
