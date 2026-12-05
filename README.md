# token-radar-makefun

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kailozetto/token-radar-makefun/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kailozetto/token-radar-makefun/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar (radar-3): a pre-token protocol launch radar. It reads a sealed snapshot of every protocol DefiLlama tracks, ranks the ones that record no token by what their launch would be worth, and hands back a web dashboard with the board, a detail view for every protocol and a costed farm plan for each one.

## The model

Nothing is special-cased by name. Every number is fitted from the snapshot's own figures at build time:

- **Size curve**: OLS on log market cap against log TVL over the traded peers (`mcap = exp(a + b × ln(TVL))`, slope 0.52 on this snapshot). A giant protocol's token is worth proportionally less of its TVL than a small one's.
- **Category tilt**: each category's median mcap/TVL among its traded peers, winsorized at the 90th percentile and shrunk toward the global median (prior weight 5), clamped to 0.2–5x so one tiny-TVL outlier cannot set a category's multiple.
- **Growth**: 7-day TVL change clamped to −80%…+200%, weight 0.8. **Maturity**: 0.55 + min(age, 1460d)/1460d × 0.6 (unknown age: 365 days).
- **Token odds**: the share of protocols in the same category and age band that already record a token, shrunk hierarchically — the cell toward its age band's rate (prior weight 10), the band's rate toward the global share (prior weight 20) — clamped to 5–95%. Radar-2 shrank the cell straight to the global share; on held-out halves of this snapshot the hierarchy's log-loss is 0.56 against the global rate's 0.69, so the hierarchy is what ships.
- **Implied value = fitted launch value × token odds.** The board ranks 198 protocols: the whole 40-protocol watchlist plus 158 early ones below the floor. Wrapped, staked and bridged products of tokens that already trade are never ranked.
- **Held-out tests** (run at build time, shown on the dashboard): the traded peers are split in two by a hash of their slug; the fitted value the board actually uses (curve × tilt × growth × maturity) is fitted on one half and scored on the other — median absolute log10 error 0.47 vs a flat 0.25 × TVL baseline's 0.74, and vs 0.57 for curve × tilts alone (the radar-2 test). A second hash split (0.59 vs 0.62), a walk-forward split fitted on the older half (0.46 vs 0.60) and a placebo with shuffled category labels (0.54) are printed beside it: the full formula beats the flat baseline on every split.
- **Farm plans**: seven steps for every row, each with its cost and time; the weekly step is written in the category's own terms (borrow-and-repay for lending, swaps for a DEX, reward restaking for staking), and the top 10 rows get two further steps drawn from their own record — a second chain, a seven-day TVL move, their youth — or a 30-day top-up. Every row's detail view shows the evidence behind its numbers: the protocols in its odds cell, its age band's rate, the traded peers behind its tilt.
- **Farm verdicts**: a stated 5% airdrop pool split among an estimated √ (TVL / $1,000) farmers, compared with the cost of farming one position. 53 Farm / 113 Thin / 32 Skip on this snapshot.

The dashboard also carries a ledger accounting for all 758 protocols in the snapshot (ranked 198, live tokens shown 24, the rest set aside with reasons) and a live-token view at the market's own values.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node.js 22.18 or later, standard library only. `main.ts` reads the snapshot, writes `board.json` (198 rows, each with an implied value and a 7-step farm plan), `data.js`, copies `dashboard/` and `screenshots/` to the output directory and writes `dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. Open `out/dashboard/index.html` in a browser — it renders with no network. Two runs write byte-identical output.

## Layout

- `main.ts` — the entrypoint the grader runs
- `lib/model.ts` — the fitted value + odds model, the board builder, the farm plans
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit
- `dashboard/` — the static page (index.html, app.css, app.js)
- `screenshots/` — the board, a protocol's detail view and a filtered view

---

<sub>Entered on [make.fun](https://make.fun/?ref=9yse1mw5&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
