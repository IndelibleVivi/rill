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


def check_default_stage(page, locale):
    check_view(page, locale, "#app")
    page.wait_for_function("RILL_INSPECT().mode === 'stage' && RILL_INSPECT().studio.stageKind === 'twin'")
    expect(page.locator('[data-stage-kind="twin"]')).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#field")).to_be_visible()
    phase = page.locator("#phase-view")
    expect(phase).to_be_visible()
    expect(phase).to_be_enabled()
    expect(phase).to_have_attribute("aria-pressed", "false")
    page.wait_for_function("!RILL_INSPECT().studio.layout.phaseRect && !RILL_INSPECT().studio.rendered.phase")


def open_scope(page):
    toggle = page.locator("#scope-toggle")
    if toggle.get_attribute("aria-expanded") != "true":
        toggle.click()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    expect(page.locator("#timeline")).to_be_visible()


def open_notes(page):
    toggle = page.locator("#inspector-toggle")
    if toggle.get_attribute("aria-expanded") != "true":
        toggle.click()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    expect(page.locator("#inspector")).to_be_visible()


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
    click_cell(page, 4, 5)
    page.wait_for_function("RILL_INSPECT().cells === 3")
    tick = page.locator("#tick-label")
    step = page.locator("#step")
    expect(tick).to_have_text("T 000000")
    step.click()
    expect(tick).to_have_text("T 000001")
    if not page.locator("#back-step").is_visible():
        open_scope(page)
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


def capture(page, screenshots, name):
    if screenshots is not None:
        page.screenshot(path=screenshots / f"{name}.png")


def check_home(page, locale):
    check_view(page, locale, "#home-view")
    output = page.locator("#home-output")
    period = page.locator("#home-period")
    step = page.locator("#home-step")
    expect(output).to_have_text("—")
    expect(period).to_have_text("—")
    for _ in range(5):
        step.click()
    expect(output).to_have_text("T4")
    expect(period).to_have_text("—")
    for _ in range(7):
        step.click()
    expect(output).to_have_text("T11")
    expect(period).to_have_text("7")

    for delay, next_tick, expected_period in [(4, 14, 10), (7, 17, 13)]:
        choice = page.locator(f'[data-home-delay="{delay}"]')
        choice.click()
        expect(choice).to_have_attribute("aria-pressed", "true")
        for _ in range(next_tick + 1):
            if period.inner_text() != "—":
                break
            step.click()
        expect(output).to_have_text(f"T{next_tick}")
        expect(period).to_have_text(str(expected_period))
    sound = page.locator("#home-sound")
    pressed = sound.get_attribute("aria-pressed")
    sound.click()
    expect(sound).to_have_attribute("aria-pressed", "false" if pressed == "true" else "true")
    sound.click()


def check_web(browser, base, viewport, locale, file, screenshots):
    context = browser.new_context(viewport=viewport, reduced_motion="reduce")
    try:
        page, errors = new_page(context, (f"{base}/", "blob:", "data:"))
        page.goto(f"{base}/{file}")
        check_default_stage(page, locale)
        page.locator("#studio-home").click()
        check_home(page, locale)
        capture(page, screenshots, f"{locale}-home-{viewport['width']}")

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
        if viewport["width"] >= 1000:
            sample = page.request.get(f"{base}/docs/examples/twin-sevens.experiment.json")
            assert sample.ok, sample.status
            check_public_case(page, locale, f"{base}/{file}", sample.json(), screenshots)
            check_observation(page, locale, base, file, screenshots)
        else:
            page.goto(f"{base}/{file}#play/investigations/06-twin-sevens")
            check_view(page, locale, "#app")
            horizon = page.locator("#observation-horizon")
            horizon.fill("22")
            horizon.press("Enter")
            page.wait_for_function("RILL_INSPECT().horizon === 22 && RILL_INSPECT().tick === 22")
            capture(page, screenshots, f"{locale}-twin-sevens-{viewport['width']}")
        assert not errors, errors
    except Exception as error:
        if errors:
            raise AssertionError("\n".join(errors)) from error
        raise
    finally:
        context.close()


def import_text(page, locale, specimen):
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    check_view(page, locale, "#modal")
    page.locator("#blueprint-code").fill(specimen)
    page.locator("#do-import").click()
    expect(page.locator("#modal")).to_be_hidden()


def edit_delay(page, column, row, before, after):
    click_cell(page, column, row)
    parameter = page.locator("#tile-param")
    expect(parameter).to_have_value(str(before))
    parameter.fill(str(after))
    page.locator("#apply-tile-param").click()
    expect(parameter).to_have_value(str(after))


def download_json(page, selector):
    with page.expect_download() as result:
        page.locator(selector).click()
    return json.loads(result.value.path().read_text())


def check_public_case(page, locale, url, example, screenshots=None):
    case_id = "06-twin-sevens"
    page.goto(f"{url}#play/investigations/{case_id}")
    page.wait_for_function("(id) => RILL_INSPECT().id === id", arg=case_id)
    check_view(page, locale, "#app")
    contract = page.evaluate("RILL_INSPECT().contract")
    assert contract["matchValue"] and not contract["matchTick"] and not contract["matchLineage"]

    page.locator("#primary-action").click()
    page.wait_for_function("RILL_INSPECT().comparison?.equal === true")
    assert page.evaluate("RILL_INSPECT().outputs.filter(o => o.port === 'out').map(o => [o.tick, o.value])") == [
        [22, 7], [23, 7],
    ]
    toast = page.locator("#toast")
    agreement = toast.inner_text()
    assert agreement
    page.locator('[data-match="matchLineage"]').check()
    page.wait_for_function("RILL_INSPECT().comparison?.first?.reason === 'lineage'")
    expect(toast).not_to_contain_text(agreement)
    assert not page.evaluate("RILL_INSPECT().caseProgress.witness ?? null")
    open_scope(page)
    page.locator("#jump-divergence").click()
    diff = page.locator("#divergence-reading")
    expect(diff).to_be_visible()
    expect(page.locator("#divergence-a strong")).to_have_text("7")
    expect(page.locator("#divergence-b strong")).to_have_text("7")
    expect(page.locator("#divergence-a small")).to_have_text("T22 · #2")
    expect(page.locator("#divergence-b small")).to_have_text("T22 · #1")
    page.wait_for_function("""() => {
        const canvas = document.querySelector('#timeline');
        const context = canvas.getContext('2d');
        if (!canvas.width || !canvas.height) return false;
        const {data} = context.getImageData(0, 0, canvas.width, canvas.height);
        const painted = data.some((channel, index) => index % 4 === 3 && channel > 0);
        return painted && RILL_INSPECT().studio.timelineHits.some(hit => hit.kind === 'forensic');
    }""")
    capture(page, screenshots, f"{locale}-twin-sevens-trace")
    for branch, frame in [("a", 2), ("b", 1)]:
        page.locator(f"#divergence-{branch}").click()
        page.locator("#divergence-events").click()
        expect(page.locator(".ancestry-list button").first).to_be_visible()
        roots = page.locator("#modal-content li b")
        expect(roots).to_have_count(2)
        assert set(roots.all_inner_texts()) == {f"choice#{frame}", f"data#{frame}"}
        expect(page.locator("#modal-content")).to_contain_text(f"{branch.upper()} · out = 7 · #{frame} · T22")
        check_view(page, locale, "#modal")
        page.locator("#modal-close").click()
    page.wait_for_function("RILL_INSPECT().caseProgress.witness?.tick === 22")

    page.locator("#primary-action").click()
    page.wait_for_function("RILL_INSPECT().studio.repairMode")
    edit_delay(page, 8, 5, 8, 9)
    edit_delay(page, 8, 8, 4, 3)
    with page.expect_event("worker") as worker:
        page.locator("#primary-action").click()
    assert worker.value.url.startswith("blob:")
    page.wait_for_function("RILL_INSPECT().lastVerification?.ok === true")
    page.wait_for_function("RILL_INSPECT().caseProgress.solved === true")
    check_view(page, locale, "#modal")
    capture(page, screenshots, f"{locale}-twin-sevens-verified")
    repair = download_json(page, "#save-repair-specimen")
    assert repair["format"] == "rill-experiment/1"
    assert repair["blueprint"] != repair["reference"] and repair["inputs"]
    page.locator("#return-to-case").click()

    page.goto(f"{url}#explore/lab")
    page.wait_for_function("RILL_INSPECT().mode === 'sketch' && RILL_INSPECT().cells === 0")
    open_notes(page)
    page.locator("#pack-specimen").click()
    check_view(page, locale, "#modal")
    empty = download_json(page, "#download-specimen")
    assert empty["format"] == "rill-experiment/1" and empty["blueprint"]["cells"] == []
    assert empty.get("reference") is None
    page.locator("#modal-close").click()

    import_text(page, locale, json.dumps(example))
    page.wait_for_function("RILL_INSPECT().mode === 'sketch' && RILL_INSPECT().reference")
    assert page.evaluate("RILL_INSPECT().comparison?.first?.reason") == "lineage"

    phase = page.locator("#phase-view")
    expect(phase).to_have_attribute("aria-pressed", "false")
    page.locator("#instrument-settings summary").click()
    page.locator("#instrument-settings [data-pitch]").first.select_option("3")
    expect(phase).to_have_attribute("aria-pressed", "false")
    phase.click()
    expect(phase).to_have_attribute("aria-pressed", "true")
    page.wait_for_function("RILL_INSPECT().studio.rendered.phase?.dial")
    mapping = page.evaluate("RILL_INSPECT().instrument")
    assert mapping["enabled"] and {"port": "out", "pitch": 3} in mapping["bindings"]
    open_notes(page)
    page.locator("#pack-specimen").click()
    check_view(page, locale, "#modal")
    title = "相同数值，保留来处" if locale == "zh-CN" else "Equal values, recorded roots"
    note = "两滴七的来处不一致。" if locale == "zh-CN" else "The two sevens disagree by lineage."
    page.locator("#specimen-title").fill(title)
    page.locator("#specimen-note").fill(note)
    specimen = download_json(page, "#download-specimen")
    assert (specimen["title"], specimen["note"]) == (title, note)
    assert specimen["instrument"] == mapping
    for key in ("blueprint", "reference", "inputs", "comparison", "horizon"):
        assert specimen[key] == example[key], key
    page.locator("#modal-close").click()
    import_text(page, locale, json.dumps(specimen))
    expect(page.locator("#work-name")).to_have_text(title)
    assert page.evaluate("RILL_INSPECT().instrument") == mapping
    assert page.evaluate("RILL_INSPECT().comparison?.first?.reason") == "lineage"


def check_observation(page, locale, base, file, screenshots):
    page.goto(f"{base}/{file}#play/investigations/05-returns")
    page.wait_for_function("RILL_INSPECT().id === '05-returns'")
    open_scope(page)
    horizon = page.locator("#observation-horizon")
    expect(horizon).to_have_attribute("min", "1")
    expect(horizon).to_have_attribute("max", "100000")
    expect(horizon).to_have_attribute("step", "1")
    page.locator("#primary-action").click()
    for end in (6, 22, 350, 6):
        horizon.fill(str(end))
        horizon.press("Enter")
        page.wait_for_function("(end) => RILL_INSPECT().horizon === end && RILL_INSPECT().tick === end", arg=end)
        if end == 6:
            assert page.evaluate("RILL_INSPECT().comparison?.first ?? null") is None
            assert page.evaluate("RILL_INSPECT().evidence ?? null") is None
            expect(page.locator("#jump-divergence")).to_be_disabled()
        else:
            assert page.evaluate("RILL_INSPECT().comparison?.first?.tick") == 21
            page.locator("#jump-divergence").click()
            expect(page.locator("#divergence-reading")).to_be_visible()
        if end == 350:
            cursor = page.evaluate("RILL_INSPECT().tick")
            page.locator("#timeline-window-end").fill("250")
            page.locator("#timeline-window-start").fill("18")
            page.wait_for_function("""() => {
                const state = RILL_INSPECT(), view = state.studio.timelineWindow;
                return state.horizon === 350 && view.start === 18 && view.end === 250;
            }""")
            assert page.evaluate("RILL_INSPECT().tick") == cursor
            check_view(page, locale, "#app")
            capture(page, screenshots, f"{locale}-observation-window")
    for invalid in ("0", "6.5", "100001"):
        horizon.fill(invalid)
        horizon.press("Enter")
        expect(horizon).to_have_value("6")
        assert page.evaluate("RILL_INSPECT().horizon") == 6


def import_experiment(page, locale, title, blueprint, reference, inputs, horizon):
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
    import_text(page, locale, json.dumps(specimen))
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
    open_scope(page)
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
        displayed = {f"choice#{ordinal + 1}", f"data#{ordinal + 1}"}
        upstream = marks["operations"][branch]
        assert upstream["kind"] == "emit" and upstream["tick"] < marks["later"][branch]["tick"]
        descriptions = [
            hit["description"] for hit in state["studio"]["timelineHits"]
            if hit["kind"] == "forensic" and hit["branch"] == branch
        ]
        assert all(any(origin in text for text in descriptions) for origin in displayed), descriptions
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
        assert set(roots.all_inner_texts()) == {f"choice#{ordinal + 1}", f"data#{ordinal + 1}"}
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
    held = {**blueprint, "cells": [cells[0], {**cells[1], "type": "hold"}, cells[2]]}
    import_experiment(
        page, locale, "Zero arrives or waits", held, blueprint,
        [{"port": "data", "value": 0, "at": 0}], 12,
    )
    page.wait_for_function("RILL_INSPECT().comparison.first?.reason === 'silent-divergence'")
    state = page.evaluate("RILL_INSPECT()")
    first = state["comparison"]["first"]
    assert first["tick"] == first["observedAt"] == 2
    assert first["right"]["value"] == 0 and first["left"] is None
    assert state["forensicMarks"]["blockedCells"] == [
        {"x": 1, "y": 2, "type": "hold", "tick": 2,
         "waitingSides": [2], "missingSides": [3], "branch": "a"}
    ]
    open_scope(page)
    page.locator("#jump-divergence").click()
    expect(page.locator("#divergence-b strong")).to_have_text("0")
    expect(page.locator("#divergence-a")).to_be_disabled()
    check_view(page, locale, "#app")


def click_cell(page, column, row):
    x, y = page.evaluate("""([column, row]) => {
        const { x, y, scale } = RILL_INSPECT().studio.camera;
        return [x + (column + 0.5) * scale, y + (row + 0.5) * scale];
    }""", [column, row])
    page.locator("#field").click(position={"x": x, "y": y})


def step_to(page, target):
    start = page.evaluate("RILL_INSPECT().tick")
    assert start <= target
    for _ in range(target - start):
        page.keyboard.press(".")
    expect(page.locator("#tick-label")).to_have_text(f"T {target:06d}")


def oscillator_calls(page):
    return page.evaluate("globalThis.smokeOscillators")


def check_rhythm(page, locale, url, mobile):
    # Observe the Web Audio scheduling API while forwarding each real call.
    page.add_init_script("""(() => {
        globalThis.smokeOscillators = [];
        const create = AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator = function () {
            const oscillator = create.call(this);
            const automate = oscillator.frequency.setValueAtTime.bind(oscillator.frequency);
            oscillator.frequency.setValueAtTime = (frequency, time) => {
                const result = automate(frequency, time);
                smokeOscillators.push({frequency, type: oscillator.type});
                return result;
            };
            return oscillator;
        };
    })();""")
    page.goto(f"{url}#explore/masterworks/rhythm")
    page.wait_for_function("RILL_INSPECT().id === 'rhythm'")
    assert page.evaluate("RILL_INSPECT().cells") == 33
    phase = page.locator("#phase-view")
    sound = page.locator("#sound-toggle")
    page.locator("#reset").click()
    onset = len(oscillator_calls(page))
    expect(page.locator("#tick-label")).to_have_text("T 000000")
    expect(phase).to_have_attribute("aria-pressed", "true")
    expect(sound).to_have_attribute("aria-pressed", "true")
    check_view(page, locale, "#app")

    page.locator("#view-probe").click()
    click_cell(page, 5, 8)
    page.locator("#view-probe").click()
    settings = page.locator("#instrument-settings")
    settings.locator("summary").click()
    binding = settings.locator("[data-binding]").first
    pitch = settings.locator("[data-pitch]").first
    delay_option = binding.locator("option").filter(has_text=re.compile(r"\b5\s*,\s*8\b"))
    expect(delay_option).to_have_count(1)
    binding.select_option(delay_option.get_attribute("value"))
    pitch_mode = settings.locator("#pitch-mode")
    pitch_mode.select_option("value")
    assert page.evaluate("RILL_INSPECT().instrument.pitchMode") == "value"
    pitch_mode.select_option("channel")
    pitch.select_option("3")
    expect(phase).to_have_attribute("aria-pressed", "true")
    assert len(oscillator_calls(page)) == onset == 0
    configured = page.evaluate("RILL_INSPECT().instrument")
    assert configured["enabled"] and configured["pitchMode"] == "channel"
    assert {"x": 5, "y": 8, "pitch": 3} in configured["bindings"]

    page.locator("#field").focus()
    step_to(page, 40)
    state = page.evaluate("RILL_INSPECT()")
    original = state["outputs"]
    assert sorted(channel["a"]["interval"] for channel in state["phase"]) == [11, 13, 17]
    assert any(note["frequency"] == 660 for note in oscillator_calls(page)[onset:])

    page.locator("#tab-specimens").click()
    page.locator("#cabinet-export").click()
    check_view(page, locale, "#modal")
    compact = page.locator("#specimen-code").input_value()
    assert compact.startswith("RILLX1:")
    page.locator("#modal-close").click()

    # The exported configuration persists independently of the master route.
    page.goto(f"{url}#explore/lab")
    page.wait_for_function("RILL_INSPECT().mode === 'sketch' && RILL_INSPECT().cells === 0")
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    page.locator("#blueprint-code").fill(compact)
    page.locator("#do-import").click()
    expect(page.locator("#modal")).to_be_hidden()
    imported = page.evaluate("RILL_INSPECT()")
    assert imported["mode"] == "sketch" and imported["cells"] == 33
    assert imported["instrument"] == configured
    assert imported["outputs"] == original

    open_notes(page)
    page.locator("#pin-reference").click()
    page.locator("#inspector-close").click()
    page.locator('[data-tool="select"]').click()
    click_cell(page, 5, 8)
    parameter = page.locator("#tile-param")
    expect(parameter).to_have_value("3")
    parameter.fill("5")
    page.locator("#apply-tile-param").click()
    expect(parameter).to_have_value("5")
    if phase.get_attribute("aria-pressed") == "false":
        phase.click()
    onset = len(oscillator_calls(page))
    page.locator("#reset").click()
    expect(page.locator("#tick-label")).to_have_text("T 000000")
    assert len(oscillator_calls(page)) == onset
    assert page.evaluate("RILL_INSPECT().studio.audio.activeVoices") == 0
    page.locator("#field").focus()
    step_to(page, 48)
    measured = page.evaluate("RILL_INSPECT()")
    lane = next(channel for channel in measured["phase"] if channel["binding"].get("x") == 5)
    assert lane["a"]["interval"] == 13 and lane["b"]["interval"] == 11
    assert (lane["a"]["latest"]["tick"], lane["b"]["latest"]["tick"], lane["phaseDelta"]) == (45, 39, 6)
    notes = oscillator_calls(page)[onset:]
    assert {note["type"] for note in notes if note["frequency"] == 660} >= {"sine", "triangle"}

    phase.click()
    expect(phase).to_have_attribute("aria-pressed", "false")
    expect(sound).to_have_attribute("aria-pressed", "true")
    audio_before_hidden_dial = len(oscillator_calls(page))
    page.locator("#field").focus()
    step_to(page, 56)
    assert len(oscillator_calls(page)) > audio_before_hidden_dial
    assert page.evaluate("RILL_INSPECT().phase") == []
    sound.click()
    expect(sound).to_have_attribute("aria-pressed", "false")
    assert page.evaluate("RILL_INSPECT().studio.audio.activeVoices") == 0
    page.locator("#reset").click()
    expect(page.locator("#tick-label")).to_have_text("T 000000")
    onset = len(oscillator_calls(page))
    page.locator("#field").focus()
    step_to(page, 48)
    assert len(oscillator_calls(page)) == onset
    assert page.evaluate("RILL_INSPECT().outputs") == measured["outputs"]

    page.set_viewport_size(mobile)
    check_view(page, locale, "#app")
    expect(page.locator("#timeline")).to_be_visible()
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    without_dial = page.locator("#field").evaluate("canvas => canvas.toDataURL()")
    phase.click()
    expect(phase).to_have_attribute("aria-pressed", "true")
    expect(sound).to_have_attribute("aria-pressed", "false")
    page.wait_for_function(
        "before => document.querySelector('#field').toDataURL() !== before", arg=without_dial
    )
    assert len(oscillator_calls(page)) == onset
    assert page.evaluate("RILL_INSPECT().phase") == measured["phase"]


def check_offline(browser, dist, viewport, mobile, locale, file):
    url = (dist / file).as_uri()
    version = json.loads((dist / "build-manifest.json").read_text())["version"]
    for scenario in ("forensics", "rhythm", "lineage-case"):
        context = browser.new_context(viewport=viewport, offline=True, reduced_motion="reduce")
        try:
            page, errors = new_page(context, (url, "blob:", "data:"))
            if scenario == "forensics":
                page.goto(url)
                check_default_stage(page, locale)
                page.locator("#tab-campaign").click()
                page.wait_for_function("RILL_INSPECT().id === '01-channel'")
                check_workbench(page, locale)
                check_forensics(page, dist, locale)
            elif scenario == "rhythm":
                check_rhythm(page, locale, url, mobile)
            else:
                example = json.loads((dist / "docs/examples/twin-sevens.experiment.json").read_text())
                check_public_case(page, locale, url, example)
            assert page.evaluate("RILL_INSPECT().studio.version") == version
        except Exception as error:
            if errors:
                raise AssertionError("\n".join(errors)) from error
            raise
        finally:
            context.close()
        assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path(__file__).resolve().parents[1] / "dist")
    parser.add_argument("--browser", help="Override the Playwright Chromium executable")
    parser.add_argument("--screenshots", type=Path, help="Save representative screenshots to this directory")
    args = parser.parse_args()
    dist = args.dist.resolve()
    if args.screenshots is not None:
        args.screenshots.mkdir(parents=True, exist_ok=True)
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
                        check_web(browser, base, viewport, locale, web, args.screenshots)
                        print(f"PASS {locale} web {viewport['width']}px", flush=True)
                    check_offline(browser, dist, desktop, mobile, locale, offline)
                    print(f"PASS {locale} offline {offline} (workbench, forensics, rhythm and lineage repair)", flush=True)
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
