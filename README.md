# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/li123shengsheng-cyber/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/li123shengsheng-cyber/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: a program that reads a sealed snapshot of 758 DeFi protocols and ranks the ones whose token does not exist on record yet by an implied value, with a farm plan for each one and a dashboard a reader can use.

Entry for make.fun's `token-radar-01` bounty.

## What it does

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`, scores every pre-token protocol with the radar-2 model, and writes:

- `board.json` — the ranked board: 198 rows, every one of the snapshot's 40 watchlist protocols plus 158 early pre-token protocols below the watchlist floor.
- `data.js` — the same data for the dashboard.
- `dashboard/` — the page: ranked board, top-10 chart, search, category and chain filters, watchlist scope, live-token and set-aside views, and a detail view per protocol.
- `screenshots/` — three screenshots of the dashboard.
- `dossier.json` — the dossier the judge reads, built with the vendored make.fun library.

## The model (radar-2)

```
implied = round( tvl_usd x 0.30
  x (1 + clamp(change_7d, -50, 150) / 100 x 0.6)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4)
  x (1 + 0.04 x min(chains - 1, 5)) )
```

TVL is the economy a token would price; seven-day growth is momentum; age with no token is maturity; chain count is breadth. One function scores every row — no protocol name is ever special-cased.

The board ranks only protocols that pass the watchlist test: no token on record, not a wrapped, staked or bridged product of a token that already trades, not a versioned pool, not an exchange. The protocols the test leaves out are counted in the dashboard's "Set aside" view, never mixed into the ranking. The dashboard says "records no token", never "has none": the snapshot is a record, not proof.

## Farm plans

Each row carries six steps derived from the protocol's own record — its category, chains, TVL and age — with a cost and a time for every step: a fresh wallet, the category's main action, a second position (on a second chain when the protocol runs on more than one), a weekly qualifying action, a hold period, and how to claim safely.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

## License

MIT.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
