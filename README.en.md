# RILL 3.1.0

[Open the instrument stage](https://indeliblevivi.github.io/rill/en.html) · [English offline edition](https://indeliblevivi.github.io/rill/RILL-Studio-en.html) · [简体中文](README.md)

| [![Twin Sevens at rest in the dark studio, with red and blue paths leading from numbered inputs to two equal outputs](docs/media/twin-sevens-dark.png)](docs/media/twin-sevens-dark.png) | [![Three feedback loops on paper, with a polar dial marking arrivals at their outlets](docs/media/three-tides-phase.png)](docs/media/three-tides-phase.png) |
|:---|:---|
| **Twin Sevens** · At T22 both machines deliver 7. The solid red trace belongs to the second drop. The dashed blue trace belongs to the first. | **Three Tides** · Three loops return every 11, 13 and 17 ticks. Arrivals close in time draw chords between the rings. |

RILL is a computing instrument you can build in a browser. The grid is the program. Lay track, turn a gate or insert a delay, then watch a drop carrying a nonnegative integer move through the machine. Click an output to trace it back to the inlet and tick where it began.

## Try it on the grid

Both the website and the offline editions open on a full-screen, running **Twin Sevens**. The two machines each deliver a seven at T22 and another at T23. The clock settles at T28. Follow the first output upstream. A’s `7 · #2` came from `data#2 · T1`. B’s `7 · #1` came from `data#1 · T0`. The routes meet at `(12,5)`.

- **Restore the order.** Drag the upper Delay at `(8,5)` from 8 to 9 and the lower one at `(8,8)` from 4 to 3. The cursor stays at T28 and the stage reads **Lineage Synced**. You can also roll the wheel over a parameter tile or select it and press ↑ or ↓. Edits to `delay`, `sieve` and `stamp` replay to the current tick and preserve playback.
- **Slow one voice.** Three Tides keeps 33 tiles in motion. Lengthen one delay to hear its taps spread apart and see its marks move around the polar dial. [Open Three Tides](https://indeliblevivi.github.io/rill/en.html#stage/three-tides)
- **Let zero through.** Silent Starvation uses three tiles. A’s Reservoir holds a zero and waits for a release. B delivers zero at T2. At T3, click the outlined Reservoir and choose **Track**. A’s zero now appears at the outlet at the same observation time. [Open Silent Starvation](https://indeliblevivi.github.io/rill/en.html#stage/silent-starvation) · [The blocked tile and its replacement menu](docs/media/silent-starvation.png)

## Materials, time and observation

Twelve tile types operate on directed ports and queues, one tick at a time. The same grid and input schedule produce the same outputs on every run. A zero-valued drop occupies a place in the queue and can release another drop. If a queue still holds a drop when the machine has no future activity, the studio marks the blocked tile and its missing input.

Run two grids as A and B. Combine **Value**, **Tick** and **Lineage** to choose what to compare at each outlet, arrival by arrival. The bottom rail lets you step, rewind or expand the Chronograph. **Phase** can project up to three outlets or cell probes on any machine. Periodic machines open with room for the dial on the right. Single-shot investigations open with the circuit centered. **Sound ♪** plays soft ceramic taps for material events and arrivals. A first interaction with the grid or playback control unlocks audio.

## Build, investigate and exchange

| Mode | What you can do |
| --- | --- |
| Campaign | Draw the first route from `in` to `out`. Six puzzles introduce copying, rendezvous, carry, selection and feedback. |
| Late Testimony | Change inputs, find the first disagreement, follow its cause and verify a repair across six case files. |
| Masterworks | Take apart five machines, including a selector, a four-bit adder, a sorting network, a rhythm machine and a finite-state machine. |
| Open Lab | Build freely. Pin the current grid as B, edit A and replay both with the same inputs. |

Choose **Archive → Save current experiment** to export a RILLX1 specimen. It carries the grid, optional reference, input schedule, comparison rule, time window, cursor, voice bindings and notes. Open it in either language edition to regenerate the record. A RILL1 blueprint carries the grid on its own. [Twin Sevens specimen](docs/examples/twin-sevens.experiment.json) · [The Weight of Permission before and after repair](docs/examples/permission-before-after.experiment.json)

## Build offline and reproduce the checks

Use Node.js 20 or later. The build uses only the Node standard library.

```sh
npm run build
```

Open `dist/RILL-Studio-en.html` (English) or `dist/RILL-Studio.html` (Chinese) directly in a browser. Keep them together to use the language switch. With Python 3 installed, you can also run `npm run serve` and visit `http://localhost:4173/en.html`.

```sh
npm test
npm run verify:all
npm run verify:build
```

These run the unit tests, exercise the machines and puzzle contracts, and check the bilingual web and standalone builds. The browser audit uses Python Playwright and its Chromium browser. Run the following in an activated Python virtual environment. The last command writes six screenshots and their measurements to `artifacts/v31-audit/`.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
npm run test:browser
python3 tools/v31-visual-audit.py
```

Further reading in Chinese covers the materials, timing, machines and investigations. [Tile rules](docs/LANGUAGE.md) · [Time and provenance](docs/TEMPORAL.md) · [Machine guide](docs/MACHINES.md) · [Investigation guide](docs/SECOND-LIFE-GUIDE.md) · [Validation](docs/VALIDATION.md)

RILL’s original software, bundled machines and levels, and accompanying build and usage documentation are distributed under GPL-3.0-only. The competition film and its soundtrack are separate works. [License](LICENSE)
