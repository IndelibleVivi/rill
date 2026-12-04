import { CASE_TEXT } from './locale-cases.mjs';

export function isEnglish() {
  return globalThis.document?.documentElement?.lang === 'en';
}

export function t(zh, en, english = isEnglish()) {
  return english ? en : zh;
}

const BUILTIN_TEXT = {
  'twin-sevens': {
    title:'Twin Sevens', description:'Two sevens share one outlet. Scrub either delay and watch which drop arrives first.',
  },
  'three-tides': {
    title:'Three Tides', description:'Three loops return every 11, 13 and 17 ticks. Scrub a delay to retune one of the tides.',
  },
  'silent-starvation': {
    title:'Silent Starvation', description:'The data arrived. Its release never did. Switch the Reservoir to Track and watch the zero reach the outlet.',
  },
  '01-channel': {
    title: 'The First Drop',
    brief: 'Drag Track from in to out. A droplet with zero charge must reach the outlet too.',
  },
  '02-echo': {
    title: 'One Drop, Two Arrivals',
    brief: 'Copy each input to both outlets. The Echo’s side outlet rotates with the tile.',
  },
  '03-rendezvous': {
    title: 'A Room That Waits',
    brief: 'Merge two streams in arrival order, one pair at a time. A drop that arrives early must wait for its partner.',
  },
  '04-carry': {
    title: 'One Bit Too Many',
    brief: 'Add the three bits a, b and cin. Send the low bit to sum and the overflow bit to carry.',
  },
  '05-choice': {
    title: 'A Drop Decides',
    brief: 'Route data to zero when control is zero, or to nonzero otherwise. Each data drop takes exactly one path.',
  },
  '06-return': {
    title: 'It Finds Its Way Back',
    brief: 'Start with one seed. Send a drop to pulse0 at T5 and every 16 ticks after that. Feed one copy back into the loop.',
  },
  mux: {
    title: 'Selector Weave', subtitle: 'TWO-WAY SELECTOR',
    description: 'Both data streams arrive before the Reservoir releases the selector. The two routes take exactly the same time, so closely spaced frames keep their order.',
  },
  adder: {
    title: 'Carry Loom', subtitle: 'FOUR-BIT ADDER',
    description: 'Each of the four stages merges twice. A Spillway of capacity two leaves the current bit in place and sends the carry to the next row.',
  },
  sorter: {
    title: 'Ordered Rain', subtitle: 'THREE-VALUE SORTING NETWORK',
    description: 'Three groups of Collisions, Echoes and Merges reconstruct the larger values. The network sorts staggered frames and queues any waiting partners in arrival order.',
  },
  rhythm: {
    title: 'Three Tides', subtitle: 'THREE PERIODIC LOOPS',
    description: 'Three seeds are injected at the start. The loops return every 11, 13 and 17 ticks. Their combined state repeats after 2,431 ticks.',
  },
  fsm: {
    title: 'Remembering Path', subtitle: 'FINITE-STATE MACHINE',
    description: 'A spatial decoding tree recognizes 101 in a binary stream. A feedback drop stores the state. The routing and charge at each leaf determine the next state. A second transition table implements parity.',
  },
};

export function entryText(entry, field) {
  if (isEnglish()) {
    const translation = CASE_TEXT[entry?.id] ?? BUILTIN_TEXT[entry?.id];
    if (translation && Object.hasOwn(translation, field)) return translation[field];
  }
  return entry?.[field];
}

const CONTRACT_ERRORS = {
  '调查台的尺寸固定。': 'The investigation board dimensions are fixed.',
  '初始种子固定；不得注入预制答案。': 'Keep the original seeds on the investigation board.',
  '维修储时室的额外延迟须在 1–256 ticks 内。': 'A Delay used in this repair can add 1–256 ticks.',
};

// Keep interpolation data such as port names and imported fields verbatim.
export function errorText(message) {
  if (!isEnglish() || typeof message !== 'string') return message;
  if (Object.hasOwn(CONTRACT_ERRORS, message)) return CONTRACT_ERRORS[message];
  const fixed = message.match(/^维修区外的材料和端口固定：(.*)$/);
  if (fixed) return `Materials and ports outside the repair area are fixed at ${fixed[1]}.`;
  const outside = message.match(/^不能在维修区外增加材料：(.*)$/);
  if (outside) return `Cell ${outside[1]} is outside the repair area.`;
  const material = message.match(/^本次维修不提供 (.*)$/);
  if (material) return `This repair does not allow ${material[1]}.`;
  return message;
}
