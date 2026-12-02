# RILL — The Second Life

Historical design notes for the 2.x investigations. Current verification and Studio behavior are documented in the [English guide](../README.en.md).

## Chosen spine

The second edition is **divergence archaeology**. A player changes an input experiment, observes two real executions, finds a separating witness, and repairs a physical grid. The same deterministic evidence powers the chapter, temporal debugging, and the visual treatment.

The core remains the twelve RILL 1 materials. No higher-level arithmetic, sorting, timing oracle, or puzzle identity enters the physics. Existing machines and campaign remain available.

## Player loop

Begin with an ordinary input which gives matching observed behavior. Form a hypothesis about waiting, routing, order or phase. Move an input in time or change its value. Replay both grids. Follow a real output through its event ancestry, inspect queue state, then make a local repair. A trusted external judge applies boundary and adversarial input suites. Completing a case requires discovering a witness and verifying a repair; the reference can be studied on request.

## Tools serving that loop

- One workspace for the original catalogue and the new investigation chapter.
- Editable input schedules; draggable time marks and explicit integer controls.
- A retained comparison grid, re-executed under the same input schedule after edits.
- Replay cursor, backward step, deterministic checkpoint restoration and full replay fallback.
- Per-port ordinal comparison, with exact timing only when the contract requires it.
- Actual event ancestry, with incomplete retained history identified rather than guessed.
- An exchangeable experiment specimen containing blueprints, input times and comparison rules.

Changes to a blueprint restart its execution from the initial state. This release does not migrate live queue contents onto changed geometry.

## Deliberate omissions

Audio synthesis, a separate evolving ecology, a module marketplace, online accounts and multiplayer sharing are deferred. Fragment editing is limited to what helps investigate and repair a machine. No new language primitive is necessary for this spine.

## Evidence

The original source commit is recorded in `reports/baseline-v1/lock.json`. Before engine/workbench edits: all 66 original Node tests and all 1,733 numerical checks passed, and the original offline HTML rebuilt. The corresponding HTML and source package were preserved separately.

Browser verification distinguishes a successfully loaded page from an attempted browser launch. A local headless browser process was blocked by the managed execution environment before opening a page. The supported cloud browser opened the built single-file HTML and exercised the first three investigations, repair judging, rewind and specimen round-tripping. A later reload hit an explicit URL-policy denial, also preventing read-only observation. The final revisions, the remaining browser cases, screenshots and long-run browser FPS were therefore not verified. See `reports/FINAL-VERIFICATION.md` and `reports/browser-observations.json`.

The browser hard gate is **PARTIAL / BLOCKED**. This edition is a playable release candidate, not a claim that all requested delivery gates have passed. The portable browser test is provided for a supported environment. No absent observation is counted as a passed check.

New formal state rules, chapter coverage and final observations are documented in the companion specifications and reports produced with this edition.
