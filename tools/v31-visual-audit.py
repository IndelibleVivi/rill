#!/usr/bin/env python3
"""Audit RILL 3.1 in bundled Playwright Chromium. Build dist/ before running."""

import argparse
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import re
from struct import unpack
from traceback import extract_tb

try:
    from playwright.sync_api import expect, sync_playwright
except ModuleNotFoundError as error:
    if error.name != "playwright":
        raise
    raise SystemExit("Run python3 -m pip install playwright, then python3 -m playwright install --only-shell chromium.") from error


ROOT = Path(__file__).resolve().parents[1]
DESKTOP = {"width": 1440, "height": 900}
NARROW = {"width": 1024, "height": 768}
ZH = "RILL-Studio.html"
EN = "RILL-Studio-en.html"
STAGES = {"twin": "twin-sevens", "tides": "three-tides", "silent": "silent-starvation"}
BUILT_ASSETS = (ZH, EN, "index.html", "en.html", "bundle.js", "style.css", "worker.js")
SCREENSHOTS = {
    "01-zh-home-twin-sevens-light": DESKTOP,
    "02-zh-home-twin-sevens-dark": DESKTOP,
    "03-zh-home-three-tides-phase": DESKTOP,
    "04-zh-home-silent-starvation": DESKTOP,
    "05-zh-narrow-1024": NARROW,
    "06-en-home-twin-sevens": DESKTOP,
}

LAYOUT = r"""() => {
  const viewport = {left: 0, top: 0, right: innerWidth, bottom: innerHeight};
  const field = document.querySelector('#field');
  const intersection = (a,b) => ({left: Math.max(a.left,b.left), top: Math.max(a.top,b.top),
    right: Math.min(a.right,b.right), bottom: Math.min(a.bottom,b.bottom)});
  const area = r => Math.max(0,r.right-r.left)*Math.max(0,r.bottom-r.top);
  const elements = (selector) => [...document.querySelectorAll(selector)];
  const key = (e) => e.id || e.getAttribute('aria-label') || e.dataset.auditOccluder || e.innerText?.trim().slice(0,60) || e.tagName;
  function visible(e) {
    return e.getClientRects().length && e.checkVisibility({opacityProperty:true,visibilityProperty:true});
  }
  function clipped(e,rect,scrollViewport=viewport) {
    let box = intersection(rect,scrollViewport);
    for (let p=e.parentElement; p && p!==document.body; p=p.parentElement) {
      const style=getComputedStyle(p);
      if (!/(auto|scroll|hidden|clip)/.test(style.overflowX+' '+style.overflowY)) continue;
      const b=p.getBoundingClientRect();
      box=intersection(box,{
        left:style.overflowX==='visible'?-Infinity:b.left+p.clientLeft,
        right:style.overflowX==='visible'?Infinity:b.left+p.clientLeft+p.clientWidth,
        top:style.overflowY==='visible'?-Infinity:b.top+p.clientTop,
        bottom:style.overflowY==='visible'?Infinity:b.top+p.clientTop+p.clientHeight,
      });
    }
    return box;
  }
  function union(boxes) {
    const xs = [...new Set(boxes.flatMap(r=>[r.left,r.right]))].sort((a,b)=>a-b);
    let sum=0;
    for (let i=1;i<xs.length;i++) {
      const spans=boxes.filter(r=>r.left<xs[i] && r.right>xs[i-1]).sort((a,b)=>a.top-b.top);
      let covered=0,end=-Infinity;
      for (const r of spans) {
        covered+=Math.max(0,r.bottom-Math.max(end,r.top));
        end=Math.max(end,r.bottom);
      }
      sum+=covered*(xs[i]-xs[i-1]);
    }
    return sum;
  }
  const canvasRect=intersection(field.getBoundingClientRect(),viewport);
  const rect = r => ['left','top','right','bottom'].map(k=>Math.round(r[k]*100)/100);
  // Include each visible painted island. Union removes double-counting for nested islands.
  const candidates=elements('[data-audit-occluder],#stage-switch,#stage-status,#quick-parts,#fault-banner,#field-hint,.toast.show');
  const obstacles=[];
  for (const e of new Set(candidates)) {
    if (!visible(e) || e.getAttribute('aria-hidden')==='true') continue;
    const box=clipped(e,e.getBoundingClientRect(),canvasRect);
    if (area(box)) obstacles.push({name:key(e),box});
  }
  const state=RILL_INSPECT();
  const phase=state.studio.layout.phaseRect;
  if (state.studio.rendered?.phase && phase) {
    const fieldBox=field.getBoundingClientRect();
    const left=fieldBox.left+phase.x, top=fieldBox.top+phase.y;
    const box=intersection({left,top,right:left+phase.width,bottom:top+phase.height},canvasRect);
    if (area(box)) obstacles.push({name:'painted-phase-panel',box});
  }
  const controls=elements('#app button,#app input,#app select,#app summary,#app a[href],#app textarea');
  const overflow=[], covered=[];
  const measure=document.createElement('canvas').getContext('2d');
  let controlCount=0;
  for (const e of controls) {
    if (!visible(e)) continue;
    const box=e.getBoundingClientRect(), exposed=clipped(e,box);
    if (!area(exposed)) continue;
    controlCount++;
    const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
    for (let text=walker.nextNode();text;text=walker.nextNode()) {
      if (!text.textContent.trim() || !visible(text.parentElement)) continue;
      const range=new Range(); range.selectNodeContents(text);
      const style=getComputedStyle(text.parentElement);
      measure.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(' ');
      const fit=measure.measureText(text.textContent.trim());
      const ink=[...range.getClientRects()].map(r=>{
        const baseline=r.top+fit.fontBoundingBoxAscent;
        const deltaX=Math.max(0,r.width-fit.width)/2;
        return {
          left:r.left+deltaX-fit.actualBoundingBoxLeft,
          right:Math.min(r.right,r.left+deltaX+fit.actualBoundingBoxRight),
          top:baseline-fit.actualBoundingBoxAscent,
          bottom:baseline+fit.actualBoundingBoxDescent,
        };
      });
      if (ink.some(r=>r.left<exposed.left-1 || r.right>exposed.right+1 ||
        r.top<exposed.top-1 || r.bottom>exposed.bottom+1)) {
        overflow.push({control:key(e),text:text.textContent.trim(),box:rect(box),ink:ink.map(rect)});
      }
    }
    // Sample the visible control interior, including the parts away from its center.
    const hits=[];
    for (const fx of [.2,.5,.8]) for (const fy of [.3,.5,.7]) {
      const x=exposed.left+(exposed.right-exposed.left)*fx, y=exposed.top+(exposed.bottom-exposed.top)*fy;
      const top=document.elementFromPoint(x,y);
      if (top && !top.contains(e) && !e.contains(top)) hits.push(key(top));
    }
    if (hits.length) covered.push({control:key(e),hitCount:hits.length,by:[...new Set(hits)]});
  }
  const scroller=document.scrollingElement;
  const scroll={x:Math.max(scroller.scrollWidth,document.body.scrollWidth)-innerWidth,
    y:Math.max(scroller.scrollHeight,document.body.scrollHeight)-innerHeight};
  const canvasArea=area(canvasRect), obstruction=union(obstacles.map(o=>o.box));
  const coreOcclusions=[];
  if (state.studio.stageKind) {
    const {x,y,scale}=state.studio.camera, fieldBox=field.getBoundingClientRect();
    for (const cell of state.cellsDetail) {
      const px=fieldBox.left+x+(cell.x+.5)*scale, py=fieldBox.top+y+(cell.y+.5)*scale;
      const inside=(r)=>px>=r.left&&px<r.right&&py>=r.top&&py<r.bottom;
      const occluders=obstacles.filter(o=>inside(o.box)).map(o=>o.name);
      if (!inside(canvasRect)) occluders.push('viewport edge');
      if (occluders.length) coreOcclusions.push({cell:[cell.x,cell.y],occluders});
    }
  }
  return {viewport:[innerWidth,innerHeight],canvas:rect(canvasRect),canvasArea,
    occludedArea:Math.round(obstruction),unoccludedPercent:100*(canvasArea-obstruction)/(innerWidth*innerHeight),
    occluders:obstacles.map(o=>({name:o.name,rect:rect(o.box)})), scroll, controlCount, overflow, covered, coreOcclusions};
}"""


def rect_position(page, x, y):
    field = page.locator("#field").bounding_box()
    return field["x"] + x, field["y"] + y


def read(page, expression="s"):
    return page.evaluate(f"() => {{ const s=RILL_INSPECT(); return {expression}; }}")


def wait_state(page, expression, timeout=20000):
    page.wait_for_function(f"() => {{ const s=RILL_INSPECT(); return {expression}; }}", timeout=timeout)


def settle(page):
    page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")


def cell_at(page, x, y):
    cell = read(page, f"s.cellsDetail.find(c => c.x === {x} && c.y === {y})")
    assert cell is not None, (x, y)
    return cell


def cell_position(page, x, y):
    cam = read(page, "s.studio.camera")
    return rect_position(page, cam["x"] + (x + 0.5) * cam["scale"], cam["y"] + (y + 0.5) * cam["scale"])


def assert_field_target(page, point):
    assert page.evaluate("([x,y]) => document.elementFromPoint(x,y)?.id === 'field'", point), point


def rect_clearance(a, b):
    dx = max(0, a["x"] - b["x"] - b["width"], b["x"] - a["x"] - a["width"])
    dy = max(0, a["y"] - b["y"] - b["height"], b["y"] - a["y"] - a["height"])
    return (dx * dx + dy * dy) ** 0.5


def phase_fit(page, enabled):
    phase = page.locator("#phase-view")
    expect(phase).to_be_visible()
    expect(phase).to_be_enabled()
    expect(phase).to_have_attribute("aria-pressed", str(enabled).lower())
    if enabled:
        wait_state(page, "s.studio.rendered?.phase?.dial && s.studio.layout.phaseRect")
    else:
        wait_state(page, "!s.studio.rendered?.phase && !s.studio.layout.phaseRect")
    settle(page)
    fit = read(page, """({camera:s.studio.camera,fitted:s.studio.cameraFitted,circuit:s.studio.rendered.circuitBounds,
        plate:s.studio.layout.plate,phase:s.studio.layout.phaseRect,dial:s.studio.rendered.phase?.dial?.diameter ?? null})""")
    assert fit["fitted"] and fit["circuit"] and fit["plate"], fit
    circuit, plate = fit["circuit"], fit["plate"]
    circuit_center = circuit["x"] + circuit["width"] / 2
    plate_center = plate["x"] + plate["width"] / 2
    assert abs(circuit_center - plate_center) <= 1, fit
    if enabled:
        assert rect_clearance(circuit, fit["phase"]) >= 2, fit
        assert rect_clearance(plate, fit["phase"]) >= 8, fit
    else:
        assert abs(plate_center - page.viewport_size["width"] / 2) <= 1, fit
    return fit


def phase_roundtrip(page, enabled):
    phase_fit(page, enabled)
    if read(page, "s.studio.running"):
        page.locator("#play").click()
    wait_state(page, "!s.studio.running")
    initial = phase_fit(page, enabled)
    tick = read(page, "s.tick")
    phase = page.locator("#phase-view")
    phase.click()
    toggled = phase_fit(page, not enabled)
    closed, opened = (toggled, initial) if enabled else (initial, toggled)
    assert opened["plate"]["width"] < closed["plate"]["width"] and opened["camera"] != closed["camera"]
    assert read(page, "s.tick") == tick
    phase.click()
    restored = phase_fit(page, enabled)
    assert read(page, "s.tick") == tick
    assert restored == initial, (initial, restored)
    return {"default": initial, "toggled": toggled, "restored": restored, "tick": tick}


def choose_stage(page, key):
    choice = page.locator(f'#stage-switch [data-stage-kind="{key}"]')
    expect(choice).to_be_visible()
    choice.click()
    wait_state(page, f"s.studio.stageKind === '{key}' && s.studio.rendered?.stage?.kind === '{key}'")
    assert page.url.endswith(f"#stage/{STAGES[key]}"), page.url.split("#")[-1]
    settle(page)


def screenshot(page, out, result, name):
    name_with_extension = name + ".png"
    png = page.screenshot(path=out / name_with_extension, animations="disabled")
    width, height = unpack(">II", png[16:24])
    dimensions = {"width": width, "height": height}
    assert dimensions == SCREENSHOTS[name], (name, dimensions)
    result.setdefault("screenshots", {})[name_with_extension] = dimensions


def layout(page, result, key, minimum=80):
    settle(page)
    metrics = page.evaluate(LAYOUT)
    percent = metrics["unoccludedPercent"]
    metrics["unoccludedPercent"] = round(percent, 2)
    result.setdefault("layouts", {})[key] = metrics
    problems = []
    if percent < minimum:
        problems.append(f"unoccluded {metrics['unoccludedPercent']}% < {minimum}%")
    if max(metrics["scroll"].values()) > 0:
        problems.append(f"document scroll {metrics['scroll']}")
    if metrics["overflow"]:
        problems.append(f"clipped control labels {metrics['overflow']}")
    if metrics["covered"]:
        problems.append(f"obscured controls {metrics['covered']}")
    if metrics["coreOcclusions"]:
        problems.append(f"occluded machine cells {metrics['coreOcclusions']}")
    if problems:
        result.setdefault("issues", []).append(f"{key}: {'; '.join(problems)}")


def english(page):
    violations = page.evaluate(r"""() => {
      const root=document.querySelector('#app');
      const out=/\p{Script=Han}/u.test(root.innerText) ? ['visible text'] : [];
      for(const e of root.querySelectorAll('[title],[aria-label],[placeholder]')) {
        if(!e.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue;
        for(const attr of ['title','aria-label','placeholder']) {
          const value=e.getAttribute(attr);
          if(value && /\p{Script=Han}/u.test(value)) out.push({id:e.id,attr,value});
        }
      }
      if(/\p{Script=Han}/u.test(JSON.stringify(RILL_INSPECT().studio.rendered))) out.push('canvas labels');
      return out;
    }""")
    assert not violations, violations


def load_default(page, locale):
    expect(page.locator("html")).to_have_attribute("lang", locale)
    expect(page.locator("#app")).to_be_visible()
    expect(page.locator("#stage-switch [data-stage-kind=twin]")).to_be_visible()
    wait_state(page, "s.studio.stageKind === 'twin' && s.studio.rendered?.stage")
    first = read(page, "({tick:s.tick,running:s.studio.running})")
    assert first["running"] and first["tick"] < 28, first
    wait_state(page, "s.tick === 28 && !s.studio.running && s.comparison?.first?.reason === 'lineage'")
    expect(page.locator("#tick-label")).to_have_text(re.compile(r"T\s*0*28$"))
    phase_fit(page, False)
    return first


def twin_evidence(page, result):
    expect(page.locator("#comparison-contract")).to_be_visible()
    for field in ("matchValue", "matchLineage"):
        expect(page.locator(f'[data-match="{field}"]')).to_be_visible()
        expect(page.locator(f'[data-match="{field}"]')).to_be_checked()
    expect(page.locator("#stage-status")).to_have_attribute("data-state", "divergent")
    expect(page.locator("#stage-status")).to_contain_text("T22")
    first = read(page, "s.comparison.first")
    assert first["reason"] == "lineage", first
    assert first["left"]["value"] == first["right"]["value"] == 7, first
    assert first["observedAt"] == 22, first
    arrivals = read(page, "s.outputs.filter(e => e.port === 'out').map(e => [e.tick,e.value])")
    assert arrivals == [[22, 7], [23, 7]], arrivals
    timeline = read(page, "s.studio.timelineHits.filter(h=>h.kind==='output')")
    assert sorted((h["branch"], h["event"]["tick"], h["event"]["value"]) for h in timeline) == [
        ("a", 22, 7), ("a", 23, 7), ("b", 22, 7), ("b", 23, 7)
    ], timeline
    marks = read(page, "s.forensicMarks")
    assert marks["complete"] and marks["operations"]["a"]["x"] == 12 and marks["operations"]["a"]["y"] == 5
    camera = read(page, "s.studio.camera")
    if camera["scale"] >= 28:
        left = camera["x"] + 5.5 * camera["scale"]
        right = camera["x"] + 12.5 * camera["scale"]
        guide = read(page, "s.studio.rendered.stage.parameterGuide")
        assert guide and all(left + 3 <= line["x"] and line["x"] + line["width"] <= right - 3
                             for line in guide["lines"]), guide
    result["twin"] = {"contract": read(page, "s.contract"), "tick": 28, "outletArrivals": arrivals,
                      "divergence": first, "status": page.locator("#stage-status").inner_text(),
                      "timelineMarks": timeline, "convergenceEvents": marks["operations"]}


def numbered_sources(page, expected):
    stage = read(page, "s.studio.rendered.stage")
    badges = read(page, "s.studio.outputHits")
    assert len(badges) == len(expected), badges
    source_labels = stage["rootLabels"]
    for branch, value, roots in expected:
        branch_name = branch.upper()
        badge = next(item for item in badges if item["branch"] == branch)
        assert badge["event"]["value"] == value
        data_root = next((root for root in roots if root[0] == "data"))
        frame = data_root[1] + 1
        assert badge["text"] == f"{branch_name} {value} · #{frame}", badge
        assert badge["frame"] == {"origin": f"data#{frame - 1}", "number": frame}, badge
        branch_labels = [label for label in source_labels if label["branch"] == branch]
        assert sorted((label["origin"], label["text"]) for label in branch_labels) == sorted(
            (f"{port}#{index}", f"{branch_name} {port}#{index + 1} · T{tick}") for port, index, tick in roots
        ), branch_labels
        for label in branch_labels:
            assert label["width"] > 0 and label["height"] > 0, label
            assert_field_target(page, rect_position(page, label["x"] + label["width"]/2,
                                                    label["y"] + label["height"]/2))
    return {"outputBadges": badges, "sourceLabels": source_labels}


TWIN_FRAMES = [("a", 7, [("data", 1, 1), ("choice", 1, 1)]), ("b", 7, [("data", 0, 0), ("choice", 0, 0)])]
SILENT_FRAME = [("b", 0, [("data", 0, 0)])]


def twin_arcs(page):
    settle(page)
    stage = read(page, "s.studio.rendered.stage")
    merge = stage["merge"]
    assert (merge["cellX"], merge["cellY"]) == (12, 5) and merge["events"], merge
    assert {event["branch"] for event in merge["events"]} == {"a", "b"}
    assert all(label in merge["label"]["text"] for label in ("12,5", "T19", "T20")), merge
    assert len(merge["rings"]) == 3 and sorted(merge["rings"]) == merge["rings"], merge
    assert_field_target(page, rect_position(page, merge["x"], merge["y"]))
    guide = stage["parameterGuide"]
    assert guide["lines"] and "调节延迟" in guide["text"] and "两滴 7" in guide["text"], guide
    numbering = numbered_sources(page, TWIN_FRAMES)
    badges = numbering["outputBadges"]
    assert [(hit["branch"], hit["event"]["tick"], hit["text"]) for hit in badges] == [
        ("a", 22, "A 7 · #2"), ("b", 22, "B 7 · #1")
    ], badges
    for hit in badges:
        assert_field_target(page, rect_position(page, hit["x"], hit["y"]))
    handles = read(page, "s.studio.rendered.parameterHits.filter(h=>h.editable)")
    assert sorted((h["cellX"], h["cellY"], h["p"]) for h in handles) == [(8, 5, 8), (8, 8, 4)], handles
    for handle in handles:
        assert_field_target(page, rect_position(page, handle["x"] + handle["width"]/2,
                                                handle["y"] + handle["height"]/2))
    paths = [path for path in stage["lineages"] if path["root"]["port"] == "data"]
    assert {path["branch"] for path in paths} == {"a", "b"}, paths
    for path in paths:
        assert bool(path["dash"]) == (path["branch"] == "b")
        assert min(((curve["to"]["x"] - merge["x"]) ** 2 +
                    (curve["to"]["y"] - merge["y"]) ** 2) ** 0.5 for curve in path["curves"]) < 12
    assert len({path["root"]["origin"] for path in paths}) == 2
    ink_samples = page.locator("#field").evaluate("""(canvas,{paths,merge}) => {
      const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
      const image=ctx.getImageData(0,0,w,h).data;
      const colorCanvas=document.createElement('canvas');
      colorCanvas.width=colorCanvas.height=1;
      const colorCtx=colorCanvas.getContext('2d');
      const d=w/canvas.getBoundingClientRect().width;
      const arcs=paths.map(({start,curves,color,branch}) => {
        colorCtx.clearRect(0,0,1,1);
        colorCtx.fillStyle=color;
        colorCtx.fillRect(0,0,1,1);
        const rgb=colorCtx.getImageData(0,0,1,1).data;
        const nearest=(x,y)=>{
          x=Math.round(x*d);y=Math.round(y*d);
          let best=Infinity;
          for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
            if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h) continue;
            const i=((y+dy)*w+x+dx)*4;
            best=Math.min(best,Math.hypot(image[i]-rgb[0],image[i+1]-rgb[1],image[i+2]-rgb[2]));
          }
          return best;
        };
        let samples=0,matched=0,from=start;
        for(const {control1,control2,to} of curves) {
          for(const t of [.25,.5,.75]) {
            const s=1-t;
            const axis=k=>s**3*from[k]+3*s*s*t*control1[k]+3*s*t*t*control2[k]+t**3*to[k];
            if(nearest(axis('x'),axis('y'))<64) matched++;
            samples++;
          }
          from=to;
        }
        return {branch,samples,matched};
      });
      function redTintAt(radius,angle) {
        const x=Math.round((merge.x+radius*Math.cos(angle))*d);
        const y=Math.round((merge.y+radius*Math.sin(angle))*d);
        const i=(y*w+x)*4;
        return image[i]-(image[i+1]+image[i+2])/2;
      }
      const rings=merge.rings.map(radius=>{
        let matched=0;
        const samples=24;
        for(let i=0;i<samples;i++) {
          const angle=(i+.37)*Math.PI*2/samples;
          const ring=Math.max(...[-.55,0,.55].map(offset=>redTintAt(radius+offset,angle)));
          const neighboring=Math.max(redTintAt(radius-2.5,angle),redTintAt(radius+2.5,angle));
          if(ring>neighboring+2) matched++;
        }
        return {radius,samples,matched};
      });
      return {arcs,rings};
    }""", {"paths": paths, "merge": merge})
    assert all(sample["matched"] >= 3 for sample in ink_samples["arcs"]), ink_samples
    assert all(sample["matched"] >= 6 for sample in ink_samples["rings"]), ink_samples
    hit = next(hit for hit in badges if hit["branch"] == "b")
    page.mouse.move(*rect_position(page, hit["x"], hit["y"]))
    wait_state(page, """s.studio.rendered.stage.lineages.some(path => path.branch==='b' && path.emphasized)
        && !s.studio.rendered.stage.lineages.some(path => path.branch==='a' && path.emphasized)""")
    return {"merge": merge, "arcs": paths, "inkSamples": ink_samples,
            **numbering, "parameterHandles": handles, "guide": guide, "hoverEmphasis": "b"}


def drag_parameter(page, x, y, before, after, *, playing=False):
    assert cell_at(page, x, y)["p"] == before
    px, py = cell_position(page, x, y)
    assert_field_target(page, (px, py))
    state_before = read(page, "({tick:s.tick,camera:s.studio.camera,running:s.studio.running})")
    assert state_before["running"] == playing, state_before
    page.mouse.move(px, py)
    page.mouse.down()
    delta = (after - before) * 12
    page.mouse.move(px, py - delta - (1 if delta > 0 else -1), steps=6)
    page.mouse.up()
    wait_state(page, f"s.cellsDetail.find(c => c.x === {x} && c.y === {y}).p === {after}")
    state_after = read(page, "({tick:s.tick,camera:s.studio.camera,edit:s.studio.lastEdit,running:s.studio.running})")
    assert state_after["running"] == playing, (state_before, state_after)
    assert state_after["edit"]["beforeTick"] == state_after["edit"]["afterTick"], state_after
    if playing:
        assert state_after["tick"] >= state_before["tick"], (state_before, state_after)
        wait_state(page, f"s.studio.running && s.tick > {state_after['tick']}")
    else:
        assert state_after["tick"] == state_before["tick"], (state_before, state_after)
    assert state_after["camera"] == state_before["camera"], (state_before, state_after)
    assert state_after["edit"]["ms"] < 16, state_after
    return {"cell": [x, y], "before": before, "after": after, **state_after}


def wheel_parameter(page, x, y, previous, expected):
    assert abs(expected - previous) == 1
    point = cell_position(page, x, y)
    assert_field_target(page, point)
    page.mouse.move(*point)
    tile = f"s.cellsDetail.find(c => c.x === {x} && c.y === {y})"
    before = read(page, f"({{tick:s.tick,camera:s.studio.camera,p:{tile}.p}})")
    assert before["p"] == previous, before
    page.mouse.wheel(0, -120 if expected > previous else 120)
    wait_state(page, f"{tile}.p === {expected}")
    after = read(page, f"({{tick:s.tick,camera:s.studio.camera,p:{tile}.p,edit:s.studio.lastEdit}})")
    assert after["tick"] == before["tick"] and after["camera"] == before["camera"], (before, after)
    assert after["edit"]["ms"] < 16, after
    return {"before": before, "after": after}


def advance_sixty(page):
    current = read(page, "({tick:s.tick,running:s.studio.running})")
    if current["tick"] < 60:
        if not current["running"]:
            page.locator("#play").click()
        wait_state(page, "s.studio.running")
        wait_state(page, "s.tick >= 60")
    if read(page, "s.studio.running"):
        page.locator("#play").click()
    wait_state(page, "!s.studio.running")
    while read(page, "s.tick") > 60:
        page.locator("#back-step").click()
    wait_state(page, "s.tick === 60 && s.studio.rendered?.phase?.dial")
    settle(page)


def square_pixels(page, region):
    return page.locator("#field").evaluate("""(canvas,region) => {
      const r=canvas.getBoundingClientRect(), d=canvas.width/r.width;
      const half=region.diameter/2, x=Math.max(0,Math.round((region.x-half)*d));
      const y=Math.max(0,Math.round((region.y-half)*d));
      const w=Math.min(canvas.width-x,Math.round(region.diameter*d));
      const h=Math.min(canvas.height-y,Math.round(region.diameter*d));
      const data=canvas.getContext('2d').getImageData(x,y,w,h).data;
      return {roi:[x,y,w,h],pixels:[...new Uint32Array(data.buffer)]};
    }""", region)


def changed_pixels(before, after):
    assert before["roi"] == after["roi"]
    return sum(a != b for a, b in zip(before["pixels"], after["pixels"]))


def phase_sample(page, *, paired):
    phase = read(page, "s.studio.rendered.phase")
    assert phase["dial"]["diameter"] >= 200, phase["dial"]
    assert len(phase["points"]) > 2 and phase["chords"], phase
    channels = read(page, "s.phase")
    assert len(channels) == 3 and all(c["a"]["latest"] for c in channels), channels
    assert all(bool(c["b"] and c["b"]["latest"]) == paired for c in channels), channels
    return phase, channels, square_pixels(page, phase["dial"])


def tide_output_badges(page):
    result = page.evaluate("""() => {
      const s=RILL_INSPECT(),camera=s.studio.camera,badges=s.studio.outputHits,collisions=[];
      for (const badge of badges) {
        for (const tile of s.cellsDetail) {
          if (tile.type==='sink' && tile.label===badge.event.port) continue;
          const x=camera.x+(tile.x+.5)*camera.scale,y=camera.y+(tile.y+.5)*camera.scale;
          if (Math.abs(badge.x-x)<(badge.width+camera.scale)/2
            && Math.abs(badge.y-y)<(badge.height+camera.scale)/2) {
            collisions.push({port:badge.event.port,tile:[tile.x,tile.y,tile.type]});
          }
        }
      }
      return {badges,collisions};
    }""")
    assert len(result["badges"]) == 3 and not result["collisions"], result
    assert sorted(badge["text"] for badge in result["badges"]) == ["1", "2", "3"], result
    return result["badges"]


def screenshot_tides(page, out, result, name):
    # Wait for real overlapping arrivals to furnish several chords. The live
    # viewport continues running during the screenshot.
    wait_state(page, """s.studio.running && s.tick >= 162 && s.tick <= 172
        && s.studio.rendered.phase?.chords.length >= 9""")
    frame = read(page, """({tick:s.tick,running:s.studio.running,
        diameter:s.studio.rendered.phase.dial.diameter,chords:s.studio.rendered.phase.chords})""")
    bounds = (150, 180) if page.viewport_size["width"] <= 1024 else (220, 280)
    assert bounds[0] <= frame["diameter"] <= bounds[1], frame["diameter"]
    frame["phaseFit"] = phase_fit(page, True)
    frame["outputBadges"] = tide_output_badges(page)
    screenshot(page, out, result, name)
    assert read(page, "s.studio.running")
    result["livePhaseScreenshot"] = frame


def tides(page, out, result):
    choose_stage(page, "tides")
    wait_state(page, "s.studio.rendered?.phase?.dial")
    phase = read(page, "s.studio.rendered.phase")
    assert phase["dial"]["diameter"] >= 200, phase
    phase_fit(page, True)
    advance_sixty(page)
    layout(page, result, "threeTides")
    original, original_channels, _ = phase_sample(page, paired=False)
    assert [c["a"]["interval"] for c in original_channels] == [11, 13, 17]
    result["tides"] = {"tick": 60, "default": original, "defaultChannels": original_channels,
                       "runtime": read(page, "s.rendering")}

    page.locator("#inspector-toggle").click()
    page.locator("#pin-reference").click()
    page.locator("#inspector-close").click()
    wait_state(page, "s.reference && s.tick === 60 && !s.studio.running")
    settle(page)
    before, channels_before, pixels_before = phase_sample(page, paired=True)
    assert all(c["a"] == c["b"] for c in channels_before), channels_before
    result["tides"].update({"before": before, "channelsBefore": channels_before})
    settle(page)
    assert square_pixels(page, before["dial"]) == pixels_before, "Phase pixels varied on a paused, unchanged control"

    drag = drag_parameter(page, 5, 8, 3, 5)
    settle(page)
    after, channels_after, pixels_after = phase_sample(page, paired=True)
    changed = changed_pixels(pixels_before, pixels_after)
    assert changed > 0, "No pixel changed in the dial after the delay edit"
    assert before["chords"] != after["chords"], "The projected chords did not change"
    assert [c["b"] for c in channels_before] == [c["b"] for c in channels_after], "Reference changed"
    altered = [i for i, (b, a) in enumerate(zip(channels_before, channels_after)) if b["a"] != a["a"]]
    assert len(altered) == 1, altered
    index = altered[0]
    assert channels_before[index]["a"]["interval"] == 11 and channels_after[index]["a"]["interval"] == 13
    assert read(page, "s.rendering.p95WorkMs") < 16
    result["tides"].update({"edit": drag, "after": after, "channelsAfter": channels_after,
                            "changedChannel": index, "changedDialPixels": changed, "dialPixelRegion": pixels_after["roi"]})
    page.locator("#play").click()
    wait_state(page, "s.studio.running && s.tick > 60")
    result["tides"]["runningEdit"] = drag_parameter(page, 5, 8, 5, 4, playing=True)
    choose_stage(page, "twin")
    choose_stage(page, "tides")
    screenshot_tides(page, out, result, "03-zh-home-three-tides-phase")
    layout(page, result, "threeTidesPlaying")


def silent_motion(page, site):
    cam_scale = read(page, "s.studio.camera.scale")
    region = {**site["projected"], "diameter": cam_scale * 2}
    result = {}
    for preference in ("no-preference", "reduce"):
        page.emulate_media(reduced_motion=preference)
        page.wait_for_function("(p) => matchMedia('(prefers-reduced-motion: reduce)').matches === (p === 'reduce')",
                               arg=preference)
        settle(page)
        motion_state = "({tick:s.tick,running:s.studio.running,radius:s.studio.rendered.stage.blocked[0].pulseRadius})"
        readout_before = read(page, motion_state)
        before = square_pixels(page, region)
        page.wait_for_timeout(180)
        after = square_pixels(page, region)
        readout_after = read(page, motion_state)
        assert readout_before["tick"] == readout_after["tick"] == 3
        assert not readout_before["running"] and not readout_after["running"]
        radii = [readout_before["radius"], readout_after["radius"]]
        difference = changed_pixels(before, after)
        assert (radii[0] != radii[1]) == (preference == "no-preference"), (preference, radii)
        assert (difference > 0) == (preference == "no-preference"), (preference, difference)
        result[preference] = {"tick": 3, "region": after["roi"], "changedPixels": difference, "pulseRadii": radii}
    return result


def silent(page, out, result):
    choose_stage(page, "silent")
    wait_state(page, "s.tick === 3 && !s.studio.running && s.comparison?.first")
    result["phase"] = phase_roundtrip(page, False)
    expect(page.locator("#stage-status")).to_be_visible()
    expect(page.locator("#stage-status")).to_have_attribute("data-state", "silent")
    first = read(page, "s.comparison.first")
    assert first["left"] is None and first["right"]["value"] == 0 and first["right"]["tick"] == 2, first
    outlet = read(page, "s.studio.outputHits.find(h=>h.branch==='b' && h.event.tick===2 && h.event.value===0)")
    assert outlet, "No B=0 at T2 projected on canvas"
    status = page.locator("#stage-status").inner_text()
    blocked = read(page, "s.studio.rendered.stage.blocked")
    site = next((site for site in blocked if site["x"] == site["y"] == 3 and site["missingSides"] and site["label"]), None)
    assert site, blocked
    result["silent"] = {"first": first, "status": status, "outletMark": outlet, "blocked": blocked}
    result["silent"].update(numbered_sources(page, SILENT_FRAME))
    result["silent"]["motionPreferences"] = silent_motion(page, site)
    layout(page, result, "silentStarvation")

    prior = cell_at(page, 3, 3)["type"]
    point = cell_position(page, 3, 3)
    assert_field_target(page, point)
    page.mouse.click(*point)
    hold = page.locator('#quick-parts [data-replace="hold"]')
    track = page.locator('#quick-parts [data-replace="track"]')
    expect(hold).to_be_visible()
    expect(track).to_be_visible()
    expect(hold).to_have_attribute("aria-pressed", "true")
    expect(track).to_have_attribute("aria-pressed", "false")
    page.mouse.move(0, 0)
    expect(page.locator("#material-hint")).to_be_hidden()
    settle(page)
    site = read(page, "s.studio.rendered.stage.blocked.find(site=>site.x===3 && site.y===3)")
    waiting = site["waitingValue"]
    assert waiting and waiting["text"] == "0" and waiting["width"] > 0, site
    clearance = {"repairFrame": rect_clearance(waiting, site["repairRect"]),
                 "waitingLabel": rect_clearance(waiting, site["label"])}
    assert min(clearance.values()) >= 2, (clearance, site)
    result["silent"]["waitingZero"] = {"value": waiting, "clearanceCssPx": clearance}
    screenshot(page, out, result, "04-zh-home-silent-starvation")
    layout(page, result, "silentQuickParts")
    track.click()
    wait_state(page, "s.cellsDetail.find(c=>c.x===3&&c.y===3).type === 'track' && s.comparison?.equal")
    expect(page.locator("#stage-status")).to_have_attribute("data-state", "synced")
    page.locator("#inspector-toggle").click()
    page.locator("#pack-specimen").click()
    expect(page.locator("#specimen-code")).to_have_value(re.compile(r"^RILLX1:"))
    with page.expect_download() as download:
        page.locator("#download-specimen").click()
    specimen = json.loads(download.value.path().read_text())
    assert specimen["format"] == "rill-experiment/1"
    assert specimen["blueprint"]["cells"] == read(page, "s.cellsDetail")
    assert specimen["reference"] and specimen["inputs"] == read(page, "s.inputs")
    assert all(specimen["comparison"].get(axis) == value for axis, value in read(page, "s.contract").items())
    result["silent"].update({"replacement": [prior, "track"], "export": specimen})
    page.locator("#modal-close").click()

    # Reopen the actual download through the archive, then inspect executions
    # regenerated from the embedded machines and the saved zero-valued input.
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    page.locator("#blueprint-code").fill(json.dumps(specimen, ensure_ascii=False))
    page.locator("#do-import").click()
    wait_state(page, "s.mode === 'sketch' && s.reference && s.comparison?.equal")
    expected = [{"port": "out", "value": 0, "tick": 2}]
    replayed = read(page, "({a:s.outputs,b:s.referenceOutputs})")
    assert replayed == {"a": expected, "b": expected}, replayed
    result["silent"]["reopened"] = replayed


def twin_desktop(page, out, result):
    result["initial"] = load_default(page, "zh-CN")
    screenshot(page, out, result, "01-zh-home-twin-sevens-light")
    layout(page, result, "twinPaper")
    page.locator("#theme-toggle").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    screenshot(page, out, result, "02-zh-home-twin-sevens-dark")
    layout(page, result, "twinDark")
    page.locator("#theme-toggle").click()
    wait_state(page, "s.tick === 28 && !s.studio.running")
    result["phase"] = phase_roundtrip(page, False)
    twin_evidence(page, result)
    result["twin"]["canvasEvidence"] = twin_arcs(page)

    drag = drag_parameter(page, 8, 5, 8, 9)
    wheel_up = wheel_parameter(page, 8, 5, 9, 10)
    wheel_down = wheel_parameter(page, 8, 5, 10, 9)
    repair = drag_parameter(page, 8, 8, 4, 3)
    wait_state(page, "s.comparison?.equal && !s.comparison?.first && s.tick === 28")
    expect(page.locator("#stage-status")).to_have_attribute("data-state", "synced")
    wait_state(page, "s.studio.rendered.stage?.convergence === 1")
    result["twin"].update({"drag": drag, "wheelUp": wheel_up, "wheelDown": wheel_down, "repair": repair,
                            "afterRepair": read(page, "s.comparison"),
                            "syncedStatus": page.locator("#stage-status").inner_text()})


def alternate(page, out, result, locale, size):
    result["initial"] = load_default(page, locale)
    if locale == "en":
        screenshot(page, out, result, "06-en-home-twin-sevens")
        layout(page, result, "englishPaper")
        expect(page.locator("#work-name")).to_contain_text(re.compile(r"Twin Sevens|Weight of Lineage", re.I))
        english(page)
    else:
        layout(page, result, "narrowPaper", minimum=0)
    twin_evidence(page, result)
    result["twin"].update(numbered_sources(page, TWIN_FRAMES))
    for key in ("tides", "silent", "twin"):
        choose_stage(page, key)
        if key == "tides":
            if size == NARROW:
                screenshot_tides(page, out, result, "05-zh-narrow-1024")
                result["narrowPhaseDiameter"] = result["livePhaseScreenshot"]["diameter"]
            else:
                advance_sixty(page)
        elif key == "silent":
            wait_state(page, "s.tick === 3 && !s.studio.running")
            phase_fit(page, False)
            result["silentNumbering"] = numbered_sources(page, SILENT_FRAME)
        else:
            wait_state(page, "s.tick === 28 && !s.studio.running")
            phase_fit(page, False)
        if locale == "en":
            english(page)
        if size == NARROW:
            layout(page, result, f"narrow-{key}", minimum=0)


def investigation_xray(page):
    assert read(page, "s.id") == "01-permission"
    if read(page, "s.studio.running"):
        page.locator("#play").click()
    tick = read(page, "s.tick")
    control = page.locator("#step" if tick < 10 else "#back-step")
    for _ in range(abs(10 - tick)):
        control.click()
    wait_state(page, "s.tick === 10 && !s.studio.running")
    position = cell_position(page, 9, 8)
    assert_field_target(page, position)
    page.mouse.click(*position)
    field = page.locator("#field")
    if not page.locator("#ingress-reading").is_visible():
        # Keyboard navigation exposes the inspector from the same physical cell
        # when clicking an editable cell opens its quick materials instead.
        field.press("ArrowLeft")
        field.press("ArrowRight")
    expect(page.locator("#cell-inspector")).to_be_visible()
    expect(page.locator("#selection-position")).to_have_text("9, 8")
    expect(page.locator("#ingress-reading")).to_be_visible()
    main = page.locator('[data-ingress="main"][data-side="2"]')
    side = page.locator('[data-ingress="side"][data-side="3"]')
    expect(main).to_contain_text("主入口 · 西")
    expect(side).to_contain_text("侧入口 · 北")
    expect(main.locator("[data-queue-count]")).to_have_text("1")
    expect(side.locator("[data-queue-count]")).to_have_text("0")
    return {"cell": [9, 8], "tick": 10, "main": main.inner_text(), "side": side.inner_text()}


def cross_modes(page, out, result):
    del out
    visited = {}
    for tab, mode in [("campaign", "campaign"), ("investigations", "investigation"),
                      ("masters", "master"), ("sketch", "sketch")]:
        page.locator(f"#tab-{tab}").click()
        wait_state(page, f"s.mode === '{mode}' && !s.studio.stageKind")
        expect(page.locator("#field")).to_be_visible()
        expect(page.locator("#timeline")).to_be_visible()
        layout(page, result, mode, minimum=0)
        visited[mode] = read(page, "({id:s.id,cells:s.cells,tick:s.tick})")
        if mode == "investigation":
            visited[mode]["xray"] = investigation_xray(page)
        if mode == "master":
            phase = page.locator("#phase-view")
            expect(phase).to_be_visible()
            if phase.get_attribute("aria-pressed") == "true":
                phase.click()
            wait_state(page, "!s.studio.rendered?.phase")
            phase.click()
            wait_state(page, "s.studio.rendered?.phase")
            visited[mode]["phaseDial"] = read(page, "s.studio.rendered.phase.dial")
    result["visited"] = visited


def phase_defaults(page, _out, result):
    first_url = page.url.split("#", 1)[0]
    routes = [
        ("stage", "stage/twin-sevens", False),
        ("stage", "stage/silent-starvation", False),
        ("stage", "stage/three-tides", True),
        ("master", "explore/masterworks/rhythm", True),
        ("campaign", "play/campaign/06-return", True),
        ("investigation", "play/investigations/05-returns", True),
    ]
    nonperiodic_cases = ["01-permission", "02-crossing", "03-overtake", "04-mux", "06-twin-sevens"]
    routes.extend(("investigation", "play/investigations/" + case, False) for case in nonperiodic_cases)
    result["phaseDefaults"] = visits = {}
    for mode, route, enabled in routes:
        route_id = route.rsplit("/", 1)[-1]
        page.goto(f"{first_url}#{route}")
        wait_state(page, f"s.mode === '{mode}' && s.id === '{route_id}' && s.studio.rendered.circuitBounds")
        visits[route] = phase_roundtrip(page, enabled)


def parameter_plate(page, _out, result):
    # Ten real signal paths run three scheduled inputs apiece. The sieve has a
    # separate collector on each outlet, so overflow is executed and observed.
    roles = {0: "source", 6: "delay", 12: "stamp", 19: "sink"}
    cells, inputs = [], []
    for row in range(10):
        for col in range(20):
            kind = roles.get(col, "track")
            tile = {"x": col, "y": row, "type": kind, "dir": 0}
            if kind in ("source", "sink"):
                tile["label"] = ("in" if kind == "source" else "out") + str(row)
            if kind in ("stamp", "delay"):
                tile["p"] = 3
            cells.append(tile)
        for tick in (0, 3, 7):
            inputs.append({"port": f"in{row}", "at": tick, "value": row + 1})
    cells[18].update(type="sieve", p=3)
    cells[38].update(type="sink", label="quotient")
    machine = {"format": "rill/1", "width": 20, "height": 10, "cells": cells, "seeds": []}
    specimen = {"format": "rill-experiment/1", "title": "Parameter plate",
                "blueprint": machine, "reference": machine, "inputs": inputs,
                "comparison": {"matchValue": True, "matchLineage": False, "matchTick": True},
                "horizon": 64, "cursor": 60}
    page.locator("#tab-specimens").click()
    page.locator("#cabinet-import").click()
    page.locator("#blueprint-file").set_input_files({
        "name": "parameter-plate.json", "mimeType": "application/json",
        "buffer": json.dumps(specimen).encode(),
    })
    wait_state(page, "s.mode === 'sketch' && s.tick === 60 && s.comparison?.equal")
    state = read(page, "({cells:s.cells,a:s.outputs,b:s.referenceOutputs,faults:s.faults,camera:s.studio.camera})")
    assert state["cells"] == 200 and len(state["a"]) == 33 and state["a"] == state["b"] and not state["faults"], state
    assert [arrive["value"] for arrive in state["a"] if arrive["port"] == "quotient"] == [3, 1] * 3
    trials = []
    for kind, x, y in [("delay", 6, 4), ("stamp", 12, 5), ("sieve", 18, 0)]:
        for before, after in [(3, 4), (4, 3)] * 2:
            sample = wheel_parameter(page, x, y, before, after)["after"]
            assert sample["tick"] == 60
            trials.append({"input": "wheel", "type": kind, "cell": [x, y], "before": before,
                           "after": after, "edit": sample["edit"]})
    position = cell_position(page, 18, 0)
    assert_field_target(page, position)
    page.mouse.click(*position)
    expect(page.locator("#field")).to_be_focused()
    page.keyboard.press("ArrowUp")
    wait_state(page, "s.cellsDetail.find(c=>c.x===18&&c.y===0).p === 4")
    after = read(page, "({tick:s.tick,camera:s.studio.camera,edit:s.studio.lastEdit,b:s.referenceOutputs})")
    assert after["tick"] == 60 and after["camera"] == state["camera"] and after["b"] == state["b"], after
    trials.append({"input": "ArrowUp", "type": "sieve", "cell": [18, 0], "before": 3, "after": 4, "edit": after["edit"]})
    max_ms = max(trial["edit"]["ms"] for trial in trials)
    assert max_ms < 16, trials
    result["parameterPlate"] = {"tiles": state["cells"], "arrivalCountPerBranch": len(state["a"]),
                                "inputCount": len(inputs), "tick": 60, "maxEditMs": max_ms, "trials": trials}


class StaticHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


def safe_text(text, dist):
    return text.replace(dist.as_uri() + "/", "dist/").replace(str(dist) + "/", "dist/")


def scenario(browser, dist, out, summary, key, file, viewport, check, *, offline=True):
    result = summary["scenarios"][key] = {"entry": file, "viewport": viewport,
                                           "offline": offline, "errors": [], "issues": []}
    context = browser.new_context(viewport=viewport, offline=offline, reduced_motion="reduce",
                                  device_scale_factor=1, accept_downloads=True)
    page = context.new_page()
    page.set_default_timeout(7000)
    page.on("pageerror", lambda error: result["errors"].append(safe_text(f"Page error: {error}", dist)))
    page.on("console", lambda message: result["errors"].append(safe_text(f"Console error: {message.text}", dist))
            if message.type == "error" else None)
    page.on("requestfailed", lambda request: result["errors"].append(safe_text(f"Failed request: {request.url}", dist)))
    if offline:
        page.on("request", lambda request: result["errors"].append(f"Network request: {request.url}")
                if request.url.startswith(("http:", "https:")) else None)
    try:
        page.goto((dist / file).as_uri() if offline else file)
        page.wait_for_function("typeof RILL_INSPECT === 'function'")
        result["version"] = read(page, "s.studio.version")
        check(page, out, result)
    except Exception as error:
        frames = [frame for frame in extract_tb(error.__traceback__) if Path(frame.filename).name == Path(__file__).name]
        location = f"{frames[-1].name}:{frames[-1].lineno}" if frames else key
        result["issues"].append(safe_text(f"{location} {type(error).__name__}: {error}", dist).strip())
    finally:
        context.close()
    result["ok"] = not result["errors"] and not result["issues"]
    print(f"{'PASS' if result['ok'] else 'FAIL'} {key}", flush=True)
    for error in result["errors"] + result["issues"]:
        print(f"  {error}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=ROOT / "dist")
    parser.add_argument("--output", type=Path, default=ROOT / "artifacts/v31-audit")
    parser.add_argument("--browser", type=Path, help="Path to a Chromium headless shell from a Playwright installation")
    args = parser.parse_args()
    dist = args.dist.resolve()
    out = args.output.resolve()
    if args.browser and args.browser.name not in {"chrome-headless-shell", "headless_shell", "chrome-headless-shell.exe"}:
        parser.error("--browser must point to a Chromium headless shell")
    for file in BUILT_ASSETS:
        if not (dist / file).is_file():
            parser.error(f"Missing dist/{file}. Run npm run build first.")
    assets = {file: sha256((dist / file).read_bytes()).hexdigest() for file in BUILT_ASSETS}
    out.mkdir(parents=True, exist_ok=True)
    launch = {"executable_path": args.browser} if args.browser else {}
    with sync_playwright() as playwright, playwright.chromium.launch(headless=True, **launch) as browser:
        summary = {"browser": {"engine": "Playwright Chromium headless shell", "version": browser.version},
                   "reducedMotion": True, "builtAssetSha256": assets, "scenarios": {}}
        scenario(browser, dist, out, summary, "standaloneTwinSevens", ZH, DESKTOP, twin_desktop)
        scenario(browser, dist, out, summary, "standaloneThreeTides", ZH, DESKTOP, tides)
        scenario(browser, dist, out, summary, "standaloneSilentStarvation", ZH, DESKTOP, silent)
        scenario(browser, dist, out, summary, "standaloneNarrow", ZH, NARROW,
                 partial(alternate, locale="zh-CN", size=NARROW))
        scenario(browser, dist, out, summary, "standaloneEnglish", EN, DESKTOP,
                 partial(alternate, locale="en", size=DESKTOP))
        scenario(browser, dist, out, summary, "crossModesDesktop", ZH, DESKTOP, cross_modes)
        scenario(browser, dist, out, summary, "crossModesNarrow", ZH, NARROW, cross_modes)
        scenario(browser, dist, out, summary, "phaseDefaultsDesktop", ZH, DESKTOP, phase_defaults)
        scenario(browser, dist, out, summary, "phaseDefaultsNarrow", EN, NARROW, phase_defaults)
        scenario(browser, dist, out, summary, "parameterPlate", EN, DESKTOP, parameter_plate)
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticHandler, directory=str(dist))) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for file, locale in [("index.html", "zh-CN"), ("en.html", "en")]:
                    def check_web(page, _out, result):
                        result["initial"] = load_default(page, locale)
                        twin_evidence(page, result)
                        layout(page, result, "root")
                        if locale == "en":
                            english(page)
                    scenario(browser, dist, out, summary, f"webRoot-{locale}",
                             f"http://127.0.0.1:{server.server_port}/{file}", DESKTOP, check_web, offline=False)
                    summary["scenarios"][f"webRoot-{locale}"]["entry"] = file
            finally:
                server.shutdown()
                thread.join()
    generated = {name for item in summary["scenarios"].values() for name in item.get("screenshots", {})}
    summary["missingScreenshots"] = sorted({name + ".png" for name in SCREENSHOTS} - generated)
    summary["changedAssets"] = [file for file, digest in assets.items()
                                if sha256((dist / file).read_bytes()).hexdigest() != digest]
    summary["ok"] = not summary["missingScreenshots"] and not summary["changedAssets"] and all(
        item["ok"] for item in summary["scenarios"].values()
    )
    report = out / "metrics.json"
    report.write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{report}")
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
