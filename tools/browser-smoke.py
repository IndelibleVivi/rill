#!/usr/bin/env python3
"""Smoke-test the bilingual web and standalone builds with Playwright Chromium."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import re
from pathlib import Path
from threading import Thread

try:
    from playwright.sync_api import expect, sync_playwright
except ModuleNotFoundError as error:
    if error.name != "playwright":
        raise
    raise SystemExit(
        "Playwright is required. Run python3 -m pip install playwright, "
        "then python3 -m playwright install chromium."
    ) from error


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


def check_view(page, locale, root):
    expect(page.locator("html")).to_have_attribute("lang", locale)
    expect(page.locator(root)).to_be_visible()
    overflow = page.evaluate(
        """() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
            - document.documentElement.clientWidth"""
    )
    assert overflow <= 1, f"{page.url}: horizontal document overflow of {overflow}px"
    if locale == "en":
        assert page.locator(root).evaluate(
            "element => !/\\p{Script=Han}/u.test(element.innerText)"
        ), f"{page.url}: Chinese copy in the visible English view"


def check_workbench(page, locale):
    check_view(page, locale, "#app")
    expect(page.locator("#field")).to_be_visible()
    page.wait_for_function(
        """() => {
            const canvas = document.querySelector('#field');
            if (canvas.width < 2 || canvas.height < 2) return false;
            const context = canvas.getContext('2d');
            if (!context) return false;
            // A solid background alone does not mean the grid was drawn.
            const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
            for (let i = 4; i < data.length; i += 4) {
                if (data[i + 3] && (data[i] !== data[0]
                    || data[i + 1] !== data[1] || data[i + 2] !== data[2])) return true;
            }
            return false;
        }"""
    )
    # The first campaign board starts with a gap immediately after the source.
    # Place a real tile before stepping so tick zero can complete.
    field = page.locator("#field")
    x, y = page.evaluate(
        """() => {
            const { x, y, scale } = RILL_INSPECT().studio.camera;
            return [x + 4.5 * scale, y + 5.5 * scale];
        }"""
    )
    field.click(position={"x": x, "y": y})
    page.wait_for_function("RILL_INSPECT().cells === 3")
    tick = page.locator("#tick-label")
    step = page.locator("#step")
    expect(tick).to_have_text("T 000000")
    step.click()
    expect(tick).to_have_text("T 000001")
    page.locator("#back-step").click()
    expect(tick).to_have_text("T 000000")


def new_page(context, allow):
    errors = []
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(f"Page error: {error}"))
    page.on("console", lambda message: (
        errors.append(f"Console error: {message.text}") if message.type == "error" else None
    ))
    page.on("requestfailed", lambda request: errors.append(
        f"Failed request: {request.url} ({request.failure})"
    ))
    page.on("response", lambda response: (
        errors.append(f"HTTP {response.status}: {response.url}") if response.status >= 400 else None
    ))

    def guard(route):
        if route.request.url.startswith(allow):
            route.continue_()
        else:
            errors.append(f"Unexpected request: {route.request.url}")
            route.abort()

    page.route("**/*", guard)
    return page, errors


def check_web(browser, base, viewport, locale, file):
    context = browser.new_context(viewport=viewport, reduced_motion="reduce")
    try:
        page, errors = new_page(context, (f"{base}/", "blob:", "data:"))
        page.goto(f"{base}/{file}")
        check_view(page, locale, "#home-view")

        page.locator('#home-root a[href="#play"]').first.click()
        expect(page).to_have_url(f"{base}/{file}#play")
        check_view(page, locale, "#play-view")
        enter = page.locator("#play-enter")
        route = enter.get_attribute("href")
        assert route and route.startswith("#play/campaign/"), f"Missing campaign entry: {route}"
        enter.click()
        expect(page).to_have_url(f"{base}/{file}{route}")
        check_workbench(page, locale)

        alternate = "en.html" if locale == "zh-CN" else "index.html"
        page.locator("#language-link").click()
        expect(page).to_have_url(f"{base}/{alternate}{route}")
        check_view(page, "en" if locale == "zh-CN" else "zh-CN", "#app")
        page.go_back()
        check_view(page, locale, "#app")
        page.go_back()
        check_view(page, locale, "#play-view")
        assert not errors, errors
    except Exception as error:
        if errors:
            raise AssertionError("\n".join(errors)) from error
        raise
    finally:
        context.close()


def import_experiment(page, locale, title, blueprint, reference, inputs, horizon):
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    check_view(page, locale, "#modal")
    specimen = {
        "format": "rill-experiment/1",
        "title": title,
        "blueprint": blueprint,
        "reference": reference,
        "inputs": inputs,
        "comparison": {"timing": "sequence", "ports": ["out"]},
        "horizon": horizon,
        "cursor": horizon,
    }
    page.locator("#blueprint-code").fill(json.dumps(specimen))
    page.locator("#do-import").click()
    expect(page.locator("#modal")).to_be_hidden()
    expect(page.locator("#work-name")).to_have_text(title)


def check_forensics(page, dist, locale):
    blueprint, reference = [
        json.loads((dist / "investigations" / f"03-overtake.{variant}.json").read_text())
        for variant in ("faulty", "reference")
    ]
    inputs = [
        {"port": port, "value": value, "at": 0}
        for port, value in [("data", 7), ("choice", 1), ("data", 7), ("choice", 0)]
    ]
    import_experiment(page, locale, "Paired sevens", blueprint, reference, inputs, 72)
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    assert page.evaluate(
        "RILL_INSPECT().outputs.filter(o => o.port === 'out').map(o => o.value)"
    ) == [7, 7]

    page.locator('[data-match="matchLineage"]').check()
    page.wait_for_function("RILL_INSPECT().comparison.first?.reason === 'lineage'")
    page.wait_for_function("""() => {
        const hits = RILL_INSPECT().studio.timelineHits;
        return ["a", "b"].every(branch =>
            hits.some(hit => hit.kind === "forensic" && hit.branch === branch));
    }""", timeout=3000)
    state = page.evaluate("RILL_INSPECT()")
    marks = state["forensicMarks"]
    assert marks["complete"]
    for branch, ordinal in [("a", 1), ("b", 0)]:
        origins = {f"choice#{ordinal}", f"data#{ordinal}"}
        assert {root["origin"] for root in marks["roots"][branch]} == origins
        upstream = marks["operations"][branch]
        assert upstream["kind"] == "emit" and upstream["tick"] < marks["later"][branch]["tick"]
        descriptions = [
            hit["description"] for hit in state["studio"]["timelineHits"]
            if hit["kind"] == "forensic" and hit["branch"] == branch
        ]
        assert all(any(origin in text for text in descriptions) for origin in origins), descriptions
        assert any(f"{upstream['x']},{upstream['y']}" in text for text in descriptions)

    page.locator("#jump-divergence").click()
    expect(page.locator("#divergence-reading")).to_be_visible()
    for branch, ordinal in [("a", 1), ("b", 0)]:
        reading = page.locator(f"#divergence-{branch}")
        expect(reading.locator("strong")).to_have_text("7")
        reading.click()
        page.locator("#divergence-events").click()
        check_view(page, locale, "#modal")
        roots = page.locator("#modal-content li b")
        expect(roots).to_have_count(2)
        assert set(roots.all_inner_texts()) == {f"choice#{ordinal}", f"data#{ordinal}"}
        expect(page.locator(".ancestry-list button").first).to_be_visible()
        page.locator("#modal-close").click()
    check_view(page, locale, "#app")

    with page.expect_event("worker") as probe:
        page.locator("#probe-divergence").click()
    assert probe.value.url.startswith("blob:")
    expect(page.locator("#probe-result")).to_have_text(
        re.compile(r"最早见证 T\d+ · \d+ 组输入 · 上限 \d+ 拍" if locale == "zh-CN"
                   else r"Earliest witness T\d+ · \d+ schedules · \d+-tick bound")
    )
    assert page.evaluate("RILL_INSPECT().comparison.equal") is False

    cells = [
        {"x": 0, "y": 2, "type": "source", "dir": 0, "label": "data"},
        {"x": 1, "y": 2, "type": "track", "dir": 0},
        {"x": 2, "y": 2, "type": "sink", "dir": 0, "label": "out"},
    ]
    blueprint = {"format": "rill/1", "width": 6, "height": 6, "cells": cells, "seeds": []}
    reference = {**blueprint, "cells": [cells[0], {**cells[1], "type": "hold"}, cells[2]]}
    import_experiment(
        page, locale, "Zero arrives or waits", blueprint, reference,
        [{"port": "data", "value": 0, "at": 0}], 12,
    )
    page.wait_for_function("RILL_INSPECT().comparison.first?.reason === 'silent-divergence'")
    state = page.evaluate("RILL_INSPECT()")
    first = state["comparison"]["first"]
    assert first["tick"] == first["observedAt"] == 2
    assert first["left"]["value"] == 0 and first["right"] is None
    assert state["forensicMarks"]["blockedCells"] == [
        {"x": 1, "y": 2, "type": "hold", "tick": 2,
         "waitingSides": [2], "missingSides": [3], "branch": "b"}
    ]
    page.locator("#jump-divergence").click()
    expect(page.locator("#divergence-a strong")).to_have_text("0")
    expect(page.locator("#divergence-b")).to_be_disabled()
    check_view(page, locale, "#app")


def check_offline(browser, dist, viewport, locale, file):
    url = (dist / file).as_uri()
    context = browser.new_context(viewport=viewport, offline=True, reduced_motion="reduce")
    try:
        page, errors = new_page(context, (url, "blob:", "data:"))
        page.goto(url)
        check_workbench(page, locale)
        check_forensics(page, dist, locale)
        assert not errors, errors
    except Exception as error:
        if errors:
            raise AssertionError("\n".join(errors)) from error
        raise
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path(__file__).resolve().parents[1] / "dist")
    parser.add_argument("--browser", help="Override the Playwright Chromium executable")
    args = parser.parse_args()
    dist = args.dist.resolve()
    if not dist.is_dir():
        parser.error(f"Build output missing at {dist}. Run npm run build first.")

    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=str(dist))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            launch = {"executable_path": args.browser} if args.browser else {}
            with sync_playwright() as playwright, playwright.chromium.launch(**launch) as browser:
                base = f"http://127.0.0.1:{server.server_port}"
                desktop = {"width": 1280, "height": 800}
                mobile = {"width": 390, "height": 844}
                for locale, web, offline in [
                    ("zh-CN", "index.html", "RILL-Studio.html"),
                    ("en", "en.html", "RILL-Studio-en.html"),
                ]:
                    for viewport in (desktop, mobile):
                        check_web(browser, base, viewport, locale, web)
                        print(f"PASS {locale} web {viewport['width']}px", flush=True)
                    check_offline(browser, dist, desktop, locale, offline)
                    print(f"PASS {locale} offline {offline} (workbench and forensics)", flush=True)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
