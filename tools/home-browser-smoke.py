#!/usr/bin/env python3
"""Exercise the built site, playable previews and return paths into the workbench."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


def wait_for_studio(page, case_id):
    page.wait_for_function(
        "(id) => RILL_INSPECT().view === 'studio' && RILL_INSPECT().id === id", arg=case_id
    )


def wait_for_preview(page, value, port):
    page.wait_for_function(
        """([value, port]) => document.querySelector('#home-output').textContent === value
          && document.querySelector('#home-port').textContent === port
          && !document.querySelector('#home-trace').hidden""",
        arg=[value, port],
    )


def assert_site_fits(page):
    assert page.locator("#home-root").evaluate("el => el.scrollWidth <= el.clientWidth")
    assert page.locator(".site-header").evaluate("el => el.getBoundingClientRect().right <= innerWidth")


def first_investigation_link(page, title):
    link = page.locator("#home-first-investigation")
    assert link.get_attribute("href") == "#play/investigations/01-permission"
    assert title in link.inner_text()
    assert link.evaluate("""link => {
      const box = link.getBoundingClientRect();
      return box.width > 0 && box.left >= 0 && box.right <= innerWidth + 1
        && link.scrollWidth <= link.clientWidth + 1 && box.height >= 44;
    }""")
    return link


def assert_tabletop_drawing(page):
    page.wait_for_function("document.querySelector('#home-cell').style.left")
    assert page.locator("#home-field").evaluate("""canvas => {
      const board = canvas.getBoundingClientRect();
      const centre = document.querySelector('#home-cell').getBoundingClientRect();
      const scale = canvas.width / board.width;
      const x = Math.floor((centre.left - board.left) * scale);
      const y = Math.floor((centre.top - board.top) * scale);
      const size = Math.ceil(centre.width * scale);
      const pixels = canvas.getContext('2d').getImageData(x,y,size,size).data;
      return pixels.some((channel,index) => index % 4 === 3 && channel === 255);
    }""")
    assert page.locator("[data-home-tile] svg").count() == 3


def inspect_home(browser, base, dist, output_dir):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    en = base + "/en.html"
    zh = base + "/"
    page.goto(en)
    page.locator("#home-view").wait_for()
    assert_tabletop_drawing(page)
    assert page.evaluate("RILL_INSPECT().view") == "home"
    assert not page.locator("#app").is_visible()
    assert page.evaluate("RILL_INSPECT().tick === undefined")
    wait_for_preview(page, "8", "out")
    assert page.locator("#home-tick").inner_text() == "T20"
    first_case = first_investigation_link(page, "The Weight of Permission")
    trace = page.locator("#home-trace")
    assert trace.get_attribute("aria-pressed") == "true"
    trace.click()
    assert trace.get_attribute("aria-pressed") == "false"
    trace.click()
    page.screenshot(path=str(output_dir / "home-en-desktop.png"))
    for width, height in [(1280, 720), (1024, 768)]:
        page.set_viewport_size({"width": width, "height": height})
        assert_site_fits(page)
        assert page.locator("#home-run").is_visible()
        page.screenshot(path=str(output_dir / f"home-en-{width}.png"))
    page.set_viewport_size({"width": 1440, "height": 900})

    page.locator("#home-run").click()
    page.get_by_role("button", name="Pause", exact=True).click()
    assert page.locator("#home-result").inner_text() == "Paused"
    paused = int(page.locator("#home-tick").inner_text()[1:])
    page.locator("#home-step").click()
    page.locator("#home-step").click()
    assert int(page.locator("#home-tick").inner_text()[1:]) - paused in (1, 2)
    page.get_by_role("button", name="Resume", exact=True).click()
    wait_for_preview(page, "8", "out")
    page.locator("#home-cell").click()
    wait_for_preview(page, "7", "out")
    assert page.locator('[data-home-tile="hold"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-home-tile="gate"]').click()
    wait_for_preview(page, "7", "side")
    page.locator("#home-release").uncheck()
    page.wait_for_function("document.querySelector('#home-result').textContent === 'Waiting for the release drop'")
    assert page.locator("#home-output").inner_text() == "—"
    assert not trace.is_visible()
    first_case.press("Enter")
    wait_for_studio(page, "01-permission")
    assert page.locator("#work-name").inner_text() == "The Weight of Permission"
    assert {e["port"]:e["value"] for e in page.evaluate("RILL_INSPECT().inputs")} == {"data":7, "release":0}
    page.go_back()
    page.locator("#home-view").wait_for()
    assert not page.locator("#home-release").is_checked()
    assert page.locator('[data-home-tile="gate"]').get_attribute("aria-pressed") == "true"
    page.go_forward()
    wait_for_studio(page, "01-permission")
    page.locator("#studio-home").click()
    page.locator("#home-view").wait_for()

    page.locator('.home-directory a[href="#play"]').click()
    page.locator("#play-view").wait_for()
    page.wait_for_function("document.activeElement.id === 'play-title'")
    assert page.locator("#home-view").is_hidden()
    assert page.locator("#play-list button").count() == 6
    page.locator('[data-chapter="investigation"]').click()
    assert page.locator("#play-list button").count() == 5
    assert page.locator("#play-enter").get_attribute("href") == "#play/investigations/01-permission"
    assert_site_fits(page)
    page.screenshot(path=str(output_dir / "cases-en-desktop.png"))
    page.locator('[data-chapter="campaign"]').click()
    page.locator('[data-play-entry="02-echo"]').click()
    assert page.locator("#play-name").inner_text() == "One Drop, Two Arrivals"
    assert page.locator("#play-enter").get_attribute("href") == "#play/campaign/02-echo"
    assert not any("\u4e00" <= char <= "\u9fff" for char in page.locator("#home-root").inner_text())
    page.screenshot(path=str(output_dir / "play-en-desktop.png"))
    page.locator("#play-enter").click()
    wait_for_studio(page, "02-echo")
    page.go_back()
    page.wait_for_function("RILL_INSPECT().view === 'home' && location.hash === '#play'")
    assert page.locator('[data-play-entry="02-echo"]').get_attribute("aria-pressed") == "true"
    page.go_forward()
    wait_for_studio(page, "02-echo")
    page.locator("#tab-investigations").click()
    wait_for_studio(page, "01-permission")
    page.locator("#guide").click()
    page.go_back()
    wait_for_studio(page, "02-echo")
    assert not page.locator("#modal").evaluate("el => el.open")
    page.locator("#language-link").click()
    page.wait_for_function("document.documentElement.lang === 'zh-CN'")
    wait_for_studio(page, "02-echo")

    page.locator("#studio-home").click()
    page.locator('.site-header nav a[href="#explore"]').click()
    assert page.locator(".machine-list button").count() == 5
    page.locator("#explore-step").click()
    page.locator("#explore-play").click()
    page.wait_for_function("document.querySelector('#explore-readout').textContent.split(' · ').length === 3")
    page.locator("#explore-play").click()
    assert_site_fits(page)
    page.screenshot(path=str(output_dir / "explore-zh-desktop.png"))
    page.locator('[data-master="fsm"]').click()
    page.locator("#explore-enter").click()
    wait_for_studio(page, "fsm")
    assert page.evaluate("RILL_INSPECT().mode") == "master"
    page.locator("#work-index").click()
    assert page.locator('[data-master="fsm"]').get_attribute("aria-pressed") == "true"
    page.wait_for_function("RILL_INSPECT().view === 'home' && !RILL_INSPECT().studio.running")
    page.locator('.explore-view a[href$="/lab"]').click()
    page.wait_for_function("RILL_INSPECT().view === 'studio' && RILL_INSPECT().mode === 'sketch'")
    field = page.locator("#field")
    field.press("ArrowRight")
    field.press("Enter")
    assert page.evaluate("RILL_INSPECT().cells") == 1
    page.locator("#work-index").click()
    page.locator('.explore-view a[href$="/lab"]').click()
    page.wait_for_function("RILL_INSPECT().view === 'studio' && RILL_INSPECT().mode === 'sketch'")
    assert page.evaluate("RILL_INSPECT().cells") == 1
    assert page.evaluate("RILL_INSPECT().history") == 1
    page.reload()
    assert page.evaluate("RILL_INSPECT().cells") == 1
    page.goto(en + "#play/investigations/05-returns")
    wait_for_studio(page, "05-returns")
    page.reload()
    wait_for_studio(page, "05-returns")

    phone = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    phone.on("pageerror", lambda error: errors.append(str(error)))
    phone.goto(zh)
    phone.locator("#home-view").wait_for()
    first_investigation_link(phone, "许可的重量").click()
    wait_for_studio(phone, "01-permission")
    phone.wait_for_function("document.querySelector('#work-name').textContent === '许可的重量'")
    phone.locator("#studio-home").click()
    phone.locator("#home-view").wait_for()
    phone.locator('[data-home-tile="gate"]').click()
    wait_for_preview(phone, "7", "side")
    assert_site_fits(phone)
    phone.screenshot(path=str(output_dir / "home-zh-mobile.png"))
    phone.set_viewport_size({"width": 320, "height": 780})
    first_investigation_link(phone, "许可的重量")
    phone.locator("#home-theme").click()
    assert phone.locator("html").get_attribute("data-theme") == "dark"
    assert_site_fits(phone)
    phone.locator('.site-header nav a[href="#play"]').click()
    phone.locator('[data-chapter="investigation"]').click()
    assert_site_fits(phone)
    assert phone.locator("#play-list button").evaluate_all("""buttons => buttons.every(button =>
      button.querySelector('.station-name').getBoundingClientRect().bottom <= button.getBoundingClientRect().bottom + 1)""")
    phone.locator('[data-play-entry="05-returns"]').click()
    assert phone.locator("#play-enter").get_attribute("href") == "#play/investigations/05-returns"
    phone.screenshot(path=str(output_dir / "play-zh-mobile.png"))
    phone.locator('.site-header nav a[href="#explore"]').click()
    assert_site_fits(phone)
    phone.close()

    offline = (dist / "RILL-Studio-en.html").as_uri()
    page.goto(offline)
    wait_for_studio(page, "01-channel")
    page.locator("#studio-home").click()
    page.locator("#home-view").wait_for()
    assert_tabletop_drawing(page)
    wait_for_preview(page, "8", "out")
    assert page.locator("#home-language").count() == 0
    page.locator('.home-directory a[href="#play"]').click()
    page.locator('[data-chapter="investigation"]').click()
    page.locator("#play-enter").click()
    wait_for_studio(page, "01-permission")
    page.locator("#work-index").click()
    assert page.locator('[data-play-entry="01-permission"]').get_attribute("aria-pressed") == "true"
    page.locator('[data-chapter="campaign"]').click()
    page.locator("#play-enter").click()
    wait_for_studio(page, "01-channel")
    assert not errors, errors
    return {
        "browser": browser.version,
        "tabletop": ["merge 8 at T20 with trace", "reservoir 7", "gate 7 at side",
                     "wait with no release", "pause, step and resume"],
        "entryPoints": ["bilingual web Home", "6+5 selectable Play stations",
                        "5 Masterworks with real preview", "Open Lab draft",
                        "Home to first investigation in both languages",
                        "specific investigation deep link", "offline Home and index"],
        "historyAndLocale": True,
        "phone": ["390px paper", "320px dark", "reduced motion"],
        "errors": errors,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    parser.add_argument("--output", type=Path, default=Path("artifacts/home-browser"))
    parser.add_argument("--browser", help="Playwright-compatible Chromium executable")
    args = parser.parse_args()
    dist = args.dist.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            launch = {"executable_path": args.browser} if args.browser else {}
            with sync_playwright() as playwright, playwright.chromium.launch(**launch) as browser:
                report = inspect_home(browser, f"http://127.0.0.1:{server.server_port}", dist, args.output)
        finally:
            server.shutdown()
            thread.join()
    report_path = args.output / "browser-smoke.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"ok": True, "report": str(report_path)}))


if __name__ == "__main__":
    main()
