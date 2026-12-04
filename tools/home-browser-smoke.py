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


def enter_home_from_default_stage(page):
    wait_for_studio(page, "twin-sevens")
    assert page.evaluate("RILL_INSPECT().mode") == "stage"
    page.locator("#studio-home").click()
    page.locator("#home-view").wait_for()
    assert page.evaluate("!RILL_INSPECT().studio.running")


def wait_for_period(page, period):
    page.wait_for_function(
        "period => document.querySelector('#home-period').textContent === String(period)",
        arg=period,
    )


def assert_site_fits(page):
    assert page.locator("#home-root").evaluate("el => el.scrollWidth <= el.clientWidth")
    assert page.locator(".site-header").evaluate("el => el.getBoundingClientRect().right <= innerWidth")


def assert_lineage_link(page, title):
    link = page.locator("#home-lineage-case")
    assert link.is_visible()
    assert link.get_attribute("href") == "#play/investigations/06-twin-sevens"
    assert link.locator("strong").inner_text() == title
    assert link.evaluate("""link => {
      const box = link.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1
        && box.height >= 44 && link.scrollWidth <= link.clientWidth + 1;
    }""")
    return link


def assert_loop_drawing(page):
    page.wait_for_function("""() => {
      const canvas = document.querySelector('#home-field');
      if (canvas.width < 2 || canvas.height < 2) return false;
      const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      return pixels.some((channel,index) => index % 4 === 3 && channel === 255);
    }""")
    assert page.locator("[data-home-delay]").count() == 3


def inspect_home(browser, base, dist, output_dir):
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    en = base + "/en.html"
    zh = base + "/"
    page.add_init_script("""(() => {
      window.homeNotes = [];
      const programmed = new WeakMap();
      const setValue = AudioParam.prototype.setValueAtTime;
      const start = OscillatorNode.prototype.start;
      AudioParam.prototype.setValueAtTime = function(value, when) {
        programmed.set(this, value);
        return setValue.call(this, value, when);
      };
      OscillatorNode.prototype.start = function(when) {
        const result = start.call(this, when);
        homeNotes.push(programmed.get(this.frequency));
        return result;
      };
    })()""")
    page.goto(en)
    enter_home_from_default_stage(page)
    page.reload()  # A direct Home entry should not initialize a hidden workbench.
    page.locator("#home-view").wait_for()
    assert_loop_drawing(page)
    assert page.evaluate("RILL_INSPECT().view") == "home"
    assert not page.locator("#app").is_visible()
    assert page.evaluate("RILL_INSPECT().replay === undefined && RILL_INSPECT().tick === 0")
    assert page.locator("#home-period").inner_text() == "—"
    assert page.locator("#home-tick").inner_text() == "T0"
    assert page.evaluate("homeNotes.length") == 0
    page.locator("#home-run").click()
    wait_for_period(page, 7)
    assert page.locator("#home-output").inner_text().startswith("T")
    assert page.evaluate("homeNotes.includes(550)")
    page.locator("#home-run").click()
    tick = int(page.locator("#home-tick").inner_text()[1:])
    page.locator("#home-step").click()
    assert int(page.locator("#home-tick").inner_text()[1:]) == tick + 1
    assert_lineage_link(page, "The Weight of Lineage")
    page.screenshot(path=str(output_dir / "home-en-desktop.png"))
    for width, height in [(1280, 720), (1024, 768)]:
        page.set_viewport_size({"width": width, "height": height})
        assert_site_fits(page)
        assert page.locator("#home-run").is_visible()
        page.screenshot(path=str(output_dir / f"home-en-{width}.png"))
    page.set_viewport_size({"width": 1440, "height": 900})

    page.locator("#home-sound").click()
    assert page.locator("#home-sound").get_attribute("aria-pressed") == "false"
    notes_before_mute = page.evaluate("homeNotes.length")
    page.locator('[data-home-delay="4"]').click()
    wait_for_period(page, 10)
    assert page.evaluate("homeNotes.length") == notes_before_mute
    page.locator("#home-sound").click()
    page.locator('[data-home-delay="7"]').click()
    wait_for_period(page, 13)
    assert page.locator('[data-home-delay="7"]').get_attribute("aria-pressed") == "true"

    page.locator('.home-directory a[href="#play"]').click()
    page.locator("#play-view").wait_for()
    page.wait_for_function("document.activeElement.id === 'play-title'")
    assert page.locator("#home-view").is_hidden()
    notes_after_navigation = page.evaluate("homeNotes.length")
    page.wait_for_timeout(1200)
    assert page.evaluate("homeNotes.length") == notes_after_navigation
    campaign_count = page.locator("#play-list button").count()
    page.locator('[data-chapter="investigation"]').click()
    investigation_count = page.locator("#play-list button").count()
    page.locator('[data-play-entry="01-permission"]').click()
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
    master_count = page.locator(".machine-list button").count()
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
    enter_home_from_default_stage(phone)
    stage_tick = phone.evaluate("RILL_INSPECT().tick")
    assert phone.locator("#home-tick").inner_text() == "T0"
    phone.locator('[data-home-delay="4"]').click()
    wait_for_period(phone, 10)
    assert phone.evaluate("RILL_INSPECT().tick") == stage_tick
    assert_site_fits(phone)
    assert_lineage_link(phone, "同值之证")
    phone.screenshot(path=str(output_dir / "home-zh-mobile.png"), full_page=True)
    phone.set_viewport_size({"width": 320, "height": 780})
    phone.locator("#home-theme").click()
    assert phone.locator("html").get_attribute("data-theme") == "dark"
    assert_site_fits(phone)
    case_link = assert_lineage_link(phone, "同值之证")
    phone.screenshot(path=str(output_dir / "home-zh-320.png"), full_page=True)
    case_link.click()
    wait_for_studio(phone, "06-twin-sevens")
    phone.locator("#studio-home").click()
    phone.locator("#home-view").wait_for()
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
    enter_home_from_default_stage(page)
    assert_loop_drawing(page)
    page.locator("#home-run").click()
    wait_for_period(page, 7)
    page.locator("#home-language").click()
    page.wait_for_function("document.documentElement.lang === 'zh-CN' && location.hash === '#home'")
    assert page.url == (dist / "RILL-Studio.html").as_uri() + "#home"
    assert_loop_drawing(page)
    page.locator("#home-language").click()
    page.wait_for_function("document.documentElement.lang === 'en' && location.hash === '#home'")
    assert page.url == offline + "#home"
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
        "loop": ["real periods 7, 10 and 13", "audible collector scheduling",
                 "mute and route silence", "pause and single-step"],
        "entryPoints": ["default Stage to bilingual web Home", f"{campaign_count}+{investigation_count} selectable Play stations",
                        f"{master_count} Masterworks with real preview", "Open Lab draft",
                        "Home link to Case 06", "specific investigation deep link", "offline Home and index"],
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
