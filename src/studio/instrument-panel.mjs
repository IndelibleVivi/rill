import { t } from './locale.mjs';

const targetKey = target => target.port !== undefined ? 'port:' + target.port : `cell:${target.x},${target.y}`;
const NOTES = ['A','B','C♯','E','F♯'];

export function availableTargets(blueprint, reference, probes) {
  const targets = new Map();
  for (const tile of [...blueprint.cells, ...(reference?.cells ?? [])]) {
    if (tile.type === 'sink') targets.set(targetKey({port: tile.label}), {port: tile.label});
  }
  for (const {x,y} of probes) targets.set(targetKey({x,y}), {x,y});
  return [...targets.values()].sort((a,b) => Number(a.port?.startsWith('_') ?? false) - Number(b.port?.startsWith('_') ?? false));
}

export function reconcileInstrument(saved, targets) {
  const available = new Map(targets.map(target => [targetKey(target),target]));
  const bindings = [];
  for (const binding of Array.isArray(saved?.bindings) ? saved.bindings : []) {
    if (!binding || bindings.length === 3) continue;
    const key = targetKey(binding), target = available.get(key);
    if (!target) continue;
    const pitch = Number.isInteger(binding.pitch) && NOTES[binding.pitch] ? binding.pitch : bindings.length;
    bindings.push({...target,pitch});
    available.delete(key);
  }
  if (!bindings.length) bindings.push(...targets.slice(0,3).map((target,pitch) => ({...target,pitch})));
  return {
    enabled: Boolean(bindings.length && (saved?.enabled ?? true)),
    bindings,
    pitchMode: saved?.pitchMode === 'value' ? 'value' : 'channel',
  };
}

export function renderInstrumentSettings(panel, instrument, targets, onChange) {
  panel.hidden = !targets.length;
  if (panel.hidden) return;
  const focused = document.activeElement;
  const focusSlot = panel.contains(focused) ? focused.dataset.binding ?? focused.dataset.pitch : undefined;
  const focusKind = focused?.hasAttribute('data-pitch') ? 'pitch' : 'binding';
  const rows = panel.querySelector('.instrument-bindings');
  const controls = [];
  const {bindings} = instrument;
  for (let index = 0; index < Math.min(targets.length,3); index++) {
    const binding = bindings[index];
    const row = document.createElement('div');
    const select = document.createElement('select');
    select.dataset.binding = index;
    select.setAttribute('aria-label', t(`声部 ${index+1} · 出口或探针`,`Voice ${index+1} · collector or probe`));
    const empty = new Option('—','');
    empty.disabled = Boolean(binding && bindings.length === 1);
    select.add(empty);
    for (const target of targets) {
      const key = targetKey(target);
      const option = new Option(target.port ?? t(`探针 ${target.x},${target.y}`,`Probe ${target.x},${target.y}`),key);
      option.disabled = bindings.some((item,i) => i !== index && targetKey(item) === key);
      select.add(option);
    }
    select.value = binding ? targetKey(binding) : '';
    select.onchange = () => {
      const next = bindings.slice();
      const target = targets.find(item => targetKey(item) === select.value);
      if (target) next[index] = {...target,pitch:binding?.pitch ?? index};
      else next.splice(index,1);
      onChange({...instrument,bindings:next.filter(Boolean)});
    };
    const pitch = document.createElement('select');
    pitch.dataset.pitch = index;
    pitch.setAttribute('aria-label',t(`声部 ${index+1} · 音高`,`Voice ${index+1} · pitch`));
    NOTES.forEach((note,degree) => pitch.add(new Option(note,String(degree))));
    pitch.value = String(binding?.pitch ?? index);
    pitch.disabled = !binding || instrument.pitchMode === 'value';
    pitch.onchange = () => onChange({...instrument, bindings:bindings.map((item,i) => i === index ? {...item,pitch:Number(pitch.value)} : item)});
    row.append(select,pitch);
    controls.push(row);
  }
  rows.replaceChildren(...controls);
  if (focusSlot !== undefined) rows.querySelector(`[data-${focusKind}="${focusSlot}"]`)?.focus({preventScroll:true});
  const mode = panel.querySelector('#pitch-mode');
  mode.value = instrument.pitchMode;
  mode.onchange = () => onChange({...instrument,pitchMode:mode.value});
}
