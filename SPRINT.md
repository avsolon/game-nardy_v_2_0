# Sprint Nardy

Sprint is a third local game variant, alongside Long and Short Nardy. It uses
the same Short Nardy move generator and board; only the initial placement,
piece count and match controller differ.

## Rules and layout

`src/game/variantConfig.ts` defines `piecesCount` and `initialPlacement` for
each variant. Point numbers in that file are the Short Nardy point numbers:
White starts on 24, 23, 22; Black starts on the mirrored 1, 2, 3. The shared
rules in `src/game/rules.ts` handle hitting, bar re-entry, blocked points,
mandatory dice use, bearing off and the result: single (1), mars (2), cox (3).

## Match settings

Edit `SPRINT_MATCH_CONFIG` (or the exported constants) in `src/game/sprint.ts`:

| Option | Default | Meaning |
| --- | --- | --- |
| `matchTargetPoints` | `15` | First player to reach this score wins the match. |
| `mainTimeMinutes` | `8` | Initial time **per player for the whole match**. |
| `incrementSeconds` | `8` | Fischer increment after every finished turn. |
| `capIncrementAtMainTime` | `false` | Set `true` if the time must never exceed the initial allowance. |
| `enableBreak` | `true` | Show a shared, one-time break button. |
| `breakAfterMinutes` | `45` | Earliest eligible time since the first main dice roll (active match time). |
| `breakDurationMinutes` | `5` | Length of the shared break. |
| `timeoutLosesMatch` | `true` | `false` makes timeout lose only a game (1 point to the opponent, new clock for the timed-out player). |

`MatchTimerService` is independent of the React UI and accepts a monotonic clock
provider for deterministic tests. It pauses on game menu, hidden tab and ads;
the shared break stops both clocks and can be taken once after the threshold.
`SprintBackgammonMode` composes this timer with the match score and round flow.

The Sprint match works versus the computer or two players on one device. The
existing online transport currently supports Long Nardy only; Sprint online
is disabled in the menu rather than silently launching a different variant.

## Verification

```bash
npx vitest run
npx tsc --noEmit
npm run build
```