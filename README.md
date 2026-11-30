# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/li123shengsheng-cyber/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/li123shengsheng-cyber/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed snapshot of 758 DefiLlama protocols,
ranks the 198 pre-token protocols by the implied value of a token they might
one day issue, and gives each one a six-step farm plan. The dashboard is a
static page — board, top-10 chart, search and filters, a detail view per
protocol, live-token and set-aside tabs — with no network at all.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

Node 22 or later, standard library only. The same snapshot always produces
the same bytes: run it twice and `diff -r` the two outputs.

## The model: radar-3

Implied value is one function of the snapshot's own figures, applied to every
row alike — no protocol name is ever special-cased:

```
implied = round( tvl_usd
  x base(category)
  x (1 + clamp(change_7d, -50, 50) / 100 x 0.6)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4)
  x (1 + 0.04 x min(chains - 1, 5)) )
```

The base multiple is the radar-3 change. Radar-2 multiplied every protocol by
a flat 0.30, a number chosen by hand. Radar-3 reads the multiple off the
market itself: for every live-token protocol in the same snapshot, market cap
divided by TVL is what the market actually pays per dollar of TVL. The median
of those ratios over all live protocols is the market multiple — 0.169 on this
snapshot, so the flat 0.30 overstated it by 78%. Where at least five live
protocols share a category, that category's own median is used instead, shrunk
toward the market median with a prior weight of five live protocols, so a thin
category cannot set its own price. A category median from fewer than five live
protocols is ignored entirely: one micro-cap outlier — a live protocol whose
ratio is 400 because its TVL is tiny — must not price a whole category. The
medians are used rather than means for the same reason. The dashboard prints
the whole calibration table beside the formula, so any reader can check it.

On this snapshot the market median is x0.1691, and six categories are priced
by their own median (shrunk toward the market median): Dexs x0.29 (11 live),
RWA x0.24 (9), Basis Trading x0.36 (8), Lending x0.14 (15), Yield x0.13 (13),
Yield Aggregator x0.11 (5). Every other category uses the market median.

The other three factors are unchanged from radar-2, except the growth clamp,
which tightened from ±150% to ±50%: the snapshot's largest seven-day move is
+4448%, and a move that size is noise, not value. Seven rows on the board
have a seven-day move beyond ±50%.

TVL is the economy a token would price; seven-day growth is momentum; age
with no token is maturity; chain count is breadth.

## The board

- **Watchlist first:** all 40 watchlist protocols (TVL ≥ $50M, no token on
  record, not a wrapped, staked or bridged product, versioned pool or
  exchange) are ranked. The board then adds 158 early pre-token protocols
  below that floor that pass the same test, whatever their TVL.
- **Set aside, not hidden:** protocols whose token already trades are shown
  on the Live token tab at their real market cap, and pre-token protocols the
  test turns away (wrapped, staked or bridged products, versioned pools,
  exchange products) are counted with their reason on the Set aside tab.
- **Farm plans:** six steps per protocol, derived from its own record —
  category, chains, TVL, age — each with a cost and a time. A protocol on
  more than one chain gets a cross-chain step.

## What changed in this polish round

Radar-3 replaces the hand-picked 0.30 base multiple with the market-calibrated
one above, and tightens the growth clamp to ±50%. Against radar-2 on the same
snapshot: the top six keep their order, 8 of the top 10 stay in the top 10,
66 of 198 rows move ten or more ranks (Spearman 0.968), the median implied
value falls from $5.6M to $3.3M, and the largest implied value falls from
$0.78B to $0.44B. The board is the same 198 rows; the selection rule did not
change.

## Files

- `main.ts` — entrypoint: reads the snapshot, writes `board.json`, `data.js`,
  `dashboard/`, `screenshots/` and `dossier.json`.
- `lib/model.ts` — radar-3: calibration, implied value, farm plans, board.
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`).
- `vendor/makefun-board.ts` — the make.fun dossier library, as shipped in
  the competition kit.
- `screenshots/` — the board, a detail view and a filtered view, taken from
  this dashboard.
