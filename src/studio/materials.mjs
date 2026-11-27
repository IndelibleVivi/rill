import { isEnglish, t } from './locale.mjs';

const TYPES_UI = {
  source:{name:'输入井',en:'INLET',rule:'边界注入一滴信号，沿前方发出。种子只在指定周期注入一次。',color:'#b7efca'},
  track:{name:'定向槽',en:'CHANNEL',rule:'接收相邻格的信号，按到达顺序向前方传递。旋转槽的出口即可转弯。',color:'#8aa7a7'},
  cross:{name:'跨桥',en:'CROSSING',rule:'每一侧独立直行。交叉的流互不融合，也不交换方向。',color:'#8aa7a7'},
  echo:{name:'回声片',en:'ECHO',rule:'一滴进入，前方与右侧各发出一份相同载荷。它是主动的信号复制元件。',color:'#b7efca'},
  fuse:{name:'合流室',en:'CONFLUENCE',rule:'等待后方与左侧各一滴，按各自队列的先后顺序配对，合并容量后向前发出。',color:'#b7efca'},
  sieve:{name:'溢流室',en:'SPILLWAY',rule:'容积为 p。前方发出余量 n % p，右侧发出完整容积的数量 floor(n / p)。两个出口都传递零。',color:'#e2c18b'},
  clash:{name:'相抵室',en:'COLLISION',rule:'等待后方与左侧各一滴。前方留下共有容量 min(a,b)，右侧释放容量差 |a−b|。',color:'#ef8c73'},
  gate:{name:'分岔闸',en:'DIVERTER',rule:'后方是数据，左侧是控制。两滴到齐后，控制为零则前行，其余值则向右；控制被消耗。',color:'#ef8c73'},
  hold:{name:'蓄留井',en:'RESERVOIR',rule:'后方数据等待左侧释放信号。无论释放信号的容量多少，都只放走队首的一滴数据。',color:'#e2c18b'},
  delay:{name:'迟滞室',en:'RETARDER',rule:'每滴在室内额外停留 p 个周期，再向前传递。允许多滴同时处于不同等待阶段。',color:'#8dc5d5'},
  stamp:{name:'定量泉',en:'SPRING',rule:'收到一滴后，从储池发出固定容量 p。载荷由这个格子的设置决定。',color:'#8dc5d5'},
  sink:{name:'收集口',en:'COLLECTOR',rule:'吸收抵达的每滴信号，记录容量与精确到达周期。下划线开头的端口是排流口。',color:'#b7efca'}
};
export function probeHint() {
  return t('探针 · 点击任意格子，在底部时间轴里实时观察经过此处的液滴',
    'Probe · Click a cell to watch droplets pass through it in the Chronograph.');
}
export function canUseProbe(mode, entry) {
  return mode !== 'campaign' || !['01-channel','02-echo'].includes(entry?.id);
}
/** Plain-language affordances; explanatory view text, never execution rules. */
const HINTS={
  source:'输入井 · 从这里发出带有数值的一滴',
  track:'导轨 · 沿箭头送到下一格，拖动时自动转弯',
  cross:'跨桥 · 两路各自直行，交叉也不混合',
  echo:'回声片 · 把一滴复制成两滴，向前和向右发出',
  fuse:'合流室 · 等两侧都到齐，把数值相加后放行',
  sieve:'溢流室 · 分出整份容量，余量继续向前',
  clash:'相抵室 · 向前留下共有的量，向右送出差额',
  gate:'分岔闸 · 等控制滴到来，决定数据往哪边走',
  hold:'等待井 · 留住数据，直到另一侧来滴放行',
  delay:'迟滞室 · 多等几拍，再把原来的数值送出',
  stamp:'定量泉 · 每次收到一滴，就发出设定的数值',
  sink:'收集口 · 在这里读出结果和抵达时刻'
};
for(const[type,hint]of Object.entries(HINTS))TYPES_UI[type].hint=hint;

const EN_MATERIALS = {
  source: ['Inlet', 'Send a drop with a charge into the grid.', 'Injects a signal at the edge and sends it forward. Each seed is injected once, at its scheduled tick.'],
  track: ['Track', 'Send the next drop along the arrow. Drag to lay connected bends.', 'Receives signals from adjacent cells and sends them forward in arrival order. Rotate the outlet to turn a corner.'],
  cross: ['Crossing', 'Let two streams cross and continue straight.', 'Each lane goes straight through independently. Crossing streams keep their charge and direction.'],
  echo: ['Echo', 'Copy a drop. Send one forward and one to the right.', 'Duplicates each incoming signal. Forward and right each receive the same charge as the original.'],
  fuse: ['Merge', 'Wait for two drops, then send their sum onward.', 'Pairs the oldest drop from behind with the oldest drop from the left. Sends their combined charge forward.'],
  sieve: ['Spillway', 'Send the remainder forward and the number of full measures right.', 'For capacity p and charge n, forward receives the remainder n % p and right receives floor(n / p). Both outlets carry zero values.'],
  clash: ['Collision', 'Send the shared amount forward and the difference right.', 'Waits for one drop from behind and one from the left. Sends min(a, b) forward and |a − b| to the right.'],
  gate: ['Gate', 'Wait for a control drop to set the data drop’s direction.', 'Data enters from behind and control from the left. With both present, sends data forward for zero control or right for any other charge. Consumes the control drop.'],
  hold: ['Reservoir', 'Hold a data drop until a release drop arrives.', 'Data queues behind the Reservoir. Each release from the left lets the oldest data drop through unchanged, whatever the release charge.'],
  delay: ['Delay', 'Hold a drop for extra ticks, then send it onward unchanged.', 'Holds each drop for p extra ticks before sending it forward. Several drops can wait at different stages.'],
  stamp: ['Spring', 'Emit the configured charge when a drop arrives.', 'Each incoming drop triggers a fresh one with charge p. The tile setting determines the charge.'],
  sink: ['Collector', 'Read the charge and arrival time here.', 'Absorbs each arriving signal and records its charge and exact arrival tick. Ports starting with an underscore are drains.'],
};

export function materialInfo(type) {
  const material = TYPES_UI[type];
  if (!material || !isEnglish()) return material;
  const [name, hint, rule] = EN_MATERIALS[type];
  return {...material, name, hint: `${name} · ${hint}`, rule};
}

const SVG_PATHS = {
  source:'<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M18 12h6"/>',
  sink:'<path d="M0 12h6"/><circle cx="12" cy="12" r="6"/><path d="M10 9v6m4-6v6"/>',
  track:'<path d="M0 12h24m-5-4 4 4-4 4"/>',
  cross:'<path d="M12 0v8m0 8v8M0 12h8c0-6 8-6 8 0h8"/>',
  echo:'<path d="M0 12h6l6-6 6 6-6 6-6-6m12 0h6m-12 6v6"/>',
  fuse:'<path d="M0 12h6c0-5 6-6 6-12m-6 12c0 5 6 6 12 0h6"/><circle cx="12" cy="12" r="2"/>',
  sieve:'<path d="M0 12h6m12 0h6M6 5v12h12V5M9 8h6m-6 4h6m-3 5v7"/>',
  clash:'<path d="M0 12h6m6-12v6m6 6h6m-12 6v6M6 6l6 6-6 6m12-12-6 6 6 6"/>',
  gate:'<path d="M0 12h7m5-12v6m5 6h7m-12 5v7M7 15l10-6"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  hold:'<path d="M0 12h6m6-12v6m6 6h6M6 8v10h12V8m-9 6h6"/>',
  delay:'<path d="M0 12h5m14 0h5"/><circle cx="12" cy="12" r="7"/><path d="M12 7v5l3 2"/>',
  stamp:'<path d="M0 12h5m14 0h5"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  select:'<path d="M5 3l14 11-8 1-4 7Z"/>',
  rotate:'<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
  probe:'<circle cx="12" cy="12" r="6"/><path d="M12 0v5m0 14v5M0 12h5m14 0h5"/>',
  erase:'<path d="m4 14 9-10 8 7-9 10H9Zm5 7 8-9M3 22h18"/>'
};
export function glyph(type,dir=0){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(${dir*90} 12 12)">${SVG_PATHS[type]||SVG_PATHS.track}</g></svg>`;}
