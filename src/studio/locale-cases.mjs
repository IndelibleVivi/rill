/** English editorial layer for the frozen investigation contracts. IDs remain canonical. */
export const CASE_TEXT = {
  '01-permission': {
    title: 'The Weight of Permission', subtitle: 'RELEASE AND CHARGE',
    brief: 'This room is said to wait for permission, then release the data unchanged. Every archived test used a permission droplet with zero charge. Is that evidence enough?',
    discovery: 'Keep the timing fixed and change the permission droplet’s charge. Find an experiment that separates being allowed through from being altered.',
    repairGoal: 'Each data droplet must wait for one release droplet and leave with its charge unchanged. Pair the two inlet queues in FIFO order.',
    hypotheses: [{ id: 'weight', text: 'The permission charge participates in the calculation.' }, { id: 'late', text: 'Permission arrived too late and the data evaporated.' }, { id: 'zero', text: 'A zero charge is the same as no input.' }],
    hint: 'Does the excess at out equal the charge at release? Both rooms wait, but they treat the second droplet differently.',
    explanation: 'The faulty Merge waits for two drops and adds their charges. A Reservoir also waits for two. It releases the data from behind with its original charge. Permission with zero charge hid the difference. A zero-charge drop still counts as a signal.'
  },
  '02-crossing': {
    title: 'Two Drops, No Meeting', subtitle: 'INDEPENDENT LANES',
    brief: 'Two canals cross on a flat surface. The archive records only signals sent from the west. The other route still has no witness.',
    discovery: 'Send a droplet from the other side too, including a zero charge. Watch both outlets and decide what a crossing really does.',
    repairGoal: 'Route each west drop to east and each north drop to south. Both routes take 8 ticks, even when drops arrive together.',
    hypotheses: [{ id: 'merge', text: 'The junction combines the inlet streams into one queue.' }, { id: 'sum', text: 'The junction adds the two charges.' }, { id: 'north', text: 'The north Inlet rejects zero.' }],
    hint: 'Give the two inlets different values. Does the missing droplet appear at the other outlet? Inspect how the junction chooses its direction.',
    explanation: 'Track receives signals from every side and sends them to one outlet in arrival order. Crossing keeps an independent straight lane for each inlet. Two droplets arriving on the same tick can pass together without being paired.'
  },
  '03-overtake': {
    title: 'The Second Arrives First', subtitle: 'ORDER AND TRAVEL TIME',
    brief: 'Each isolated delivery is correct. Move two deliveries closer together, and the archived order becomes unreliable.',
    discovery: 'Keep the values and choices of two frames fixed, then shorten the input interval. Has the data changed, or only its arrival order?',
    repairGoal: 'A zero choice takes the upper route. Any other choice takes the lower route. Keep the charge and order of data at out.',
    hypotheses: [{ id: 'overtake', text: 'The two paths have different transit times.' }, { id: 'overwrite', text: 'The later frame overwrites the earlier value.' }, { id: 'choice', text: 'The choice signal turns the charge into binary.' }],
    hint: 'Send one frame at a time and measure the first arrival for choice=0 and choice=1. Inspect the two repairable Delay cells.',
    explanation: 'Gate pairs the oldest drops in its two inlet queues and forwards the data unchanged. Both routes meet at one Track. A later drop taking the shorter route can arrive first. Match the total travel time on both routes to restore input order.'
  },
  '04-mux': {
    title: 'The Weave Remembers', subtitle: 'CONTINUOUS SELECTION',
    brief: 'This reconstruction revisits a fault in the first selection loom. All three inputs meet correctly, and isolated selections work. A continuous stream of frames can still betray it.',
    discovery: 'Apply the timing insight from the small machine to this larger one. Use two opposite selections to send data along different routes to one outlet.',
    repairGoal: 'For each frame, select chooses a when zero and b otherwise. Read all three inlets in arrival order and keep the frames in order at out, even when arrivals are staggered.',
    hypotheses: [{ id: 'paths', text: 'The inputs meet correctly, but the selected paths can still overtake.' }, { id: 'barrier', text: 'The three inputs never wait for one another.' }, { id: 'carry', text: 'The branches split the value into carry digits.' }],
    hint: 'Watch ready and barrier first, then measure the delay from each selection to out. Add transit time to the faster side. The arithmetic needs no change.',
    explanation: 'This reconstruction preserves the three-way rendezvous and removes its delay matching. Isolated frames still select the right value. In a dense stream, a later frame can take the faster route and arrive first. Any legal delay combination that preserves order can pass.'
  },
  '05-returns': {
    title: 'Residual Phase', subtitle: 'FEEDBACK AND PERIOD',
    brief: 'The first readings agree. The seeds have already left and no more inputs are scheduled. How long must you watch before trusting that the rhythms match?',
    discovery: 'Inspect the first arrival, then continue to the second return. Zoom out on the timeline and watch a one-period difference accumulate into a phase pattern.',
    repairGoal: 'Use only the two initial seeds. Starting at T5, pulse0 arrives every 17 ticks and pulse1 every 19 ticks. They coincide at T5+323k.',
    hypotheses: [{ id: 'period', text: 'The onset is the same, but the return periods differ.' }, { id: 'input', text: 'The second arrival needs another input.' }, { id: 'growth', text: 'Each lap doubles the charge.' }],
    hint: 'The first arrival traverses only the open path. The second traverses the full feedback loop. Measure the interval between adjacent pulse0 events.',
    explanation: 'The first drops reach both outlets at T5. Only the later arrivals reveal the loop periods. After repair, the loops repeat every 17 and 19 ticks and return to their shared phase every 323 ticks. The phase view plots the recorded outlet events.'
  },
  '06-twin-sevens': {
    title: 'The Weight of Lineage', subtitle: 'TWIN SEVENS',
    brief: 'Both records show 7, 7 at the same ticks. Trace each arrival to find out which injection made it to the outlet.',
    discovery: 'Enable Lineage in the comparison rules. Open First divergence and trace the first drop on each side. Keep both data charges at 7.',
    repairGoal: 'At out, keep every data drop and its paired choice in injection order. Adjust the two Delay cells so both close and widely spaced inputs stay in order.',
    hypotheses: [{id: 'lineage', text: 'The second drop reaches the merge first by the shorter route.'}, {id: 'charge', text: 'One drop changes charge.'}, {id: 'loss', text: 'The first drop disappears and the second is copied.'}],
    hint: 'Send one frame at a time and measure the outlet tick for choice 0 and for choice 1. Make the total transit times match.',
    explanation: 'Both routes preserve charge, but the later 7 gets to the merge first. It carries the second data and the second choice. The outlet records match event for event. Tracing their origins reveals the swap. Adding the same delay to both repaired routes still preserves order.',
  }
};
