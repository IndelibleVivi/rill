#!/usr/bin/env python3
"""Real Chromium smoke checks against the delivered offline file (no server).

Actions use visible controls. RILL_INSPECT is read-only; it cannot repair a
machine or supply an answer. A blocked launch and a failed interaction are
recorded separately, and neither is reported as a successful browser check.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import platform
import shutil
from pathlib import Path


def capture(page, screenshots, name, report):
    path = screenshots / name
    page.screenshot(path=str(path), full_page=True)
    report.setdefault("screenshots", []).append(str(path))


def studio_geometry(page, report, label):
    """Measure rendered DOM rectangles, not a hand-entered viewport estimate."""
    geometry = page.evaluate("""() => {
      const width=innerWidth,height=innerHeight;
      const visible=el=>{if(!el)return false;const s=getComputedStyle(el),r=el.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&+s.opacity!==0&&r.width>0&&r.height>0;};
      const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
      const inside=r=>r.x>=-1&&r.y>=-1&&r.right<=width+1&&r.bottom<=height+1;
      const field=rect(document.querySelector('#field'));
      const blocks=[...document.querySelectorAll('[data-audit-occluder]')].filter(visible).map(el=>({id:el.id||el.dataset.auditOccluder||el.className,...rect(el)}));
      const clipped=blocks.map(r=>({x:Math.max(0,r.x),y:Math.max(0,r.y),right:Math.min(width,r.right),bottom:Math.min(height,r.bottom)})).filter(r=>r.right>r.x&&r.bottom>r.y);
      const xs=[...new Set(clipped.flatMap(r=>[r.x,r.right]))].sort((a,b)=>a-b);
      let area=0;
      for(let i=0;i<xs.length-1;i++) {
        const x=(xs[i]+xs[i+1])/2,ys=clipped.filter(r=>r.x<=x&&r.right>=x).map(r=>[r.y,r.bottom]).sort((a,b)=>a[0]-b[0]);
        let length=0,end=-Infinity;
        for(const [a,b] of ys){length+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}
        area+=(xs[i+1]-xs[i])*length;
      }
      const core=['tab-investigations','tab-campaign','tab-masters','tab-specimens','primary-action','input-controls'];
      const coreRects=Object.fromEntries(core.map(id=>{const el=document.getElementById(id);return [id,el&&visible(el)?{...rect(el),inside:inside(rect(el))}:null]}));
      const inspector=document.getElementById('inspector');
      return {width,height,field,occluders:blocks,coveredArea:area,interactiveFraction:(width*height-area)/(width*height),
        core:coreRects,bodyOverflow:{x:document.documentElement.scrollWidth-width,y:document.documentElement.scrollHeight-height},
        cardOverflow:inspector&&visible(inspector)?{x:inspector.scrollWidth-inspector.clientWidth,y:inspector.scrollHeight-inspector.clientHeight}:null,
        studio:typeof RILL_INSPECT==='function'?RILL_INSPECT().studio:null};
    }""")
    assert geometry["occluders"], "Studio must declare its floating occluders for measured canvas-area audit"
    assert geometry["interactiveFraction"] >= .60, geometry
    assert geometry["field"]["width"] >= geometry["width"] - 1, geometry
    assert geometry["field"]["height"] >= geometry["height"] - 1, geometry
    assert max(geometry["bodyOverflow"].values()) <= 1, geometry
    if geometry["cardOverflow"]:
        assert max(geometry["cardOverflow"].values()) <= 2, geometry
    for name, rect in geometry["core"].items():
        if name == "input-controls" and rect is None:
            continue  # Closed feedback machines have no experiment input.
        assert rect and rect["inside"], (name, geometry)
    report.setdefault("studioGeometry", []).append({"label": label, **geometry})
    return geometry


def studio_choose(page, tab, index):
    page.locator(tab).click()
    if not page.locator("#catalog").is_visible():
        page.locator("#library-toggle").click()
    page.locator("#catalog .catalog-item").nth(index).click()
    page.wait_for_function("!document.querySelector('#library').classList.contains('open')")


def studio_verify(page, investigation=True):
    page.locator("#primary-action").click()
    page.wait_for_function(
        "!RILL_INSPECT().verifying && document.querySelector('#modal').open && document.querySelector('#modal-content h2.pass')",
        timeout=90000,
    )
    assert page.locator("#modal-content .test-result.fail").count() == 0
    if investigation:
        result = page.evaluate("RILL_INSPECT().lastVerification")
        assert result["ok"] and result["passed"] == result["total"], result
        assert page.evaluate("RILL_INSPECT().caseProgress.solved") is True
        page.locator("#return-to-case").click()
    else:
        passed, total = page.locator("#modal-content .test-summary b").first.inner_text().split("/")
        assert int(passed) == int(total) > 0
        result = {"passed": int(passed), "total": int(total)}
        page.locator("#modal-close").click()
    return result


def studio_cut(page, checks, screenshots, report):
    """Play the Studio using visible controls; inspect only reads observations."""
    assert page.evaluate("RILL_INSPECT().id") == "01-permission"
    assert page.locator("html").get_attribute("data-theme") == "paper"
    assert not page.locator("#toolbelt").is_visible()
    assert page.locator('#input-controls [data-port="release"]').input_value() == "0"
    # Four actual viewport/theme combinations, before any experiment is changed.
    for width, height in [(1440, 900), (1280, 720)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("document.querySelector('#field').getBoundingClientRect().width === innerWidth")
        for theme in ["paper", "dark"]:
            if page.locator("html").get_attribute("data-theme") != theme:
                page.locator("#theme-toggle").click()
            page.wait_for_function("document.documentElement.dataset.theme === " + json.dumps(theme))
            g = studio_geometry(page, report, f"opening-{theme}-{width}")
            window = g["studio"]["timelineWindow"]
            assert window["start"] == 0 and window["end"] == 16, window
            capture(page, screenshots, f"studio-{theme}-{width}x{height}.png", report)
    page.locator("#theme-toggle").click()
    assert page.locator("html").get_attribute("data-theme") == "paper"
    checks.append({"name": "two authored themes, two desktop viewports, >60% measured uncovered canvas, T0–16 opening", "ok": True})

    # Ordinary input is normal; changing the permitted droplet exposes the fault.
    page.locator("#primary-action").click()
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    page.locator('#input-controls [data-port="release"]').fill("5")
    page.locator('#input-controls [data-port="release"]').press("Tab")
    assert page.locator("#primary-action").get_attribute("data-action") == "replay"
    page.locator("#primary-action").click()
    page.wait_for_function("RILL_INSPECT().comparison?.equal === false")
    assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.witness)") is True
    assert page.locator("#primary-action").get_attribute("data-action") == "divergence"
    assert not page.locator("#toolbelt").is_visible()
    page.wait_for_function("RILL_INSPECT().studio.outputHits.length === 2")
    output = page.evaluate("RILL_INSPECT().studio.outputHits.find(h=>h.branch==='a')")
    field = page.locator("#field").bounding_box()
    page.mouse.click(field["x"] + output["x"], field["y"] + output["y"])
    page.wait_for_function("RILL_INSPECT().evidence?.complete && RILL_INSPECT().evidence.count > 0")
    capture(page, screenshots, "studio-output-ancestry.png", report)
    checks.append({"name": "0→5 real input exposes A12/B7; actual output badge opens its engine ancestry", "ok": True})

    page.locator("#primary-action").click()
    assert page.evaluate("RILL_INSPECT().studio.repairMode") is True
    assert page.locator("#toolbelt").is_visible()
    assert page.evaluate("RILL_INSPECT().selected") == {"x": 9, "y": 8}
    page.locator('[data-replace="hold"]').click()
    assert page.locator("#primary-action").get_attribute("data-action") == "verify"
    studio_geometry(page, report, "first-repair-popover-1280")
    result = studio_verify(page)
    assert result["passed"] == 190
    capture(page, screenshots, "studio-first-repair.png", report)
    checks.append({"name": "stage action leads into real grid repair and 190/190 Worker verdict", "ok": True})

    # Return to the repaired grid and exercise undo/redo through their actual UI.
    page.locator("#repair-toggle").click()
    page.locator("#undo").click()
    assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.repaired)") is False
    page.locator("#redo").click()
    assert page.locator("#primary-action").get_attribute("data-action") == "verify"
    studio_verify(page)
    page.locator("#close-cell").click()
    checks.append({"name": "undo and redo survive the staged repair workflow", "ok": True})

    # Time-window controls act on the optical scale, not the engine budget.
    initial_window = page.evaluate("RILL_INSPECT().studio.timelineWindow")
    page.locator("#timeline-zoom-in").click()
    zoomed = page.evaluate("RILL_INSPECT().studio.timelineWindow")
    assert zoomed["end"] - zoomed["start"] < initial_window["end"] - initial_window["start"]
    page.locator("#timeline-pan-right").click()
    assert page.evaluate("RILL_INSPECT().studio.timelineWindow.start") > zoomed["start"]
    page.locator("#timeline-fit").click()
    page.locator("#scope-toggle").click()
    if page.locator("#timeline").is_visible():
        page.locator("#scope-toggle").click()
    assert not page.locator("#timeline").is_visible()
    page.locator("#scope-toggle").click()
    assert page.locator("#timeline").is_visible()
    checks.append({"name": "chronograph optical zoom, pan, fit and collapse work without changing the machine", "ok": True})

    # RILLX1 remains a real export/re-import, reached directly from the top bar.
    before = page.evaluate("RILL_INSPECT()")
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-export").click()
    title = "Studio smoke · a repaired permission chamber"
    note = "The visual instrument changed; the saved physical experiment did not."
    page.locator("#specimen-title").fill(title)
    page.locator("#specimen-note").fill(note)
    code = page.locator("#specimen-code").input_value()
    assert code.startswith("RILLX1:")
    page.locator("#modal-close").click()
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    page.locator("#blueprint-code").fill(code)
    page.locator("#do-import").click()
    assert page.evaluate("RILL_INSPECT().mode") == "sketch"
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    assert page.evaluate("RILL_INSPECT().cursor") == before["cursor"]
    assert page.evaluate("RILL_INSPECT().horizon") == before["horizon"]
    assert page.locator("#work-name").inner_text() == title
    checks.append({"name": "top-level specimen cabinet exports and regenerates unchanged RILLX1 semantics", "ok": True})

    # Remaining investigations: true ordinary agreement, witness, and repair.
    for index in range(1, 5):
        studio_choose(page, "#tab-investigations", index)
        assert page.locator("#catalog .catalog-item").count() == 5
        assert not page.locator("#toolbelt").is_visible()
        page.locator("#primary-action").click()
        assert page.evaluate("RILL_INSPECT().comparison.equal") is True
        page.locator("#case-hint").click()
        page.locator("#search-witness").click()
        page.locator("#load-witness").wait_for(state="visible", timeout=30000)
        page.locator("#load-witness").click()
        assert page.evaluate("RILL_INSPECT().comparison.equal") is False
        if index == 1:
            page.locator("#primary-action").click()
            page.locator('[data-replace="cross"]').click()
        elif index == 2:
            page.locator("#primary-action").click()
            commit_parameter(page, 31)
        else:
            page.locator("#case-reference").click()
            page.locator("#reveal-reference").click()
        result = studio_verify(page)
        checks.append({"name": "remaining investigation ordinary, witness and real repair through Studio", "ok": True,
                       "case": page.evaluate("RILL_INSPECT().id"), "assertions": result["passed"]})

    page.locator("#edit-schedule").click()
    page.locator("#experiment-budget").fill("10000")
    page.locator("#apply-schedule").click()
    assert page.evaluate("RILL_INSPECT().tick") == 10000
    assert len(page.evaluate("RILL_INSPECT().outputs")) == 1115
    assert page.evaluate("RILL_INSPECT().faults") == []
    page.locator("#phase-palimpsest").click()
    capture(page, screenshots, "studio-afterphase-10000.png", report)
    checks.append({"name": "event-derived afterphase renders the unchanged 10000-tick run", "ok": True})

    # Every old machine and every old campaign remains one visible top-tab away.
    for index in range(5):
        studio_choose(page, "#tab-masters", index)
        assert page.evaluate("RILL_INSPECT().mode") == "master"
        assert page.evaluate("RILL_INSPECT().cells") > 0
        page.locator("#step").click()
        assert page.evaluate("RILL_INSPECT().tick") == 1
        assert page.evaluate("RILL_INSPECT().faults") == []
    studio_choose(page, "#tab-masters", 0)
    capture(page, screenshots, "studio-original-mux.png", report)
    for index in range(6):
        studio_choose(page, "#tab-campaign", index)
        assert page.locator("#toolbelt").is_visible()
        page.locator("#show-reference").click()
        result = studio_verify(page, investigation=False)
        checks.append({"name": "original campaign reference and Worker verification in Studio", "ok": True,
                       "case": page.evaluate("RILL_INSPECT().id"), "assertions": result["passed"]})
    studio_geometry(page, report, "campaign-1280")
    capture(page, screenshots, "studio-original-campaign.png", report)
    assert page.locator(".top-nav button.active").count() == 1
    checks.append({"name": "five masters, six campaign references and all four top-level modes reachable", "ok": True})
    # This assertion is about the actual exposed controller state, not whether a
    # human listener finds the timbre pleasing.
    page.locator("#sound-toggle").click()
    assert page.locator("#sound-toggle").get_attribute("aria-pressed") == "true"
    page.locator("#sound-toggle").click()
    assert page.locator("#sound-toggle").get_attribute("aria-pressed") == "false"
    checks.append({"name": "default-on foley has a reachable mute switch", "ok": True})


def verify_repair(page):
    page.locator("#verify").click()
    page.wait_for_function(
        "!RILL_INSPECT().verifying && RILL_INSPECT().lastVerification !== null && document.querySelector('#modal').open",
        timeout=90000,
    )
    result = page.evaluate("RILL_INSPECT().lastVerification")
    assert result["ok"] is True, result
    assert result["passed"] == result["total"], result
    assert page.locator("#modal-content h2.pass").count() == 1
    assert page.evaluate("RILL_INSPECT().caseProgress.solved") is True
    page.locator("#return-to-case").click()
    return result


def focus_repair(page, x, y):
    """The control cycles through patches, so identify the actual selected cell."""
    for _ in range(4):
        selected = page.evaluate("RILL_INSPECT().selected")
        if selected and selected["x"] == x and selected["y"] == y:
            return
        page.locator("#case-focus").click()
    raise AssertionError(f"Could not focus repair cell ({x}, {y})")


def commit_parameter(page, value):
    old_history = page.evaluate("RILL_INSPECT().history")
    field = page.locator("#tile-param")
    assert field.is_enabled()
    field.fill(str(value))
    # Explicit application also works in automation clients whose fill does not
    # dispatch the native blur/change event. A visible number alone is not proof.
    page.locator("#apply-tile-param").click()
    page.wait_for_function("RILL_INSPECT().history > " + str(old_history))
    assert page.locator("#tile-param").input_value() == str(value)
    assert page.locator("#undo").is_enabled()


def second_life(page, checks, screenshots, report):
    """Use real controls; RILL_INSPECT is read only and never performs actions."""
    assert page.evaluate("RILL_INSPECT().id") == "01-permission"
    page.locator("#run-experiment").click()
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    capture(page, screenshots, "v2-first-investigation.png", report)
    page.locator("#edit-schedule").click()
    page.locator('[data-value-index="1"]').fill("5")
    page.locator("#apply-schedule").click()
    assert page.evaluate("RILL_INSPECT().comparison.equal") is False
    assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.witness)") is True
    checks.append({"name": "manual experiment exposes concealed failure", "ok": True})

    page.locator("#jump-divergence").click()
    state = page.evaluate("RILL_INSPECT()")
    assert state["evidence"]["complete"] is True and state["evidence"]["count"] > 0
    before = state["cursor"]
    page.locator("#back-step").click()
    assert page.evaluate("RILL_INSPECT().cursor") == before - 1
    page.locator("#time-cursor").focus()
    page.keyboard.press("Home")
    page.wait_for_function("RILL_INSPECT().cursor === 0")
    checks.append({"name": "event provenance, reverse step, timeline rewind", "ok": True})
    page.locator("#run-experiment").click()
    focus_repair(page, 9, 8)
    page.locator('[data-tool="hold"]').click()
    page.locator("#field").focus()
    page.keyboard.press("Enter")
    verify_repair(page)
    capture(page, screenshots, "v2-manual-repair.png", report)
    page.locator("#undo").click()
    page.locator("#run-experiment").click()
    assert page.evaluate("RILL_INSPECT().comparison.equal") is False
    assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.repaired)") is False
    page.locator("#redo").click()
    page.locator("#run-experiment").click()
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    checks.append({"name": "actual tile repair, Worker judge, undo/redo invalidates stale verdict", "ok": True})

    page.locator("#back-step").click()
    before_export = page.evaluate("RILL_INSPECT()")
    page.locator("#specimen-export").click()
    title = "Portable smoke: a repaired permission chamber"
    note = "Same grid, same timed inputs; the past cursor is distinct from the observation horizon."
    page.locator("#specimen-title").fill(title)
    page.locator("#specimen-note").fill(note)
    code = page.locator("#specimen-code").input_value()
    assert code.startswith("RILLX1:")
    page.locator("#modal-close").click()
    page.locator("#import").click()
    page.locator("#blueprint-code").fill(code)
    page.locator("#do-import").click()
    assert page.evaluate("RILL_INSPECT().mode") == "sketch"
    assert page.evaluate("RILL_INSPECT().comparison.equal") is True
    assert page.evaluate("RILL_INSPECT().inputs[1].value") == 5
    assert page.evaluate("RILL_INSPECT().cursor") == before_export["cursor"]
    assert page.evaluate("RILL_INSPECT().horizon") == before_export["horizon"]
    assert page.locator("#work-name").inner_text() == title
    page.locator("#specimen-export").click()
    assert page.locator("#specimen-title").input_value() == title
    assert page.locator("#specimen-note").input_value() == note
    page.locator("#modal-close").click()
    checks.append({"name": "specimen exported and reimported through real UI", "ok": True})

    page.locator("#tab-investigations").click()
    assert page.locator("#catalog .catalog-item").count() == 5
    for i in range(1, 5):
        page.locator("#catalog .catalog-item").nth(i).click()
        page.locator("#demo").click()
        page.locator("#run-experiment").click()
        assert page.evaluate("RILL_INSPECT().comparison.equal") is True
        if i in (2, 3):
            page.locator("#edit-schedule").click()
            page.locator("#experiment-budget").fill("141" if i == 2 else "388")
            page.locator("#apply-schedule").click()
            assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.witness)") is False
            assert page.evaluate("RILL_INSPECT().comparison.pending") is True
            checks.append({"name": "short transient prefix earns no false sequence witness", "ok": True,
                           "case": page.evaluate("RILL_INSPECT().id")})
        page.locator("#case-hint").click()
        page.locator("#search-witness").click()
        page.locator("#load-witness").wait_for(state="visible", timeout=30000)
        assert "[object Object]" not in page.locator("#modal-content").inner_text()
        page.locator("#load-witness").click()
        assert page.evaluate("RILL_INSPECT().comparison.equal") is False
        assert page.evaluate("Boolean(RILL_INSPECT().caseProgress.witness)") is True
        if i == 1:
            focus_repair(page, 6, 6)
            page.locator('[data-replace="cross"]').click()
            verify_repair(page)
            checks.append({"name": "inspector material replacement repairs actual crossing", "ok": True})
        elif i == 2:
            focus_repair(page, 19, 10)
            commit_parameter(page, 31)
            result = verify_repair(page)
            assert result["passed"] == 375
            page.locator("#run-experiment").click()
            assert page.evaluate("RILL_INSPECT().comparison.equal") is True
            capture(page, screenshots, "v2-delay-repair.png", report)
            checks.append({"name": "committed delay edit repairs overtaking and passes 375 assertions", "ok": True})
        else:
            page.locator("#case-reference").click()
            page.locator("#reveal-reference").click()
            verify_repair(page)
            assert page.evaluate("RILL_INSPECT().caseProgress.studied") is True
            checks.append({"name": "new case reference is verified after actual witness", "ok": True,
                           "case": page.evaluate("RILL_INSPECT().id")})

    page.locator("#edit-schedule").click()
    page.locator("#experiment-budget").fill("10000")
    page.locator("#apply-schedule").click()
    assert page.evaluate("RILL_INSPECT().tick") == 10000
    assert len(page.evaluate("RILL_INSPECT().outputs")) == 1115
    assert page.evaluate("RILL_INSPECT().faults") == []
    page.locator("#phase-palimpsest").click()
    capture(page, screenshots, "v2-afterphase-10000.png", report)
    # Sample visible presentation while resuming a dense part of the same real run.
    slider = page.locator("#time-cursor").bounding_box()
    page.mouse.click(slider["x"] + slider["width"] * .85, slider["y"] + slider["height"] / 2)
    page.wait_for_function("RILL_INSPECT().tick >= 8000 && RILL_INSPECT().tick < 9000")
    page.locator("#speed").focus()
    page.keyboard.press("End")
    page.locator("#play").click()
    frames = page.evaluate("""async () => {
        const times = []; await new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('No 120-frame presentation sample within 15 seconds')), 15000);
          const frame = now => { times.push(now); if (times.length === 121) { clearTimeout(deadline); resolve(); } else requestAnimationFrame(frame); };
          requestAnimationFrame(frame);
        });
        const intervals = times.slice(1).map((v,i)=>v-times[i]).sort((a,b)=>a-b);
        return {samples:intervals.length, meanMs:intervals.reduce((a,b)=>a+b,0)/intervals.length,
                p95Ms:intervals[Math.ceil(intervals.length*.95)-1], maxMs:intervals.at(-1)};
    }""")
    if "运行" not in page.locator("#play").inner_text():
        page.locator("#play").click()
    report["presentationSample"] = {**frames, "context": "afterphase, around tick 8500, 1600x1000, 240 simulated ticks/s; this is a bounded measurement, not a universal FPS guarantee",
                                    "engineRendering": page.evaluate("RILL_INSPECT().rendering")}
    page.locator("#run-experiment").click()
    checks.append({"name": "actual 10000-tick recurrent experiment and event-derived afterphase view", "ok": True})
    page.locator("#trace-table").click()
    runtime = json.loads(page.locator("#runtime-report").inner_text())
    assert runtime["clock"] == 10000
    assert runtime["rendering"]["frames"] > 0
    assert runtime["rendering"]["frames"] <= runtime["rendering"]["retainedFrameLimit"]
    report["runtimeAtLongRun"] = runtime
    page.locator("#modal-close").click()
    # Choosing a material must return from the projection to the editable grid.
    page.locator('[data-tool="delay"]').click()
    assert page.locator("#phase-palimpsest").get_attribute("aria-pressed") == "false"
    checks.append({"name": "runtime measurements are inspectable and drawing tools exit phase view", "ok": True})


def verify_original(page):
    page.locator("#verify").click()
    page.wait_for_function("!RILL_INSPECT().verifying && document.querySelector('#modal').open", timeout=90000)
    assert page.locator("#modal-content h2.pass").count() == 1, page.locator("#modal-content").inner_text()
    assert page.locator("#modal-content .test-result.fail").count() == 0
    passed, total = page.locator("#modal-content .test-summary b").first.inner_text().split("/")
    assert int(passed) == int(total) and int(total) > 0
    page.locator("#modal-close").click()
    return int(total)


def original_workbench(page, checks, screenshots, is_v2, report):
    state = page.evaluate("RILL_INSPECT()")
    assert state["id"] == "mux" and state["cells"] == 388, state
    checks.append({"name": "original MUX loads from offline bundle", "ok": True, "state": state})
    page.locator("#step").click()
    assert page.evaluate("RILL_INSPECT().tick") == 1
    page.locator("#reset").click()
    page.locator("#speed").focus()
    page.keyboard.press("End")
    page.locator("#play").click()
    page.wait_for_function("RILL_INSPECT().outputs.some(e=>e.port==='out' && e.value===12 && e.tick===210)", timeout=15000)
    if "运行" not in page.locator("#play").inner_text():
        page.locator("#play").click()
    state = page.evaluate("RILL_INSPECT()")
    assert not state["faults"], state
    checks.append({"name": "real MUX execution", "ok": True, "state": state})
    capture(page, screenshots, "v2-original-mux.png" if is_v2 else "v1-offline-desktop.png", report)
    total = verify_original(page)
    checks.append({"name": "original MUX Worker verifier", "ok": True, "assertions": total})
    masters = page.locator("#catalog .catalog-item").count()
    assert masters == 5, masters
    for i in range(masters):
        page.locator("#catalog .catalog-item").nth(i).click()
        assert page.evaluate("RILL_INSPECT().mode") == "master"
        assert page.evaluate("RILL_INSPECT().cells") > 0
        assert page.evaluate("RILL_INSPECT().faults") == []
    checks.append({"name": "five master blueprints load", "ok": True, "count": masters})
    page.locator("#tab-campaign").click()
    levels = page.locator("#catalog .catalog-item").count()
    assert levels == 6, levels
    for i in range(levels):
        page.locator("#catalog .catalog-item").nth(i).click()
        assert page.evaluate("RILL_INSPECT().mode") == "campaign"
        assert page.locator("#mission-box").is_visible()
        page.locator("#show-reference").click()
        total = verify_original(page)
        checks.append({"name": "original campaign reference loads and verifies", "ok": True,
                       "case": page.evaluate("RILL_INSPECT().id"), "assertions": total})
    capture(page, screenshots, "v2-original-campaign.png" if is_v2 else "v1-offline-campaign.png", report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", default="dist/RILL-Studio.html", help="Final single-file HTML (default: dist/RILL-Studio.html)")
    parser.add_argument("--report-dir", default="reports/browser", help="JSON receipt directory")
    parser.add_argument("--screenshots", default="artifacts/browser", help="Actual screenshots directory")
    parser.add_argument("--browser", help="Chromium executable; otherwise use system Chromium or Playwright's installed browser")
    args = parser.parse_args()
    html = Path(args.html).resolve()
    report_dir = Path(args.report_dir).resolve()
    screenshots = Path(args.screenshots).resolve()
    report_dir.mkdir(parents=True, exist_ok=True)
    screenshots.mkdir(parents=True, exist_ok=True)
    errors, page_errors, failed, remote, checks = [], [], [], [], []
    report = {
        "schema": "rill-browser-smoke/1", "file": str(html),
        "startedAt": datetime.now(timezone.utc).isoformat(),
        "platform": platform.platform(), "headless": True,
        "urlScheme": "file", "viewport": {"width": 1440, "height": 900},
        "pageOpened": False, "status": "not-started", "ok": False,
    }
    playwright = browser = page = None
    phase, exit_code = "input", 2
    try:
        report["sha256"] = hashlib.sha256(html.read_bytes()).hexdigest()
        phase = "runner"
        from playwright.sync_api import sync_playwright

        playwright = sync_playwright().start()
        executable = args.browser or shutil.which("chromium") or shutil.which("chromium-browser")
        launch_options = {"headless": True}
        if executable:
            launch_options["executable_path"] = executable
        report["browserExecutable"] = executable or "Playwright-managed Chromium"
        phase = "launch"
        browser = playwright.chromium.launch(**launch_options)
        report["browser"] = browser.version
        context = browser.new_context(viewport=report["viewport"], device_scale_factor=1)
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.on("requestfailed", lambda req: failed.append({"url": req.url, "error": req.failure}))
        page.on("request", lambda req: remote.append(req.url) if req.url.startswith(("http:", "https:")) else None)
        phase, exit_code = "navigation", 1
        page.goto(html.as_uri(), wait_until="load")
        report["pageOpened"] = True
        page.wait_for_function("typeof RILL_INSPECT === 'function'")
        phase = "interactions"
        is_v2 = page.locator("#tab-investigations").count() > 0
        is_studio = page.locator("#primary-action").count() > 0
        is_quiet = page.locator("#atmosphere-toggle").count() > 0
        report["edition"] = "quiet-architecture" if is_quiet else "studio-cut" if is_studio else "second-life" if is_v2 else "original"
        checks.append({"name": "offline application boots", "ok": True})
        if is_quiet:
            spec = importlib.util.spec_from_file_location("rill_quiet_smoke", Path(__file__).with_name("quiet-browser-smoke.py"))
            quiet = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(quiet)
            quiet.quiet_architecture(page, checks, screenshots, report)
        elif is_studio:
            studio_cut(page, checks, screenshots, report)
        else:
            report["viewport"] = {"width": 1600, "height": 1000}
            page.set_viewport_size(report["viewport"])
            if is_v2:
                second_life(page, checks, screenshots, report)
                page.locator("#tab-masters").click()
            original_workbench(page, checks, screenshots, is_v2, report)
        report["ok"] = not errors and not page_errors and not failed and not remote
        report["status"] = "passed" if report["ok"] else "failed-resource-or-console-check"
        exit_code = 0 if report["ok"] else 1
    except Exception as error:
        report["error"] = {"phase": phase, "type": type(error).__name__, "message": str(error)}
        report["status"] = "blocked-before-page-load" if phase in ("runner", "launch") else "failed-" + phase
        if page is not None and report["pageOpened"]:
            try:
                report["stateAtFailure"] = page.evaluate("typeof RILL_INSPECT === 'function' ? RILL_INSPECT() : null")
                page.screenshot(path=str(screenshots / "failure.png"), full_page=True)
                report["failureScreenshot"] = str(screenshots / "failure.png")
            except Exception as capture_error:
                report["failureCaptureError"] = str(capture_error)
    finally:
        if browser is not None:
            try:
                browser.close()
            except Exception as close_error:
                report["browserCloseError"] = str(close_error)
        if playwright is not None:
            try:
                playwright.stop()
            except Exception as stop_error:
                report["runnerStopError"] = str(stop_error)
        report.update({"finishedAt": datetime.now(timezone.utc).isoformat(), "checks": checks,
                       "consoleErrors": errors, "pageErrors": page_errors,
                       "failedRequests": failed, "remoteRequests": remote, "exitCode": exit_code})
        output = report_dir / "browser-smoke.json"
        output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
        print(json.dumps({"ok": report["ok"], "status": report["status"], "checks": len(checks),
                          "pageOpened": report["pageOpened"], "report": str(output)}, ensure_ascii=False))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
