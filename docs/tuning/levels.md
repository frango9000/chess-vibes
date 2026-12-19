# Difficulty levels: tuning results

Run on 2026-12-16 with `yarn tune --pair <pair> --games 100 --seed 1` (Stockfish 19.0.2 lite, single
thread), all eight series in parallel on one laptop. The starting values passed every rule, so
`src/app/core/difficulty/levels.ts` is unchanged.

## Acceptance rules

- Each level scores at least 60 of 100 against the level below it (win 1, draw a half).
- The novice stand-in scores at least 80 of 100 against level 1.

## Levels

| Level | Name      | Weak move chance | Weak move kind  | Skill level | Search limit |
|-------|-----------|------------------|-----------------|-------------|--------------|
| 1     | Newcomer  | 0.8              | random          | 0           | depth 1      |
| 2     | Beginner  | 0.5              | random          | 0           | depth 1      |
| 3     | Casual    | 0.25             | lower-candidate | 0           | depth 2      |
| 4     | Improver  | 0.1              | lower-candidate | 3           | depth 4      |
| 5     | Club      | 0                | none            | 7           | depth 6      |
| 6     | Strong    | 0                | none            | 12          | depth 10     |
| 7     | Expert    | 0                | none            | 17          | 500 ms       |
| 8     | Maximum   | 0                | none            | 20          | 1000 ms      |

## Scores

| Series              | Win / draw / loss | Score    | Needs | Result |
|---------------------|-------------------|----------|-------|--------|
| novice vs level 1   | 96 / 0 / 4        | 96 / 100 | 80    | PASS   |
| level 2 vs level 1  | 93 / 3 / 4        | 94.5     | 60    | PASS   |
| level 3 vs level 2  | 99 / 0 / 1        | 99       | 60    | PASS   |
| level 4 vs level 3  | 96 / 2 / 2        | 97       | 60    | PASS   |
| level 5 vs level 4  | 96 / 0 / 4        | 96       | 60    | PASS   |
| level 6 vs level 5  | 92 / 8 / 0        | 96       | 60    | PASS   |
| level 7 vs level 6  | 86 / 14 / 0       | 93       | 60    | PASS   |
| level 8 vs level 7  | 92 / 8 / 0        | 96       | 60    | PASS   |

## Notes

- Every step is much larger than the rule requires (93 to 99 points). The rules prove the order of
  the levels, not that the steps between them are gentle; a player moving up one level may find the
  jump steep.
- Time-limited levels (7 and 8) depend on the device's speed: on a slow phone they search less
  deeply than in these runs.
