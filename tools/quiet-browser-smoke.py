#!/usr/bin/env python3
"""Real browser checks for the final offline Quiet Architecture HTML.

All changes use visible pointer, keyboard and form controls. RILL_INSPECT and
the DOM geometry helper only read state. A launch failure, an interaction
failure and a successful run are distinct receipts. Static Canvas exports are
never treated as browser screenshots or as frame-rate evidence.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import platform
import shutil
from pathlib import Path


HERE = Path(__file__).resolve().parent


def capture(page, screenshots, name, report):
    path = screenshots / name
    page.screenshot(path=str(path), full_page=True)
    report.setdefault("screenshots", []).append({"path": str(path), "actualBrowserScreenshot": True,
                                                  "viewport": page.viewport_size})


def quiet_geometry(page, report, label):
    source = (HERE / "quiet-dom-geometry.mjs").read_text().replace("export function", "function")
    measured = page.evaluate("async () => {" + source + """
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return measureQuietGeometry(document,window);
    }""")
    report.setdefault("geometry", []).append({"label": label, **measured})
    assert measured["ok"], {"label": label, "failed": [k for k, v in measured["checks"].items() if not v],
                            "measurement": measured}
    return measured


def inspect(page):
    return page.evaluate("RILL_INSPECT()")


def assert_english_copy(page):
    if page.locator("html").get_attribute("lang") != "en":
        return
    untranslated = page.evaluate(r"""() => {
        const han = /\p{Script=Han}/u;
        const texts = [document.body.innerText];
        for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
            if (!el.checkVisibility({visibilityProperty: true})) continue;
            for (const attr of ['aria-label', 'title', 'placeholder']) texts.push(el.getAttribute(attr) || '');
        }
        return texts.flatMap(text => text.split('\n')).filter(text => han.test(text)).slice(0, 12);
    }""")
    assert not untranslated, untranslated


def grid_point(page, x, y):
    camera = page.evaluate("RILL_INSPECT().studio.camera")
    box = page.locator("#field").bounding_box()
    return {"x": box["x"] + camera["x"] + (x + .5) * camera["scale"],
            "y": box["y"] + camera["y"] + (y + .5) * camera["scale"]}


def move_to_cell(page, x, y):
    point = grid_point(page, x, y)
    page.mouse.move(point["x"], point["y"])


def drag_cells(page, points, button="left"):
    start = grid_point(page, *points[0])
    page.mouse.move(start["x"], start["y"])
    page.mouse.down(button=button)
    for x, y in points[1:]:
        point = grid_point(page, x, y)
        page.mouse.move(point["x"], point["y"], steps=18)
    page.mouse.up(button=button)


def stop_intro(page):
    if inspect(page)["studio"]["running"]:
        page.locator("#play").click()
    page.wait_for_function("!RILL_INSPECT().studio.running")


def choose(page, tab, index):
    page.locator(tab).click()
    if page.locator("#library-toggle").get_attribute("aria-expanded") != "true":
        page.locator("#library-toggle").click()
    page.locator("#catalog .catalog-item").nth(index).click()
    page.locator("#library").wait_for(state="hidden")


def reopen_repair_specimen(page):
    with page.expect_download() as event:
        page.locator("#save-repair-specimen").click()
    download = event.value
    recipient = page.context.browser.new_page()
    try:
        recipient.goto(page.url.split("#")[0] + "#explore/lab")
        recipient.locator("#tab-specimens").click()
        recipient.locator("#cabinet-import").click()
        recipient.locator("#blueprint-file").set_input_files({
            "name": download.suggested_filename, "mimeType": "application/json",
            "buffer": Path(download.path()).read_bytes(),
        })
        recipient.wait_for_function("RILL_INSPECT().comparison?.equal === false && RILL_INSPECT().tick === 29")
        recipient.wait_for_function("RILL_INSPECT().studio.outputHits.length === 2")
        hits = inspect(recipient)["studio"]["outputHits"]
        assert {h["branch"]: (h["event"]["value"],h["event"]["tick"]) for h in hits} == {
            "a": (8,28), "b": (7,28),
        }
    finally:
        recipient.close()


def verify(page, investigation=False, next_id=None):
    page.locator("#primary-action").click()
    page.wait_for_function("!RILL_INSPECT().verifying && document.querySelector('#modal').open", timeout=90000)
    assert page.locator("#modal-content h2.pass").count() == 1, page.locator("#modal-content").inner_text()
    assert page.locator("#modal-content .test-result.fail").count() == 0
    assert not page.locator("#toast.visible").count()
    assert_english_copy(page)
    if investigation:
        result = inspect(page)["lastVerification"]
        assert result["ok"] and result["passed"] == result["total"], result
        assert inspect(page)["caseProgress"]["solved"]
        reopen_repair_specimen(page)
        page.locator("#return-to-case").click()
    else:
        text = page.locator("#modal-content .test-summary b").first.inner_text()
        passed, total = (int(part.strip()) for part in text.split("/"))
        assert passed == total and passed > 0, text
        result = {"passed": passed, "total": total}
        if next_id:
            page.locator("#continue-campaign").click()
            assert inspect(page)["id"] == next_id
            assert not page.locator("#trial-reading").is_visible()
        else:
            page.locator("#return-to-board").click()
    return result


def click_cell(page, x, y):
    point = grid_point(page, x, y)
    hit = page.evaluate("({x,y}) => document.elementFromPoint(x,y)?.id", point)
    assert hit == "field", {"cell": (x, y), "point": point, "occluder": hit}
    page.mouse.click(point["x"], point["y"])


def build_campaign(page):
    """Use the frozen reference to plan ordinary editor gestures."""
    level = inspect(page)["id"]
    solution = json.loads((HERE.parent / "campaign" / f"{level}.solution.json").read_text())
    starter = json.loads((HERE.parent / "campaign" / f"{level}.starter.json").read_text())
    xy = lambda c: (c["x"], c["y"])
    original = {xy(c): c for c in starter["cells"]}
    added = [c for c in solution["cells"] if xy(c) not in original]
    for cell in (c for c in added if c["type"] != "track"):
        material = page.locator(f'[data-tool="{cell["type"]}"]')
        material.click()
        direction = int(material.locator("svg g").get_attribute("transform").split("(")[1].split()[0]) // 90
        for _ in range((cell["dir"] - direction) % 4):
            page.locator("#rotate-brush").click()
        click_cell(page, *xy(cell))
        if cell.get("p") is not None:
            page.locator('[data-tool="select"]').click()
            click_cell(page, *xy(cell))
            param = page.locator("#tile-param")
            if param.input_value() != str(cell["p"]):
                param.fill(str(cell["p"]))
                param.press("Enter")
            page.locator("#close-cell").click()

    directions = [(1, 0), (0, 1), (-1, 0), (0, -1)]
    tracks = {xy(c): c for c in added if c["type"] == "track"}
    next_cells = {p: tuple(a + b for a, b in zip(p, directions[c["dir"]])) for p, c in tracks.items()}
    heads = [p for p in tracks if p not in next_cells.values()]
    covered = set()
    page.locator('[data-tool="track"]').click()
    for head in heads:
        points = [head]
        cell = head
        seen = set()
        while cell in tracks:
            assert cell not in seen, "A guide stroke must end at an existing node"
            seen.add(cell)
            following = next_cells[cell]
            if following not in tracks or tracks[following]["dir"] != tracks[cell]["dir"]:
                points.append(following)
            cell = following
        drag_cells(page, points)
        covered.update(seen)
    assert covered == tracks.keys(), "Every track must be painted with a real stroke"
    assert inspect(page)["cells"] == len(solution["cells"]), {
        "case": level, "placedCells": inspect(page)["cells"], "expectedCells": len(solution["cells"])
    }


def quiet_architecture(page, checks, screenshots, report):
    """Called by this runner and by the historical browser-smoke.py router."""
    report["language"] = page.locator("html").get_attribute("lang")
    english = report["language"] == "en"
    assert_english_copy(page)
    assert inspect(page)["mode"] == "campaign" and inspect(page)["id"] == "01-channel"
    assert page.locator("#toolbelt").is_visible()
    assert page.locator('[data-tool="track"]').is_visible()
    assert inspect(page)["tool"] == "track"
    page.wait_for_function("RILL_INSPECT().studio.pendingSourceCount === 1")
    assert inspect(page)["studio"]["pendingSourceCount"] == 1
    assert inspect(page)["tick"] == 0 and inspect(page)["faults"] == []
    assert inspect(page)["studio"]["firstDropGuide"]
    assert page.locator(".entry-portals").count() == 0
    assert page.get_by_role("group", name="Tools" if english else "工具", exact=True).is_visible()
    assert page.get_by_role("group", name="Materials" if english else "材料", exact=True).locator("button").all_text_contents() == (["Track"] if english else ["导轨"])
    assert not page.locator('[data-tool="probe"]').count()
    assert not page.locator("#jump-divergence").is_visible()
    assert [r["label"] for r in inspect(page)["studio"]["timelineRows"]] == ["in", "out"]
    assert page.locator(".inspector-title").inner_text().strip() == "CAMPAIGN / TASK"
    assert not page.locator("#trial-inputs").evaluate("el => el.open")
    checks.append({"name": "first contact is campaign 01 with a visible named dock and real scheduled input", "ok": True})

    for width, height in [(1024, 768), (1440, 900), (1280, 720)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("RILL_INSPECT().studio.layout.width === innerWidth")
        for theme in ["paper", "dark"]:
            if page.locator("html").get_attribute("data-theme") != theme:
                page.locator("#theme-toggle").click()
            page.wait_for_function("document.documentElement.dataset.theme === " + json.dumps(theme))
            quiet_geometry(page, report, f"first-drop-{theme}-{width}")
            capture(page, screenshots, f"quiet-first-drop-{theme}-{width}x{height}.png", report)
    if page.locator("html").get_attribute("data-theme") != "paper":
        page.locator("#theme-toggle").click()
    checks.append({"name": "both themes and three viewports: safe canvas labels, computed contrast and a single transport", "ok": True})

    page.locator("#trial-inputs > summary").click()
    assert page.locator("#input-controls input").input_value() == "7"
    page.locator("#trial-inputs > summary").click()

    drag_cells(page, [(3, 5), (8, 5)])
    page.locator("#play").click()
    page.wait_for_function("RILL_INSPECT().studio.trial?.kind === 'fault' && !document.querySelector('#trial-reading').hidden")
    fault = inspect(page)["studio"]["trial"]
    assert page.locator("#scope #trial-action").is_visible()
    assert fault["tick"] == 5 and fault["cell"] == {"x": 8, "y": 5} and fault["gap"] == {"x": 9, "y": 5}
    assert page.locator("#trial-clock").inner_text() == "T5"
    assert ("Cell 8,5 points to empty cell 9,5." if english else "8,5 指向空格 9,5") in page.locator("#trial-note").inner_text()
    assert_english_copy(page)
    assert not page.locator("#fault-banner").is_visible()
    quiet_geometry(page, report, "first-drop-trial-fault")
    capture(page, screenshots, "quiet-first-drop-fault.png", report)
    page.locator("#trial-action").click()
    assert not inspect(page)["studio"]["cameraFitted"]
    page.locator("#fit").click()
    page.locator("#primary-action").click()
    page.wait_for_function("document.querySelector('#modal').open && !RILL_INSPECT().verifying")
    assert page.locator("#modal-content h2.fail").count() == 1
    assert not page.locator("#continue-campaign").count()
    assert_english_copy(page)
    page.locator("#return-to-board").click()
    assert page.locator("#trial-reading").is_visible()
    page.locator("#undo").click()
    assert inspect(page)["cells"] == 2 and not page.locator("#trial-reading").is_visible()
    checks.append({"name": "the real T5 broken edge is located on the board; failed verification stays in the current puzzle", "ok": True,
                   "fault": fault})

    # A newcomer genuinely draws the machine. No reference loader, source JSON
    # editing or application-state mutation supplies this solution.
    drag_cells(page, [(3, 5), (17, 5), (17, 12)])
    page.wait_for_function("RILL_INSPECT().cells === 22")
    page.wait_for_function("!RILL_INSPECT().studio.firstDropGuide")
    assert inspect(page)["history"] == 1
    page.locator("#undo").click()
    assert inspect(page)["cells"] == 2
    assert not inspect(page)["studio"]["firstDropGuide"]
    page.locator("#redo").click()
    assert inspect(page)["cells"] == 22
    drag_cells(page, [(10, 5), (11, 5)], button="right")
    assert inspect(page)["cells"] == 20
    page.locator("#undo").click()
    assert inspect(page)["cells"] == 22
    page.locator("#play").click()
    page.wait_for_function("RILL_INSPECT().tick >= 2 && RILL_INSPECT().studio.running")
    page.locator("#play").click()
    paused = inspect(page)["tick"]
    assert not inspect(page)["studio"]["running"]
    assert page.locator("#primary-action").inner_text() == ("Check Route" if english else "检验线路")
    page.locator("#step").click()
    assert inspect(page)["tick"] == paused + 1
    page.locator("#play").click()
    page.wait_for_function("!RILL_INSPECT().studio.running && RILL_INSPECT().outputs.some(e => e.port === 'out' && e.value === 7)")
    assert not inspect(page)["verifying"] and not page.locator("#modal").is_visible()
    capture(page, screenshots, "quiet-first-drop-trial-output.png", report)
    hit = inspect(page)["studio"]["outputHits"][0]
    assert hit["event"] == {"port": "out", "value": 7, "tick": 21}
    history = inspect(page)["history"]
    field = page.locator("#field").bounding_box()
    page.mouse.move(field["x"] + hit["x"], field["y"] + hit["y"])
    assert page.locator("#field").evaluate("el => getComputedStyle(el).cursor") == "pointer"
    page.mouse.click(field["x"] + hit["x"], field["y"] + hit["y"])
    assert inspect(page)["cells"] == 22 and inspect(page)["history"] == history
    assert inspect(page)["evidence"]["complete"]
    assert page.locator("#inspector").is_visible() and not page.locator("#cell-inspector").is_visible()
    assert page.locator("#trial-charge").inner_text() == "7"
    assert page.locator("#trial-clock").inner_text() == "T21"
    quiet_geometry(page, report, "first-drop-trial-trace")
    capture(page, screenshots, "quiet-first-drop-trace.png", report)
    page.locator("#theme-toggle").click()
    quiet_geometry(page, report, "first-drop-trial-trace-dark")
    capture(page, screenshots, "quiet-first-drop-trace-dark.png", report)
    page.locator("#theme-toggle").click()
    page.locator("#trial-action").click()
    assert inspect(page)["evidence"] is None
    page.locator("#trial-action").press("Enter")
    assert inspect(page)["evidence"]["complete"]
    page.locator("#back-step").click()
    assert inspect(page)["evidence"] is None and not page.locator("#trial-reading").is_visible()
    checks.append({"name": "the T21 receipt links to real provenance without changing the active brush or grid; rewinding clears the trail", "ok": True,
                   "output": hit["event"]})

    page.locator("#reset").click()
    assert inspect(page)["tick"] == 0 and not inspect(page)["outputs"]
    result = verify(page)
    assert result["passed"] == 4, result
    capture(page, screenshots, "quiet-first-drop-drawn-and-verified.png", report)
    checks.append({"name": "real pointer L-stroke creates turns; undo/redo and right-drag eraser; independent campaign oracle", "ok": True,
                   "cells": 22, "passed": result["passed"], "total": result["total"]})

    level_ids = ["01-channel", "02-echo", "03-rendezvous", "04-carry", "05-choice", "06-return"]
    for index, next_id in enumerate(level_ids[1:] + ["01-permission"], 1):
        assert inspect(page)["id"] == level_ids[index-1]
        assert_english_copy(page)
        if index == 1:
            # First contact already inspected the return-to-board outcome.
            # Reopen verification, then exercise its real forward action.
            verify(page, next_id=next_id)
            continue
        assert page.locator("#toolbelt").is_visible()
        assert page.locator('[data-tool="probe"]').count() == (0 if index == 2 else 1)
        build_campaign(page)
        if index == 3:
            probe = page.locator('[data-tool="probe"]')
            probe.click()
            assert ("watch droplets pass through" if english else "实时观察") in probe.get_attribute("title")
            assert page.locator("#field").evaluate("el => getComputedStyle(el).cursor") == "crosshair"
            click_cell(page, 4, 10)
            page.wait_for_function("RILL_INSPECT().studio.timelineRows.some(r => r.label === 'P 4,10' && r.active)")
            page.locator("#play").click()
            page.wait_for_function("RILL_INSPECT().studio.timelineHits.some(h => h.kind === 'probe' && h.event.x === 4 && h.event.y === 10 && h.event.value === 6 && h.tick === 1)")
            capture(page, screenshots, "quiet-probe-live.png", report)
            stop_intro(page)
            click_cell(page, 4, 10)
            page.wait_for_function("!RILL_INSPECT().studio.timelineRows.some(r => r.kind === 'probe')")
            checks.append({"name": "probe places a live highlighted row with a real T1 value, then removes it", "ok": True})
        case_id = inspect(page)["id"]
        result = verify(page, next_id=next_id)
        checks.append({"name": "campaign built by pointer gestures passes the frozen oracle", "ok": True,
                       "case": case_id, "next": next_id, **result})

    page.wait_for_function("RILL_INSPECT().id === '01-permission' && RILL_INSPECT().tick >= 3")
    checks.append({"name": "every verified puzzle opens the next one, and the sixth opens the first investigation", "ok": True})
    live = inspect(page)
    assert live["studio"]["introActive"] and live["studio"]["running"]
    assert page.locator("#speed-label").inner_text() == "8 Hz"
    assert not page.locator("#toolbelt").is_visible()
    assert_english_copy(page)
    capture(page, screenshots, "quiet-permission-live-introduction.png", report)
    stop_intro(page)
    page.locator("#reset").click()
    window = inspect(page)["studio"]["timelineWindow"]
    assert window["start"] == 0 and window["end"] == 16, window
    quiet_geometry(page, report, "permission-opening-1280")
    page.locator("#primary-action").click()
    page.wait_for_function("RILL_INSPECT().comparison?.equal === true")
    ordinary = inspect(page)
    assert ordinary["faults"] == []
    checks.append({"name": "investigation enters a real 8 Hz run, then hands control to the single transport; ordinary case agrees", "ok": True,
                   "liveTick": live["tick"], "ordinaryOutputs": ordinary["outputs"]})

    # One visible plus tap, with no disclosed value in the UI, creates the
    # counterexample. Expected A8/B7 is read from real engine execution.
    page.locator('[data-nudge="1"][data-port="release"]').click()
    assert page.locator('#input-controls input[data-port="release"]').input_value() == "1"
    assert page.locator("#primary-action").get_attribute("data-action") == "replay"
    page.locator("#primary-action").click()
    page.wait_for_function("RILL_INSPECT().comparison?.equal === false")
    assert inspect(page)["caseProgress"]["witness"]
    page.wait_for_function("RILL_INSPECT().studio.outputHits.length === 2")
    values = {hit["branch"]: hit["event"]["value"] for hit in inspect(page)["studio"]["outputHits"]}
    assert values == {"a": 8, "b": 7}, values
    move_to_cell(page, 9, 8)
    page.locator("#material-hint").wait_for(state="visible")
    phrase = page.locator("#material-hint").inner_text()
    assert "·" in phrase, phrase
    if english:
        assert "Merge · Wait for two drops" in phrase, phrase
    else:
        assert any("\u4e00" <= c <= "\u9fff" for c in phrase), phrase
    assert "E—" not in phrase and "S—" not in phrase
    hit = next(h for h in inspect(page)["studio"]["outputHits"] if h["branch"] == "a")
    field = page.locator("#field").bounding_box()
    page.mouse.click(field["x"] + hit["x"], field["y"] + hit["y"])
    page.wait_for_function("RILL_INSPECT().evidence?.complete && RILL_INSPECT().evidence.count > 0")
    paired = page.locator("#divergence-reading")
    assert paired.is_visible() and not page.locator("#cell-inspector").is_visible()
    assert page.locator("#inspector").is_visible()
    assert [page.locator(f"#divergence-{side} strong").inner_text() for side in ("a", "b")] == ["8", "7"]
    assert [page.locator(f"#divergence-{side} small").inner_text() for side in ("a", "b")] == ["T28", "T28"]
    assert page.locator("#divergence-operation-label").inner_text().startswith("T15 ·")
    assert page.locator("#divergence-operation-value").inner_text() == "7 + 1 → 8"
    assert_english_copy(page)
    quiet_geometry(page, report, "permission-divergence-1280")
    capture(page, screenshots, "quiet-permission-real-ancestry.png", report)
    page.locator("#divergence-b").click()
    page.locator("#divergence-events").click()
    assert "B · out = 7 · T 28" in page.locator("#modal-content").inner_text()
    assert page.locator("#modal-content [data-evidence-id]").count() > 0
    page.locator("#modal-close").click()
    page.locator("#divergence-a").click()
    page.locator("#divergence-events").click()
    events = page.locator("#modal-content [data-evidence-id]")
    assert events.count() == 29
    events.filter(has_text="T 15").first.click()
    assert paired.is_visible() and inspect(page)["tick"] == 16
    assert page.locator("#divergence-a strong").inner_text() == "8"
    page.locator("#divergence-a").click()
    checks.append({"name": "one input nudge exposes real A8/B7; hover explains physical behavior; output click traces actual ancestry", "ok": True,
                   "outputs": values, "hoverPhrase": phrase, "evidence": inspect(page)["evidence"]})

    page.locator("#primary-action").click()
    assert inspect(page)["studio"]["repairMode"] and page.locator("#toolbelt").is_visible()
    assert not paired.is_visible()
    assert inspect(page)["selected"] == {"x": 9, "y": 8}
    assert_english_copy(page)
    page.locator('[data-replace="hold"]').click()
    assert page.locator("#primary-action").get_attribute("data-action") == "verify"
    result = verify(page, investigation=True)
    assert result["passed"] == 190, result
    quiet_geometry(page, report, "permission-repaired-1280")
    capture(page, screenshots, "quiet-permission-repaired.png", report)
    page.locator("#theme-toggle").click()
    quiet_geometry(page, report, "permission-repaired-dark-1280")
    capture(page, screenshots, "quiet-permission-repaired-dark.png", report)
    page.locator("#theme-toggle").click()
    checks.append({"name": "the same primary action enters repair, replaces one real grid material and verifies 190/190", "ok": True,
                   "passed": result["passed"], "total": result["total"]})
    page.locator("#compare-toggle").click()
    assert not page.locator("#jump-divergence").is_visible()
    page.wait_for_function("RILL_INSPECT().studio.timelineRows.some(r => r.label === 'out') && !RILL_INSPECT().studio.timelineRows.some(r => r.branch === 'b')")
    page.locator("#compare-toggle").click()
    assert page.locator("#jump-divergence").is_visible()

    # Optical ruler operations affect the window, not the machine. No second
    # range input is visible below it.
    initial_window = inspect(page)["studio"]["timelineWindow"]
    page.locator("#timeline-zoom-in").click()
    zoomed = inspect(page)["studio"]["timelineWindow"]
    assert zoomed["end"] - zoomed["start"] < initial_window["end"] - initial_window["start"]
    page.locator("#timeline-pan-right").click()
    assert inspect(page)["studio"]["timelineWindow"]["start"] > zoomed["start"]
    page.locator("#timeline-fit").click()
    page.locator("#scope-toggle").click()
    if page.locator("#timeline").is_visible():
        page.locator("#scope-toggle").click()
    assert not page.locator("#timeline").is_visible()
    quiet_geometry(page, report, "chronograph-collapsed")
    page.locator("#scope-toggle").click()
    assert page.locator("#timeline").is_visible()
    checks.append({"name": "ruler zoom, pan, fit and collapse preserve a single visible replay cursor", "ok": True})

    before = inspect(page)
    page.locator("#tab-specimens").click()
    assert_english_copy(page)
    page.locator("#cabinet-export").click()
    assert_english_copy(page)
    title = "Quiet browser receipt — repaired permission"
    page.locator("#specimen-title").fill(title)
    page.locator("#specimen-note").fill("Drawn, observed and repaired through visible controls.")
    code = page.locator("#specimen-code").input_value()
    assert code.startswith("RILLX1:")
    page.locator("#modal-close").click()
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    assert_english_copy(page)
    page.locator("#blueprint-code").fill(code)
    page.locator("#do-import").click()
    assert inspect(page)["mode"] == "sketch" and inspect(page)["comparison"]["equal"]
    assert inspect(page)["cursor"] == before["cursor"] and inspect(page)["horizon"] == before["horizon"]
    assert page.locator("#work-name").inner_text() == title
    assert page.locator("#toolbelt").is_visible()
    quiet_geometry(page, report, "imported-specimen-full-material-dock")
    checks.append({"name": "archive is an action; real RILLX1 export/import preserves the experiment and opens a buildable sketch", "ok": True})

    for index in range(5):
        choose(page, "#tab-masters", index)
        assert inspect(page)["mode"] == "master" and inspect(page)["cells"] > 0
        page.wait_for_function("RILL_INSPECT().tick > 0")
        assert inspect(page)["faults"] == []
        assert_english_copy(page)
        stop_intro(page)
    for index in range(1, 5):
        choose(page, "#tab-investigations", index)
        stop_intro(page)
        ordinary_inputs = inspect(page)["inputs"]
        page.locator("#primary-action").click()
        assert inspect(page)["inputs"] == ordinary_inputs, "Replaying a sample may not schedule unused inlets"
        page.wait_for_function("RILL_INSPECT().comparison?.equal === true")
        assert inspect(page)["faults"] == []
        assert_english_copy(page)
        if english:
            page.locator(".investigation-details > summary").click()
            page.locator("#case-hint").click()
            assert page.locator("[data-hypothesis]").count() == 3
            assert_english_copy(page)
            page.locator("#modal-close").click()
            page.locator("#case-reference").click()
            assert_english_copy(page)
            page.locator("#modal-close").click()
    page.locator("#tab-sketch").click()
    assert inspect(page)["mode"] == "sketch" and page.locator("#toolbelt").is_visible()
    quiet_geometry(page, report, "open-lab-fourth-mode")
    checks.append({"name": "all five masters, six campaigns, five investigations and four real modes remain reachable", "ok": True})
    if english:
        page.locator("#guide").click()
        assert page.locator(".manual-tile").count() == 12
        assert_english_copy(page)
        page.locator("#modal-close").click()
        checks.append({"name": "English playthrough, material manual, case and archive dialogs have no untranslated built-in copy", "ok": True})

    # The background is a separate physical system. These observations never
    # step it or change body state; the ordinary application animation does.
    a = inspect(page)["studio"]["atmosphere"]
    page.wait_for_function("RILL_INSPECT().studio.atmosphere.steps > " + str(a["steps"] + 24))
    b = inspect(page)["studio"]["atmosphere"]
    assert len(a["bodies"]) == len(b["bodies"]) == 4
    assert any(any(left[k] != right[k] for k in ["x", "y", "z", "vx", "vy", "vz"]) for left, right in zip(a["bodies"], b["bodies"]))
    assert b["foliagePhase"] > a["foliagePhase"] and b["steps"] > a["steps"]
    page.locator("#atmosphere-toggle").click()
    page.wait_for_function("!RILL_INSPECT().studio.atmosphereEnabled")
    paused = inspect(page)["studio"]["atmosphere"]
    # A short real elapsed observation is necessary to verify the off switch.
    page.wait_for_timeout(300)
    assert inspect(page)["studio"]["atmosphere"]["steps"] == paused["steps"]
    assert inspect(page)["studio"]["atmosphere"]["bodies"] == paused["bodies"]
    assert inspect(page)["studio"]["audio"]["ambientAudible"] is False
    capture(page, screenshots, "quiet-pure-drafting-atmosphere-off.png", report)
    page.locator("#atmosphere-toggle").click()
    page.wait_for_function("RILL_INSPECT().studio.atmosphere.steps > " + str(paused["steps"]))
    report["backgroundPhysics"] = {"source": "actual application snapshots observed in Chrome", "before": a, "after": b,
                                    "disabled": paused, "resumed": inspect(page)["studio"]["atmosphere"],
                                    "collisionAndDampingLaws": "separate deterministic tools/quiet-physics-audit.mjs tests"}
    checks.append({"name": "real 3D state and foliage phase advance; the atmosphere switch freezes them and gates air audio", "ok": True})

    timing = page.evaluate("""() => new Promise((resolve,reject) => {
      const intervals=[]; let last=null; const began=performance.now();
      const timeout=setTimeout(()=>reject(new Error('Visible frame sampling timed out')),12000);
      function sample(now){if(document.visibilityState!=='visible'){clearTimeout(timeout);reject(new Error('Frame sampling requires a visible page'));return;}
        if(last!==null)intervals.push(now-last);last=now;
        if(intervals.length<180){requestAnimationFrame(sample);return;}
        clearTimeout(timeout);const sorted=intervals.slice().sort((a,b)=>a-b);const q=p=>sorted[Math.floor((sorted.length-1)*p)];
        resolve({source:'180 actual visible requestAnimationFrame intervals',samples:intervals.length,elapsedMs:performance.now()-began,
          medianMs:q(.5),p95Ms:q(.95),maximumMs:q(1),medianFPS:1000/q(.5),application:RILL_INSPECT().rendering});}
      requestAnimationFrame(sample);
    })""")
    report["frameSampling"] = timing
    assert timing["samples"] == 180 and timing["medianMs"] <= 25 and timing["p95Ms"] <= 50, timing
    page.locator("#sound-toggle").click()
    assert inspect(page)["studio"]["muted"] and not inspect(page)["studio"]["audio"]["ambientAudible"]
    page.locator("#sound-toggle").click()
    assert not inspect(page)["studio"]["muted"]
    checks.append({"name": "visible browser frame sampling meets median≤25ms/p95≤50ms; global mute remains immediate", "ok": True,
                   "medianFPS": timing["medianFPS"], "p95Ms": timing["p95Ms"]})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", default="dist/RILL-Studio.html")
    parser.add_argument("--report-dir", default="reports/quiet/browser")
    parser.add_argument("--screenshots", default="artifacts/quiet-browser")
    parser.add_argument("--browser", help="Chromium executable, or use system/Playwright default")
    args = parser.parse_args()
    html, report_dir, screenshots = Path(args.html).resolve(), Path(args.report_dir).resolve(), Path(args.screenshots).resolve()
    report_dir.mkdir(parents=True, exist_ok=True); screenshots.mkdir(parents=True, exist_ok=True)
    errors, page_errors, failed, remote, checks = [], [], [], [], []
    report = {"schema": "rill-quiet-browser-smoke/1", "file": str(html), "startedAt": datetime.now(timezone.utc).isoformat(),
              "platform": platform.platform(), "headless": True, "urlScheme": "file", "edition": "quiet-architecture",
              "viewport": {"width": 1440, "height": 900}, "pageOpened": False, "status": "not-started", "ok": False,
              "evidenceBoundary": "Only this run's screenshots and DOM/rAF readings establish browser behavior. Production SVG/native Canvas audits are separate."}
    playwright = browser = page = None
    phase, exit_code = "input", 2
    try:
        report["sha256"] = hashlib.sha256(html.read_bytes()).hexdigest()
        phase = "runner"
        from playwright.sync_api import sync_playwright
        playwright = sync_playwright().start()
        executable = args.browser or shutil.which("chromium") or shutil.which("chromium-browser")
        launch = {"headless": True}
        if executable: launch["executable_path"] = executable
        report["browserExecutable"] = executable or "Playwright-managed Chromium"
        phase = "launch"
        browser = playwright.chromium.launch(**launch)
        report["browser"] = browser.version
        context = browser.new_context(viewport=report["viewport"], device_scale_factor=1, reduced_motion="no-preference")
        page = context.new_page(); page.set_default_timeout(15000)
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.on("requestfailed", lambda req: failed.append({"url": req.url, "error": req.failure}))
        page.on("request", lambda req: remote.append(req.url) if req.url.startswith(("http:", "https:")) else None)
        phase, exit_code = "navigation", 1
        page.goto(html.as_uri(), wait_until="load"); report["pageOpened"] = True
        page.wait_for_function("typeof RILL_INSPECT === 'function'")
        phase = "interactions"
        quiet_architecture(page, checks, screenshots, report)
        report["ok"] = not errors and not page_errors and not failed and not remote
        report["status"] = "passed" if report["ok"] else "failed-resource-or-console-check"
        exit_code = 0 if report["ok"] else 1
    except Exception as error:
        report["error"] = {"phase": phase, "type": type(error).__name__, "message": str(error)}
        report["status"] = "blocked-before-page-load" if phase in ("runner", "launch") else "failed-" + phase
        if page is not None and report["pageOpened"]:
            try:
                report["stateAtFailure"] = inspect(page)
                capture(page, screenshots, "quiet-failure.png", report)
            except Exception as capture_error:
                report["failureCaptureError"] = str(capture_error)
    finally:
        if browser is not None:
            try: browser.close()
            except Exception as error: report["browserCloseError"] = str(error)
        if playwright is not None:
            try: playwright.stop()
            except Exception as error: report["runnerStopError"] = str(error)
        report.update({"finishedAt": datetime.now(timezone.utc).isoformat(), "checks": checks, "consoleErrors": errors,
                       "pageErrors": page_errors, "failedRequests": failed, "remoteRequests": remote, "exitCode": exit_code})
        output = report_dir / "browser-smoke.json"
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
        print(json.dumps({"ok": report["ok"], "status": report["status"], "checks": len(checks), "pageOpened": report["pageOpened"], "report": str(output)}, ensure_ascii=False))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
