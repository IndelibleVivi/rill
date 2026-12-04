# RILL — Quiet Architecture

**3.1.0 · Living Instrument Stage** · [简体中文](README.md)

The public site follows `main`. To play this checkout, use the local build below. [Play in English](https://indeliblevivi.github.io/rill/en.html) · [First investigation on the public site](https://indeliblevivi.github.io/rill/en.html#play/investigations/01-permission) · [中文试玩](https://indeliblevivi.github.io/rill/)

Two sevens reach the same outlet at the same times. Follow their traces back to the inlet and one machine has let the second drop overtake the first. In RILL, the program is the grid you build. Twelve kinds of tile route, copy, combine and delay drops carrying nonnegative integers.

From a fresh source checkout, use **Node.js 20 or later** to build the studio. The build uses Node’s standard library.

```sh
npm run build
```

## Open the instrument stage

Run `npm run serve` with Python 3, or double-click `dist/RILL-Studio-en.html` or `dist/RILL-Studio.html`. Each opens on Twin Sevens. A’s first seven is `data#1`, B’s is `data#0`. Both reach the outlet at T22. The playhead comes to rest at T28 with the evidence on the grid. [English stage](http://localhost:4173/en.html) · [中文仪器台](http://localhost:4173/)

- **Twin Sevens** — Drag a delay up or down, roll the wheel over it, or select it and press ↑ or ↓. Each change replays the grid to the same cursor. When the drops arrive in the same order, the stage reads **Lineage Synced**.
- **Three Tides** — Three feedback loops drive 33 tiles at intervals of 11, 13 and 17 ticks. Scrub a delay while the machine plays and watch the marks and chords move on the polar dial. This instrument loops continuously.
- **Silent Starvation** — A’s Reservoir waits for a release. B already delivered zero at T2. Click the blocked tile and select Track to compare the repaired pair at the same instant.

Switching instruments loads the original demonstration. Choose **Archive → Save current experiment** to take your edits away as a RILLX1 specimen. The other modes keep browser drafts and progress. Use the top navigation for the six Campaign puzzles, six investigations, five Masterworks or Open Lab. The menu lists entries in each collection. **Notes** opens the task, inputs and evidence. Language links preserve the route when the two offline files are kept together.

## Follow the first drop

1. Select **Campaign** in the top navigation. Track is selected and the inlet reads `7 · Ready`. Drag from `in` to `out`, following the dashed route. Corners and arrows become ordinary grid tiles. Right-drag erases, and one stroke is one undo action.
2. Choose **Try Run**. The Chronograph records the arrival or stop, with a link that locates a break on the grid. Following the dashed route delivers `out = 7` at **T21**. Other valid routes can take different amounts of time.
3. Click the output reading or **Trace this drop** to show its recorded route. Rewind to before arrival and that reading and trace disappear.
4. Choose **Check Route** for the independent level tests. A successful sample run shows what happened for that input. Passing verification establishes the level's behavior across its test cases and opens the next puzzle.

**A zero-charge drop is still a signal.** It moves, occupies a queue and can satisfy a rendezvous. No drop means an input has not arrived. The first level tests zero as well as positive charges.

## Two equal sevens

Open **The Weight of Lineage** in Late Testimony. Both grids deliver two sevens. Choose **Lineage**, then **Trace origins**, and inspect the emissions behind each arrival. **Observe to T** sets the execution horizon. A cursor of 22 includes events through T21. The two view sliders let you inspect a smaller section of the timeline.

In Open Lab you can pin B, select any combination of value, tick and lineage, and probe for a counterexample. **Pack specimen** includes the two grids, inputs, horizon, phase and pitch bindings, plus your own title and notes. [Replayable Twin Sevens specimen](docs/examples/twin-sevens.experiment.json)

## Investigate a disagreement

Open **Late Testimony**, then case 01, **The Weight of Permission**. A machine A and a behavioral reference B receive the same inputs. The introductory playback runs slowly, and clicking or editing takes control.

1. Use **Replay** to observe the baseline with `release = 0`. The outputs agree for this sample.
2. Nudge `release` from `0` to `1`, keep its timing fixed and choose **Replay** again. At **T28**, A sends **8** and B sends **7**.
3. Click an output reading or **First divergence**. The Chronograph keeps both T28 readings in view while the grid marks where A merged `7` and `1` into `8` at T15. Select A or B to switch traces, then choose **Events ↗** to read that branch’s recorded events.
4. Choose **Start Repair**. The dashed outline marks the editable location. Inspect the local rules and use the permitted materials to make each data drop wait for permission and leave with its original charge.
5. Choose **Verify Repair**. Closing the case requires both a verified witness of the disagreement and a legal repair that passes the independent behavior tests. Hints, bounded counterexample search and a reference structure are available on request. Loading the reference marks the result as a reference study.
6. Choose **Download before/after specimen** in the case result. In another copy of RILL, use **Archive → Open an experiment specimen** to import the JSON. Machine A is the original, B is your verified repair, and both run the saved counterexample again.

To replay the recorded case immediately, download the [before/after specimen](docs/examples/permission-before-after.experiment.json). From any workbench, choose **Archive → Open an experiment specimen → Choose blueprint or specimen file**. The studio runs the original and the repaired machine with the saved input. At T28 they deliver 8 and 7. The [Kiro CLI feature spec](.kiro/specs/repair-specimen/requirements.md) explains why the export needs both a recorded counterexample and a verified repair.

## Keep exploring

Click the current mode or the top-left catalog control to browse its entries.

| Mode | What it contains |
| --- | --- |
| **Campaign** | Six puzzles, from **The First Drop** through **It Finds Its Way Back**, introducing routes, copying, queues, carry, choices and feedback. |
| **Late Testimony** | Six investigations into permission, crossings, delivery order, feedback periods and lineage. |
| **Masterworks** | **Selector Weave**, **Carry Loom**, **Ordered Rain**, **Three Tides** and **Remembering Path**: a selector, four-bit adder, sorting network, periodic loops and finite-state machine. |
| **Open Lab** | Build freely, **Pin as B**, then compare the original and edited grids with identical inputs. |

Hover over a tile for its purpose and click to inspect its rule and queues. From **Campaign 03**, select **Probe** and click a cell to read its actual emissions or collections on the **Chronograph**. Click that cell again to remove the probe. The **?** control opens the **Field Manual** with all twelve tile rules and controls.

Use **Space** to run or pause, **.** to step, **,** to rewind, **R** to rotate and **F** to fit the grid. Blueprint edits save automatically in the current browser.

The **Archive** exports a `RILL1` blueprint containing the spatial structure, or a `RILLX1` specimen containing the grid, any pinned reference, input schedule, comparison rule, observation horizon, playback position and notes. Both formats also support JSON. Import works in either language edition and preserves your authored titles, port names and notes. A specimen runs again from its initial state to regenerate the evidence.

## What the display establishes

Foreground drops, queues, output readings and causal paths come from actual engine state and events. Animation interpolates existing flights without advancing the computation. Earlier events can fall outside the retained log, and an incomplete trace is identified as such. A comparison describes the chosen inputs and observation window. A bounded search finding no witness establishes only that none was found in its stated search domain.

The **Phase** control opens the polar dial. Use **Voices** to bind up to three collectors or cell probes. A and B share a phase clock measured from actual arrivals. Choose a pitch per voice or map each charge modulo five. Stepping a real event sounds it after a user gesture. Use **Sound ♪** to mute the instrument independently of the dial. Expand the bottom rail to inspect all Chronograph lanes.

RILL uses invented discrete dynamics. Active copying and fixed-charge tiles mean it makes no claim of global fluid mass conservation. The finite grid and safe-integer implementation have resource bounds. The finite-state machine demonstrates compiled transitions, without claiming Turing completeness for the studio.

## Repository and deeper reading

| Path | What to find |
| --- | --- |
| [`src/`](src/) | Engine, replay, observation, independent validators and the modular studio UI in `src/studio/`. |
| [`blueprints/`](blueprints/), [`campaign/`](campaign/), [`investigations/`](investigations/) | Executable machine and puzzle JSON, including the additional parity FSM blueprint. |
| [`tests/`](tests/), [`tools/`](tools/), [`package.json`](package.json) | Node regression checks, build tools, audits and reproducible commands. |
| [Studio architecture](docs/QUIET-ARCHITECTURE.md) · Chinese | Current frontend, build entries and verification boundaries, with separately labeled historical browser evidence. |
| [Language rules](docs/LANGUAGE.md), [time and provenance](docs/TEMPORAL.md) · Chinese | Tile semantics, clock, replay and causal records. |
| [Machine guide](docs/MACHINES.md), [expressiveness](docs/EXPRESSIVENESS.md) · Chinese | How the machines are constructed and the bounds of the mathematical claims. |
| [Investigation guide](docs/SECOND-LIFE-GUIDE.md), [case contracts](docs/INVESTIGATIONS.md), [validation](docs/VALIDATION.md) · Chinese | Deeper play, witness domains, legal repairs and independent test design. These pages include solutions. |

## Reproduce the checks

The following commands verify the engine and puzzles, build the studio and audit the generated files.

```sh
npm test
npm run verify:all
npm run build
npm run verify:build
```

`verify:build` checks both offline editions, their embedded programs and the verification worker. In a Git checkout containing the original release, `npm run verify:archive-v2` checks the historical 2.8.0 files against their archived hashes.

Run the bilingual browser smoke test with Python Playwright and its Chromium browser.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
npm run test:browser
python3 tools/v31-visual-audit.py
```

Locally built standalone editions link to the accompanying `rill-source.zip`. Public GitHub builds pin the corresponding source link to the build commit. [3.0 refactor report](rill-v3-refactor-report.md)

A fresh clone includes the tracked baseline locks under `reports/`. Verification and audit commands generate local reports there. The source download contains the two tracked locks. GitHub Pages deploys the contents of `dist/rill-web.zip` from a successful build on the public `main` branch. Historical measurements in the documentation retain their original version and test conditions.

## License

RILL's original software, bundled machines and levels, and accompanying build and usage documentation are distributed under the GNU General Public License, version 3 only (`GPL-3.0-only`). The standalone competition film and its soundtrack are separate works. [Read the license](LICENSE).
