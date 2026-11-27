# Replay a solved investigation

As a player, I want to give a friend the experiment that exposed my machine's fault so they can compare the original with my repair in their own copy of RILL.

## Acceptance criteria

1. The repair result offers a specimen download when the current grid passes verification and the player has a saved counterexample for that case. Either milestone on its own is insufficient.
2. The existing Archive can open the downloaded `rill-experiment/1` JSON. Machine A is the original faulty blueprint. Machine B is the exact grid that passed verification, including any legal alternative routing or timing. The file identifies both roles in the language of the exporting edition.
3. The file preserves the case's comparison rule and the witness's input schedule, even when the player has since edited the inputs. A zero-valued drop, the tick it arrived and an empty external schedule in a seeded feedback machine each retain their meaning.
4. The Archive recomputes observations from the two grids. The file opens immediately after the witness tick and includes an observation horizon sufficient for the recorded schedule and the case budget, within the workbench's 100,000-tick limit.
5. In *The Weight of Permission*, a witness with data 7 and permission 1 at tick 9 exposes the faulty Merge. Replacing it with Reservoir, verifying the repair and reopening the specimen in a fresh browser should show A = 8 and B = 7 at tick 28. The zero-permission sample alone does not expose this difference.
6. Both language editions retain the existing verification report download and can import a specimen from the other edition.
