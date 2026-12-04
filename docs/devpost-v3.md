## Two machines both say 7

At tick 22, two machines each deliver a drop carrying 7. At tick 23, they do it again. Follow the red and blue traces back across the grid. In one machine, the second drop overtook the first.

RILL began with a question about learning to debug. Once a machine gives you the answer you expect, what could you change to find out how it got there? In RILL you can take hold of a delay, move it one tick and watch the answer change under your hand.

## How it works

The grid is the program. Twelve materials route, copy, combine, hold and release drops carrying nonnegative integers. A drop carrying zero still occupies a place in a queue. Every run follows the same discrete clock, so you can put two machines side by side and compare the value, arrival tick or source of each output. Click an output drop to follow the events that produced it.

## What’s new in 3.1

The English and Chinese editions open directly on a live instrument stage. Drag a parameter tile or turn the wheel over it. Both machines replay to the tick you were inspecting, with the clock still running or paused as you left it. Periodic machines open with a polar dial. It plots recorded arrivals from up to three outlets or probes, connecting nearby beats across rings. A click unlocks the ceramic soundscape.

## Live interactive highlights

- **Twin Sevens.** At T28 the clock rests with both routes visible. Change the upper delay from 8 to 9 and the lower one from 4 to 3. The first seven now comes from the first source frame on both machines. [Play Twin Sevens](https://indeliblevivi.github.io/rill/en.html#stage/twin-sevens)
- **Three Tides.** Three feedback loops return every 11, 13 and 17 ticks. Lengthen one delay while listening. Its taps spread apart and its marks drift around the dial. [Play Three Tides](https://indeliblevivi.github.io/rill/en.html#stage/three-tides)
- **Silent Starvation.** One Reservoir has a zero in its queue and no release coming. The other machine delivered zero at T2. Click the blocked Reservoir and replace it with Track to see both arrivals at the same tick. [Play Silent Starvation](https://indeliblevivi.github.io/rill/en.html#stage/silent-starvation)

The studio also includes six construction puzzles, six investigations, five master machines and an open workbench. A RILLX1 specimen carries the grids, inputs and observation settings into either offline edition.

## How Kiro helped

For the Kiroween entry, Kiro CLI drafted the acceptance criteria and proposed the code for sharing a verified repair. The export pairs the original machine with the player’s repaired grid and the saved input that exposed the fault. Opening that specimen lets another person reproduce the disagreement, even after the player has moved on to a different input. [Kiro feature spec](https://github.com/IndelibleVivi/rill/blob/main/.kiro/specs/repair-specimen/requirements.md)
