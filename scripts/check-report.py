#!/usr/bin/env python3
"""Structural checks for the static HTML report (no external dependencies)."""
from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPORT = ROOT / "docs" / "relatorio-tecnico.html"
EXPECTED_FEATURES = 33


class Collector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: list[str] = []
        self.hrefs: list[str] = []
        self.images: list[str] = []
        self.title = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if values.get("id"):
            self.ids.append(values["id"] or "")
        if tag == "a" and values.get("href"):
            self.hrefs.append(values["href"] or "")
        if tag == "img" and values.get("src"):
            self.images.append(values["src"] or "")


def main() -> int:
    if not REPORT.exists():
        print(f"FAIL missing report: {REPORT}")
        return 1
    text = REPORT.read_text(encoding="utf-8")
    parser = Collector()
    parser.feed(text)

    failures: list[str] = []
    feature_count = len(re.findall(r'<tr class="feature-row"', text))
    if feature_count != EXPECTED_FEATURES:
        failures.append(f"feature rows: expected {EXPECTED_FEATURES}, found {feature_count}")
    if len(parser.ids) != len(set(parser.ids)):
        failures.append("duplicate id attributes")
    missing_anchors = [
        href for href in parser.hrefs
        if href.startswith("#") and href[1:] not in parser.ids
    ]
    if missing_anchors:
        failures.append(f"missing anchor targets: {missing_anchors}")
    local_links = [
        href for href in parser.hrefs
        if not href.startswith("#") and not href.startswith(("http://", "https://", "mailto:"))
    ]
    missing_links = [
        href for href in local_links
        if not (REPORT.parent / href.split("#")[0]).exists()
    ]
    if missing_links:
        failures.append(f"missing local links: {missing_links}")
    missing_images = [
        src for src in parser.images
        if not src.startswith("data:") and not (REPORT.parent / src).exists()
    ]
    if missing_images:
        failures.append(f"missing images: {missing_images}")
    if "TuringTec" in text or "TuringTec" in html.unescape(text):
        failures.append("forbidden brand mention")
    if "HERMES-CONTEXT-COMPRESSION" in text:
        failures.append("truncation marker found")
    if not re.search(r"<title>[^<]*SistemaTickets", text):
        failures.append("missing report title")
    if 'id="volume-0"' not in text or 'id="volume-4"' not in text:
        failures.append("missing volume sections")
    if "105" not in text or "27/27" not in text:
        failures.append("missing current evidence counts")

    if failures:
        print("REPORT CHECK FAILED")
        for failure in failures:
            print(f"- {failure}")
        return 1

    print(
        f"REPORT CHECK OK: {feature_count} features, {len(parser.ids)} ids, "
        f"{len(local_links)} local links, {len(parser.images)} images, {REPORT.stat().st_size:,} bytes"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
