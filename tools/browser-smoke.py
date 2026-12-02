#!/usr/bin/env python3
"""Smoke-test the bilingual web and standalone builds with Playwright Chromium."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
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


def check_offline(browser, dist, viewport, locale, file):
    url = (dist / file).as_uri()
    context = browser.new_context(viewport=viewport, offline=True, reduced_motion="reduce")
    try:
        page, errors = new_page(context, (url, "blob:", "data:"))
        page.goto(url)
        check_workbench(page, locale)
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
                    print(f"PASS {locale} offline {offline}", flush=True)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
