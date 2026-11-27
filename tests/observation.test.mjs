import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Engine } from '../src/engine.mjs';
import { CASES } from '../src/investigations.mjs';
import { observePair } from '../src/observation.mjs';

const blueprint = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
function pair(id, inputs, horizon) {
  const c = CASES.find(c => c.id === id);
  const engines = [c.file, c.referenceFile].map(file => new Engine(blueprint(file)));
  for (const e of engines) { for (const input of inputs ?? c.ordinary) e.schedule(input.port, input.value, input.at); e.run(horizon); }
  return { c, engines, result: observePair(...engines, c.comparison) };
}

for (const [id, horizon] of [['03-overtake', 141], ['04-mux', 388]]) {
  test(`${id}: ordinary short prefix cannot earn a sequence counterexample`, () => {
    const { c, engines, result } = pair(id, null, horizon);
    assert.equal(result.blocked, false);
    assert.equal(result.equal, null);
    assert.equal(result.pending, true);
    assert.equal(result.reason, 'incomplete-prefix');
    assert.equal(result.first, null);
    assert.equal(result.pendingDifferences[0].reason, 'missing-right');
    assert.ok(engines.some(e => !e.idle() || e.snapshot().pending || e.snapshot().waiting));
    for (const engine of engines) engine.run(c.budget - horizon);
    const complete = observePair(...engines, c.comparison);
    assert.equal(complete.equal, true);
    assert.equal(complete.pending, false);
    assert.equal(complete.first, null);
  });
}

for (const [id, horizon] of [['03-overtake', 71], ['04-mux', 204]]) {
  test(`${id}: a genuine value reorder is already definite while later droplets remain in flight`, () => {
    const c = CASES.find(c => c.id === id);
    const { engines, result } = pair(id, c.witness, horizon);
    assert.equal(result.equal, false);
    assert.equal(result.pending, false);
    assert.equal(result.blocked, false);
    assert.equal(result.first.reason, 'value');
    assert.notEqual(result.first.left.value, result.first.right.value);
    assert.ok(engines.some(e => !e.idle() || e.snapshot().pending > 0));
    for (const engine of engines) engine.run(c.budget - horizon);
    assert.equal(observePair(...engines, c.comparison).equal, false);
  });
}

const cell = (x,y,type,dir=0,extra={}) => ({x,y,type,dir,...extra});
const board = cells => ({format:'rill/1',width:6,height:5,cells,seeds:[]});

test('equal empty output arrays cannot hide an actual physical fault', () => {
  const broken = board([cell(0,0,'source',0,{label:'in'})]);
  const a = new Engine(broken), b = new Engine(broken);
  for (const e of [a,b]) e.schedule('in',0,0).run(8);
  assert.deepEqual(a.outputs,[]); assert.deepEqual(b.outputs,[]);
  const observation = observePair(a,b);
  assert.equal(observation.equal,null);
  assert.equal(observation.blocked,true);
  assert.equal(observation.pending,false);
  assert.equal(observation.first,null);
  assert.equal(observation.reason,'fault');
  assert.equal(observation.faults.left[0].code,'OPEN_CHANNEL');
  observation.faults.left[0].message='changed externally';
  assert.notEqual(a.faults[0].message,'changed externally');
  const healthy = new Engine(board([])); healthy.run(8);
  assert.equal(observePair(healthy,b).blocked,true);
});

test('waiting without scheduled events still makes a missing sequence suffix inconclusive', () => {
  const cells=[cell(0,2,'source',0,{label:'data'}),cell(1,2,'track'),cell(2,2,'sink',0,{label:'out'}),cell(1,1,'source',1,{label:'release'})];
  const a=new Engine(board(cells)), b=new Engine(board(cells.map(c=>c.x===1&&c.y===2?{...c,type:'hold'}:c)));
  for(const e of [a,b])e.schedule('data',7,0).run(12);
  assert.equal(a.idle(),true);assert.equal(b.idle(),true);
  assert.equal(b.snapshot().pending,0);assert.equal(b.snapshot().waiting,1);
  const result=observePair(a,b,{timing:'sequence',ports:['out']});
  assert.equal(result.equal,null);assert.equal(result.pending,true);assert.equal(result.first,null);
});

test('an earlier tentative missing output cannot mask a later definite value mismatch', () => {
  const make=(delay,stamp)=>board([cell(0,0,'source',0,{label:'a'}),cell(1,0,'delay',0,{p:delay}),cell(2,0,'sink',0,{label:'late'}),cell(0,2,'source',0,{label:'b'}),cell(1,2,'delay',0,{p:4}),cell(2,2,'stamp',0,{p:stamp}),cell(3,2,'sink',0,{label:'value'})]);
  const a=new Engine(make(1,1)),b=new Engine(make(9,2));
  for(const e of [a,b])e.schedule('a',7,0).schedule('b',8,0).run(8);
  const result=observePair(a,b,{timing:'sequence'});
  assert.equal(result.equal,false);assert.equal(result.pending,false);
  assert.equal(result.first.port,'value');assert.equal(result.first.reason,'value');
  assert.equal(result.first.tick,7);assert.equal(result.pendingDifferences[0].port,'late');
  assert.equal(result.pendingDifferences[0].tick,3);
});

test('05-returns: exact-time contract detects real phase divergence at horizon 22', () => {
  const {engines,result}=pair('05-returns',[],22);
  assert.equal(result.equal,false);assert.equal(result.pending,false);assert.equal(result.blocked,false);
  assert.equal(result.first.tick,21);
  assert.equal(result.first.port,'pulse0');
  assert.ok(engines.every(e=>e.snapshot().pending+e.snapshot().waiting>0));
  for(const e of engines)e.run(1);
  const next=observePair(...engines,{timing:'exact',ports:['pulse0','pulse1']});
  assert.equal(next.first.reason,'timing');
  assert.equal(next.first.left.tick,21);assert.equal(next.first.right.tick,22);
});

test('observation never advances either engine or rewrites saved traces', () => {
  const {c,engines}=pair('03-overtake',null,141);
  const before=engines.map(e=>e.exportState());
  observePair(...engines,c.comparison);
  assert.deepEqual(engines.map(e=>e.exportState()),before);
  assert.throws(()=>observePair({outputs:[]},{outputs:[]}));
});
