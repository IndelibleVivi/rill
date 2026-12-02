import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Engine } from '../src/engine.mjs';
import { ReplaySession, compareOutputs, encodeSpecimen, decodeSpecimen, validateSpecimen } from '../src/chronicle.mjs';

const cell = (x, y, type, dir = 0, extra = {}) => ({ x, y, type, dir, ...extra });
const board = cells => ({ format: 'rill/1', width: 8, height: 8, cells, seeds: [], meta: {} });
const fixture = (type, p) => {
  const cells = [cell(1,2,'source',0,{label:'a'}),cell(2,2,type,0,p === undefined ? {} : {p}),cell(3,2,'sink',0,{label:'front'}),cell(2,3,'sink',0,{label:'side'})];
  if (['fuse','clash','hold','gate','cross'].includes(type)) cells.push(cell(2,1,'source',1,{label:'b'}));
  return board(cells);
};
const exampleInputs = type => [{port:'a',value:0,at:0},{port:'a',value:7,at:1},{port:'a',value:4,at:1},...(['fuse','clash','hold','gate','cross'].includes(type) ? [{port:'b',value:0,at:3},{port:'b',value:2,at:5},{port:'b',value:3,at:8}] : [])];

for (const type of ['track','cross','echo','fuse','sieve','clash','gate','hold','delay','stamp']) {
  test(`${type}: every saved frontier resumes identically, including evidence`, () => {
    const bp = fixture(type, ['sieve','delay','stamp'].includes(type) ? 3 : undefined), inputs = exampleInputs(type);
    const baseline = new Engine(bp,{trace:true,provenance:true});
    for (const e of inputs) baseline.schedule(e.port,e.value,e.at);
    baseline.run(24);
    assert.equal(baseline.halted,false);
    for (const cut of [0,1,2,3,6,9,14,24]) {
      const engine = new Engine(bp,{trace:true,provenance:true});
      for (const e of inputs) engine.schedule(e.port,e.value,e.at);
      engine.run(cut);
      const restored = Engine.fromState(JSON.parse(JSON.stringify(engine.exportState())));
      restored.run(24-cut);
      assert.deepEqual(restored.exportState(),baseline.exportState(),`restored at ${cut}`);
    }
  });
}

test('replay seeks backwards and forwards across evicted checkpoints without changing any event', () => {
  const bp = fixture('hold'), inputs = exampleInputs('hold');
  const replay = new ReplaySession(bp,inputs,{checkpointEvery:2,maxCheckpoints:3});
  replay.seek(40);
  assert.equal(replay.stats().checkpoints,3);
  assert.deepEqual(replay.stats().retainedTicks,[0,38,40]);
  for (const target of [1,9,3,30,0,40]) {
    const direct = new Engine(bp,{trace:true,provenance:true});
    for (const e of inputs) direct.schedule(e.port,e.value,e.at);
    direct.run(target);
    assert.deepEqual(replay.seek(target).exportState(),direct.exportState());
  }
  assert.equal(replay.frontierTick,40);
  assert.ok(replay.stats().checkpoints<=3);
});

test('input edit creates a repeatable branch and preserves original blueprint and caller inputs', () => {
  const bp=fixture('hold'), inputs=[{port:'a',value:0,at:0}];
  const replay=new ReplaySession(bp,inputs,{checkpointEvery:2});
  replay.seek(20); replay.seek(5); replay.schedule('b',0,8);
  assert.equal(replay.engine.tick,5);
  assert.equal(replay.frontierTick,5);
  assert.equal(inputs.length,1);
  assert.equal(bp.cells[1].type,'hold');
  const expected=new ReplaySession(bp,[...inputs,{port:'b',value:0,at:8}]);
  assert.deepEqual(replay.seek(20).exportState(),expected.seek(20).exportState());
  assert.deepEqual(replay.engine.outputs,[{port:'front',value:0,tick:10}]);
  assert.throws(()=>replay.schedule('a',1,19));
  assert.throws(()=>replay.inputs.push({port:'a',value:1,at:21}));
  assert.throws(()=>{replay.blueprint.cells[1].type='stamp';});
});

test('failed runs are resumable observations, and seeking before a fault clears it by replay', () => {
  const bp=board([cell(0,0,'source',0,{label:'in'})]);
  const replay=new ReplaySession(bp,[{port:'in',value:3,at:2}]);
  replay.seek(8);assert.equal(replay.engine.halted,true);assert.equal(replay.engine.tick,2);
  const restored=Engine.fromState(replay.engine.exportState());
  assert.deepEqual(restored.exportState(),replay.engine.exportState());
  assert.equal(replay.seek(1).halted,false);
  assert.equal(replay.seek(8).faults[0].code,'OPEN_CHANNEL');
});

test('delayed reservation beyond clock limit remains a valid exported fault state',()=>{
  const bp=fixture('delay',999_999_999),e=new Engine(bp,{trace:true,provenance:true});
  e.schedule('a',1,3).run(8);
  assert.equal(e.faults[0].code,'CLOCK_LIMIT');
  assert.deepEqual(Engine.fromState(e.exportState()).exportState(),e.exportState());
});

test('ten thousand ticks retain bounded checkpoints/journal and a bounded live rhythm frontier', () => {
  const bp=JSON.parse(readFileSync(new URL('../blueprints/rhythm.json',import.meta.url),'utf8'));
  const replay=new ReplaySession(bp,[],{checkpointEvery:128,maxCheckpoints:5,engineOptions:{journalLimit:128}});
  let maxLive=0;
  for(let i=0;i<100;i++) {
    replay.step(100);
    const stats=replay.stats();maxLive=Math.max(maxLive,stats.waiting+stats.pending);
    assert.ok(stats.checkpoints<=5);assert.ok(stats.journalEvents<=128);assert.equal(replay.engine.faults.length,0);
  }
  assert.equal(replay.engine.tick,10000);
  assert.ok(maxLive<=6);
  for(const [i,period] of [11,13,17].entries()) {
    const events=replay.engine.outputs.filter(e=>e.port===`pulse${i}`);
    assert.equal(events[0].tick,5);
    assert.equal(events.length,Math.floor((9999-5)/period)+1);
    for(let j=1;j<events.length;j++) assert.equal(events[j].tick-events[j-1].tick,period);
  }
  const saved=replay.engine.exportState();
  replay.seek(17); replay.seek(10000);
  assert.deepEqual(replay.engine.exportState(),saved);
});

test('output equivalence respects ports and distinguishes timing from sequence',()=>{
  const left=[{port:'x',value:0,tick:2},{port:'y',value:9,tick:3},{port:'x',value:7,tick:4}];
  const delayed=[{port:'y',value:9,tick:1},{port:'x',value:0,tick:6},{port:'x',value:7,tick:9}];
  assert.equal(compareOutputs(left,delayed,{timing:'sequence'}).equal,true);
  const exact=compareOutputs(left,delayed,{timing:'exact'});assert.equal(exact.equal,false);assert.equal(exact.first.reason,'timing');
  const reordered=[{port:'x',value:7,tick:2},{port:'x',value:0,tick:4}];
  assert.equal(compareOutputs(left,reordered,{ports:['x']}).first.reason,'value');
  assert.equal(compareOutputs(left,[],{ports:['x']}).first.reason,'missing-right');
  assert.equal(compareOutputs([{port:'_drain',value:7,tick:1}],[]).equal,true);
  assert.throws(()=>compareOutputs([],[],{ports:[]}));
});

test('specimen round trip reruns physical inputs and preserves zero and Unicode',()=>{
  const bp=fixture('fuse'), reference=fixture('hold');
  const specimen={format:'rill-experiment/1',blueprint:bp,reference,inputs:exampleInputs('hold'),comparison:{timing:'sequence',ports:['front']},title:'等待 🫧',note:'两次抵达，两个原因。',cursor:20};
  const encoded=encodeSpecimen(specimen),decoded=decodeSpecimen(encoded);
  assert.deepEqual(decoded,specimen);
  const left=new ReplaySession(decoded.blueprint,decoded.inputs),right=new ReplaySession(decoded.reference,decoded.inputs);
  const result=compareOutputs(left.seek(decoded.cursor).outputs,right.seek(decoded.cursor).outputs,decoded.comparison);
  assert.equal(result.equal,false);
  assert.equal(result.first.left.value,9);assert.equal(result.first.right.value,7);
  assert.throws(()=>decodeSpecimen(encoded.slice(0,-1)+(encoded.endsWith('0')?'1':'0')));
  assert.throws(()=>encodeSpecimen({...specimen,outputs:[{port:'front',value:999,tick:1}]}));
  assert.throws(()=>validateSpecimen({...specimen,inputs:[{port:'absent',value:1,at:0}]}));
  assert.throws(()=>validateSpecimen({...specimen,comparison:{timing:'exact',ports:['absent']}}));
});

test('strict state restore rejects missing options, fake readyness, bad lineage and duplicate sequence',()=>{
  const e=new Engine(fixture('hold'),{trace:true,provenance:true});e.schedule('a',7,0).schedule('b',1,9).run(3);
  const mutate=fn=>{const state=e.exportState();fn(state);assert.throws(()=>Engine.fromState(state));};
  mutate(s=>delete s.options.maxQueue);
  mutate(s=>s.active.push(s.blueprint.cells.findIndex(c=>c.type==='hold')));
  mutate(s=>s.queues[2].source.push({value:2,seq:0,cause:1}));
  mutate(s=>s.pending[0][1][0].kind='release');
  mutate(s=>s.evidence.journal[0].parents=[s.evidence.journal[0].id]);
});

test('specimen keeps observation horizon distinct from cursor and preserves annotations across resave',()=>{
  const specimen={format:'rill-experiment/1',blueprint:fixture('hold'),reference:fixture('fuse'),inputs:exampleInputs('hold'),comparison:{timing:'exact',ports:['front']},title:'第七次实验',note:'光标回到第一滴之前，但保留完整观察范围。',cursor:1,horizon:200};
  const opened=decodeSpecimen(encodeSpecimen(specimen));
  assert.deepEqual(opened,specimen);
  const resaved=decodeSpecimen(encodeSpecimen(opened));
  assert.equal(resaved.note,specimen.note);assert.equal(resaved.horizon,200);assert.equal(resaved.cursor,1);
  assert.throws(()=>encodeSpecimen({...specimen,cursor:201}));
  assert.throws(()=>encodeSpecimen({...specimen,horizon:1_000_001}));
  const legacy={...specimen};delete legacy.horizon;
  assert.deepEqual(decodeSpecimen(encodeSpecimen(legacy)),legacy);
});

test('comparison axes are independent, with ordinal presence always required', () => {
  const left = [{ port: 'x', value: 7, tick: 2 }];
  const right = [{ port: 'x', value: 9, tick: 8 }];
  assert.equal(compareOutputs(left,right,{ matchValue: false }).equal, true);
  assert.equal(compareOutputs(left,right,{ value: false, tick: true }).first.reason, 'timing');
  assert.equal(compareOutputs(left,right,{ matchValue: true, matchTick: false }).first.reason, 'value');
  assert.equal(compareOutputs(left,[],{ matchValue: false, matchTick: false, matchLineage: false }).first.reason, 'missing-right');
  assert.equal(compareOutputs(left,right,{ timing: 'exact', matchTick: false, matchValue: false }).equal, true);
  assert.throws(() => compareOutputs(left,right,{ value: 'false' }));
  assert.throws(() => compareOutputs(left,right,{ value: false, matchValue: true }));
  assert.throws(() => compareOutputs(left,right,{ matchLineage: null }));
});

test('lineage compares origin sets at global indices and missing metadata cannot mask a known mismatch', () => {
  const left = [{ port: '_hidden', value: 0, tick: 0 }, { port: 'x', value: 7, tick: 2 }];
  const right = [{ port: 'x', value: 7, tick: 8 }];
  const evidence = (...origins) => ({ complete: true, roots: origins.map((origin, tick) => ({ origin, tick, value: tick })) });
  const rule = { matchLineage: true, ports: ['x'] };
  const lineage = {
    left: index => index === 1 ? evidence('b', 'a', 'a') : evidence('unexpected'),
    right: index => index === 0 ? evidence('a', 'b') : evidence('unexpected'),
  };
  assert.equal(compareOutputs(left,right,rule,{ lineage }).equal, true);
  assert.equal(compareOutputs(left,right,rule).reason, 'lineage-unavailable');
  const known = compareOutputs([...left, { port: 'x', value: 1, tick: 9 }], [...right, { port: 'x', value: 2, tick: 9 }], rule);
  assert.equal(known.equal, false);
  assert.equal(known.first.index, 1);
  assert.equal(known.first.reason, 'value');
});

test('RILLX1 reads bytes produced by the original encoder and round trips optional v3 settings', () => {
  const legacyCode = 'RILLX1:eyJ2IjoxLCJiIjoiUklMTDE6ZXlKMklqb3hMQ0ozSWpveUxDSm9Jam94TENKaklqcGJXekFzTUN3d0xEQXNiblZzYkN3aVlTSmRMRnN4TERBc01URXNNQ3h1ZFd4c0xDSjRJbDFkTENKeklqcGJYU3dpYlNJNmUzMTkuNWYyZGJjOGIiLCJyIjpudWxsLCJpIjpbWyJhIiwwLDRdXSwiYyI6eyJ0aW1pbmciOiJleGFjdCIsInBvcnRzIjpbIngiXX0sInQiOiLml6flrp7pqowiLCJuIjoi5pen5pyt6K6wIiwidSI6NSwiaCI6Nn0.be138b75';
  const original = decodeSpecimen(legacyCode);
  assert.deepEqual(original.comparison, { timing: 'exact', ports: ['x'] });
  assert.deepEqual(original.inputs, [{ port: 'a', value: 0, at: 4 }]);
  assert.equal(original.title, '旧实验');
  assert.equal(original.note, '旧札记');
  assert.equal(original.cursor, 5);
  assert.equal(original.horizon, 6);
  assert.equal(encodeSpecimen(original), legacyCode);
  const instrument = { enabled: true, bindings: [{ port: 'x', pitch: 0 }, { x: 0, y: 0, pitch: 4 }], pitchMode: 'value' };
  const specimen = { ...original, comparison: { value: false, tick: false, lineage: true, ports: ['x'] }, instrument };
  const v3Code = encodeSpecimen(specimen);
  assert.match(v3Code, /^RILLX1:/);
  assert.deepEqual(decodeSpecimen(v3Code), {
    ...specimen, comparison: { matchValue: false, matchTick: false, matchLineage: true, ports: ['x'] },
  });
  const reference = structuredClone(original.blueprint);
  reference.cells.find(cell => cell.type === 'sink').label = 'reference-only';
  const referenceVoice = { enabled: true, pitchMode: 'channel', bindings: [{ port: 'reference-only', pitch: 3 }] };
  assert.deepEqual(decodeSpecimen(encodeSpecimen({
    ...original, comparison: { timing: 'sequence' }, reference, instrument: referenceVoice
  })).instrument, referenceVoice);
  for (const bindings of [
    [{ port: 'a', pitch: 0 }], [{ x: 2, y: 0, pitch: 1 }], [{ port: 'x', pitch: 5 }],
    [{ port: 'x', pitch: 0, x: 0 }], [{ port: 'x', pitch: 1 }, { port: 'x', pitch: 2 }],
    [...instrument.bindings, { x: 1, y: 0, pitch: 2 }, { x: 0, y: 0, pitch: 2 }],
  ]) assert.throws(() => encodeSpecimen({ ...specimen, instrument: { ...instrument, bindings } }));
});
