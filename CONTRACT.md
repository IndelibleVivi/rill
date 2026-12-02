# RILL implementation contract

Language: invented discrete droplet dynamics. Nonnegative safe integer token values; zero is a real token. Adjacent grid communication only. No graph edges/functions in runtime blueprints. GUI programs geometric glyphs; serialized JSON is transport.

Core types (12): source, track, cross, echo, fuse, sieve, clash, gate, hold, delay, stamp, sink.

Direction: 0 east, 1 south, 2 west, 3 north. Local F=dir, R=(dir+1)%4, B=(dir+2)%4, L=(dir+3)%4. Incoming queues indexed by side the token came FROM. One tile transition per clock, except cross has independent one-per-side straight transitions. Outputs arrive adjacent at next tick. FIFO matching only, never match token IDs. Stable row-major tile and ingress ordering. Full state reset on new run.

- source: labeled external inlet, emits externally scheduled values through F, at most one/tick. Blueprint seeds target a source port at explicit at tick.
- track: accepts from any side, merges oldest (stable sequence), emits F; geometry of a bend is orientation.
- cross: forwards each arriving packet straight to its opposite side. No turning or mixing.
- echo: consumes B; emits same value through F and R. Active signal replication, no conservation claim.
- fuse: waits for B and L; consumes one each; emits sum F. Overflow is explicit fault.
- sieve: consumes B; p integer >=2; emits value%p F and floor(value/p) R.
- clash: waits B and L; emits min(a,b) F and abs(a-b) R.
- gate: waits B data and L control; emits data F when control=0, otherwise R; control consumed.
- hold: waits B data and L release; emits data F; release consumed.
- delay: consumes B; emits F after p additional ticks (ordinary step=1 plus p); pipeline accepts one/tick, p integer >=1.
- stamp: consumes B; emits fixed nonnegative integer p through F, active reservoir.
- sink: accepts any ingress; emits output event with its label. Labels beginning _ are explicit drains but remain in raw outputs.

Blueprint {format:'rill/1',width,height,cells:[{x,y,type,dir:0,p?,label?}],seeds:[{port,value,at:0}],meta:{id,title,description,...}}. All cell coordinates unique, within dimensions. Sources/sinks have unique labels, no algorithm in labels. Engine ignores meta. Compiler/build tools may use netlists but MUST materialize actual tracks/crosses in output blueprints.

src/engine.mjs exports TYPES, DIRS (array [dx,dy]), validateBlueprint(bp), Engine, encodeBlueprint(bp), decodeBlueprint(code), metrics(bp).
Engine: constructor(bp,{trace=false,maxQueue=4096,maxEvents=2000000}={}); tick=0; outputs=[]; faults=[]; heat Map keyed 'x,y'; flights=[]; cells Map keyed 'x,y'; schedule(port,value,at=0); step() advances one tick; run(count) repeatedly steps; inspect(x,y) returns tile, queues, pending; snapshot() returns tick, outputs, flights, faults, active count, waiting count; idle() boolean. Schedule seeds automatically. Output events {port,value,tick}. run returns this. Trace log optional history bounded. flights {x,y,nx,ny,value,tick}. onStep state UI can query inspect. Validation throws on malformed input. Runtime faults catch missing destination, queue overflow, numerical overflow and illegal ingress. maxEvents bounded. encode RILL1:<base64url of compact JSON> with checksum; same in Node/browser, no dependencies.

Read-only forensics (`src/engine.mjs`, `src/chronicle.mjs`, `src/observation.mjs`). With provenance enabled, `outputLineage(index)` identifies the source emission roots behind a capture. An incomplete root set yields an undecided lineage observation. `quiescence()` distinguishes a drained grid from a grid with stranded queues and no future work. `observePair` compares per-port output ordinals under independent value, tick and lineage dimensions. RILLX1 stores inputs, optional reference, comparison, horizon, cursor and optional instrument bindings. Replay regenerates the evidence from the grids. Phase and sound consume actual events. [Time, provenance and specimen fields](docs/TEMPORAL.md)

Five masters: true 2:1 MUX with SELECT joining asynchronous inputs; 4-bit ripple carry with separate bit lanes and carry-in; streaming 3 or 5 lane sorter using clash/echo/fuse compare-exchange macros and buffered asynchronous frames; closed feedback multi-rhythm with initial seeds only; programmable finite state transducer with spatial decision-tree compilation or modular residue family PLUS a tested arbitrary-FSM construction. No claim of Turing completeness.

Campaign: six missions, fixed I/O anchors, restricted permitted types/edit region, separate starter and reference blueprints, independently trusted tests. Every level reference loaded from disk and exact output streams/time budgets checked; metrics occupied area, bounding rectangle and last-output cycles. UI evaluator import src/verify.mjs shared with CLI; must be browser compatible, synchronous or async batches as needed. UI catalog from src/fixtures.mjs with master objects {id,title,subtitle,description,file,demo:[{port,value,at}],budget,...}, levels {id,title,brief,allowed,starterFile,solutionFile,tests?,referenceMetrics?}. Please coordinate exact fixture export names with root.
