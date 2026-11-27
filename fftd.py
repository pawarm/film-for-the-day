#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Film for the Day — shared entry point.

Usage:
  python3 fftd.py import FILE --list NAME [--force]
  python3 fftd.py build --list NAME
  python3 fftd.py pick [YYYY-MM-DD] --list NAME [--top N] [--json]
  python3 fftd.py refresh [IMDb watchlist or list URL]
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fftdlib.cli import USAGE, cmd_build, cmd_import, cmd_pick, cmd_refresh


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(USAGE)
        return 0
    cmd, rest = argv[0], argv[1:]
    if cmd == "import":
        return cmd_import(rest)
    if cmd == "build":
        return cmd_build(rest)
    if cmd == "pick":
        return cmd_pick(rest)
    if cmd == "refresh":
        return cmd_refresh(rest)
    print(f"Unknown command: {cmd}\n", file=sys.stderr)
    print(USAGE)
    return 2


if __name__ == "__main__":
    sys.exit(main())
