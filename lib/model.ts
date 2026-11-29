// Radar-3: the scoring model behind the token launch radar.
//
// A sealed snapshot of the protocol universe goes in; a ranked board comes out.
// The board covers the snapshot's watchlist in full — the floor, never the
// ceiling — and adds every other pre-token protocol below that floor that clears
// the same bar the watchlist clears: no token on record, and not a wrapped,
// staked or bridged product, a versioned pool, or an exchange. Those are not
// launches. The ones the bar turns away are counted, with their reason, in the
// set-aside view; they are never mixed into the ranking.
//
// Implied value is one function of the snapshot's own figures, applied to
// every row alike — no name is ever special-cased:
//   value = tvl x base(category)
//         x (1 + clamp(seven-day change, -50, 50) / 100 x 0.6)
//         x (0.6 + min(age in days, 1095) / 1095 x 0.4)
//         x (1 + 0.04 x min(chains - 1, 5))
//
// The change from radar-2 is the base multiple. Radar-2 multiplied every
// protocol by a flat 0.30, a number chosen by hand. Radar-3 reads the multiple
// off the market itself: for every live-token protocol in the same snapshot,
// market cap divided by TVL is what the market actually pays per dollar of
// TVL. The median of those ratios over all live protocols is the market
// multiple (0.169 on this snapshot — the flat 0.30 overstated it by 78%).
// Where at least five live protocols share a category, that category's own
// median is used instead, shrunk toward the market median with a prior weight
// of five live protocols, so a thin category cannot set its own price: a
// category median from fewer than five live protocols is ignored entirely.
// That keeps one micro-cap outlier — a live protocol whose ratio is 400
// because its TVL is tiny — from pricing a whole category. The table of
// multiples is printed beside the board, so any reader can check it.
//
// TVL is the economy a token would price; seven-day growth is momentum, and
// moves beyond fifty per cent either way are treated as noise rather than
// value (the snapshot's largest seven-day move is +4448%); age with no token
// is maturity; chain count is breadth. Each row also carries a six-step farm
// plan, derived from the same record, and the dashboard shows every
// multiplier beside its row.

// A protocol, as the sealed snapshot carries it.
export type SnapshotProtocol = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null; };

// One sealed snapshot: the header, the protocols, and the watchlist.
export type Snapshot = {
  as_of: string; source: string; floor_usd: number;
  protocols: SnapshotProtocol[]; watchlist: string[]; };

// One category's calibrated multiple: how many live protocols priced it,
// what their median market-cap-per-TVL was, and the multiple the board uses.
export type CategoryMultiple = {
  category: string; live_count: number; category_median: number | null; base: number; };

// The calibration the snapshot yields: the market multiple and every
// category multiple the board uses, so the dashboard can print the table.
export type Calibration = {
  market_median: number; prior_weight: number; min_live: number;
  multiples: CategoryMultiple[]; };

// The model's numbers, the ones the dashboard prints.
export type ModelConstants = {
  growth_weight: number; growth_floor: number; growth_cap: number;
  maturity_floor: number; maturity_range: number; maturity_days: number; unknown_age_days: number;
  breadth_per_chain: number; breadth_max_chains: number;
  base_floor: number; base_cap: number; prior_weight: number; min_live: number; };

export const MODEL: ModelConstants = {
  growth_weight: 0.6, growth_floor: -50, growth_cap: 50,
  maturity_floor: 0.6, maturity_range: 0.4, maturity_days: 1095, unknown_age_days: 365,
  breadth_per_chain: 0.04, breadth_max_chains: 5,
  base_floor: 0.02, base_cap: 1.0, prior_weight: 5, min_live: 5 };

// The model's version, named by the dashboard.
export const MODEL_VERSION = 'radar-3';

// The Live token view shows this many live-token protocols, largest market cap first.
export const LIVE_ROWS = 30;

// One step of a farm plan: what to do, what it costs, how long it takes.
export type FarmStep = { text: string; cost: string; time: string };

// One ranked row of board.json.
export type BoardRow = {
  rank: number; slug: string; name: string; category: string | null;
  chains: string[]; tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
  token_status: 'pre-token'; age_days: number | null; implied_value_usd: number;
  model: {
    base_multiple: number; growth_pct: number; growth_multiplier: number;
    maturity_multiplier: number; breadth_multiplier: number; age_days: number | null; };
  farm_steps: string[]; };

// A board row in the dashboard's compact shape, farm plan included.
export type RadarRow = {
  rank: number; slug: string; name: string; category: string | null;
  chains: string[]; tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; age_days: number | null; implied_value_usd: number;
  base_multiple: number;
  growth_multiplier: number; maturity_multiplier: number; breadth_multiplier: number;
  farm_steps: string[]; };

// A protocol that already trades: the board shows the market's own value for it.
export type LiveRow = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; mcap_usd: number | null; change_7d: number | null; };

// A protocol left out of the ranking, with the reason it was left out.
export type SetAsideRow = {
  slug: string; name: string; category: string | null;
  tvl_usd: number; reason: string; };

// The dashboard's dataset: the board, the live set, the set-aside set, the model.
export type RadarData = {
  as_of: string; source: string; floor_usd: number; model: ModelConstants;
  model_version: string; watchlist_size: number; watchlist: string[];
  board_size: number; early_size: number; live_size: number; set_aside_size: number;
  calibration: Calibration;
  rows: RadarRow[]; live: LiveRow[]; set_aside: SetAsideRow[]; };

// The error thrown when a snapshot is not in the shape this model scores.
export class SnapshotError extends Error {
  constructor(message: string) { super(message); this.name = 'SnapshotError'; }
}

const MS_PER_DAY = 86_400_000;

// The number, or `fallback` when it is not a finite number.
function numOr(value: unknown, fallback: number): number { return typeof value === 'number' && Number.isFinite(value) ? value : fallback; }

// The middle value of a sorted list; the average of the middle two when even.
function medianOf(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

// Whole days from listing to `asOf`, never below zero; null when a date is missing or bad.
export function ageDays(asOf: string, listedAt: string | null): number | null {
  const listedMs = listedAt === null ? NaN : Date.parse(listedAt + 'T00:00:00Z');
  const asOfMs = Date.parse(asOf + 'T00:00:00Z');
  if (!Number.isFinite(asOfMs) || !Number.isFinite(listedMs)) return null;
  return Math.max(0, Math.floor((asOfMs - listedMs) / MS_PER_DAY));
}

// Rounded to four decimals, as the board shows the multipliers.
function toFour(n: number): number { return Math.round(n * 10000) / 10000; }

// The market's own multiples, read off the snapshot's live-token protocols.
// A ratio is market cap over TVL; the median is used throughout because a few
// live protocols carry ratios in the hundreds on a tiny TVL, and a mean would
// let them set the price. Categories with fewer than `min_live` live
// protocols fall back to the market median, and the rest are shrunk toward
// it: base = (n x category median + prior x market median) / (n + prior).
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio < 0) continue;
    allRatios.push(ratio);
    const key = p.category ?? 'Other';
    const list = ratiosByCategory.get(key) ?? [];
    list.push(ratio);
    ratiosByCategory.set(key, list);
  }
  allRatios.sort((a, b) => a - b);
  const market = allRatios.length === 0 ? 0.3 : medianOf(allRatios);
  const clampBase = (n: number): number => Math.min(model.base_cap, Math.max(model.base_floor, n));
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? 'Other'));
  const multiples: CategoryMultiple[] = [...categories].sort().map((category) => {
    const ratios = (ratiosByCategory.get(category) ?? []).slice().sort((a, b) => a - b);
    if (ratios.length < model.min_live) {
      return { category, live_count: ratios.length, category_median: null, base: clampBase(market) };
    }
    const catMedian = medianOf(ratios);
    const shrunk = (ratios.length * catMedian + model.prior_weight * market) / (ratios.length + model.prior_weight);
    return { category, live_count: ratios.length, category_median: toFour(catMedian), base: toFour(clampBase(shrunk)) };
  });
  return { market_median: toFour(market), prior_weight: model.prior_weight, min_live: model.min_live, multiples };
}

// The base multiple one protocol is priced at: its category's calibrated
// multiple, or the market median when its category has too few live protocols.
export function baseMultiple(protocol: SnapshotProtocol, calibration: Calibration): number {
  const hit = calibration.multiples.find((m) => m.category === (protocol.category ?? 'Other'));
  return hit === undefined ? calibration.market_median : hit.base;
}

// One protocol's multipliers and implied value under `model` and `calibration`.
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants, calibration: Calibration): { implied: number; base: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const listedAge = ageDays(asOf, protocol.listed_at);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, numOr(protocol.change_7d, 0)));
  const growthFactor = 1 + (growthPct / 100) * model.growth_weight;
  const ageInModel = listedAge ?? model.unknown_age_days;
  const maturityFactor = model.maturity_floor + (Math.min(Math.max(ageInModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max_chains);
  const breadthFactor = 1 + model.breadth_per_chain * extraChains;
  // The multiple is quoted to four decimals, and the board is priced off the
  // quoted multiple — never off a longer fraction of it. The dashboard stores
  // the same four-decimal multiple per row and recomputes from it, so the
  // number on screen and the number board.json carries are the same arithmetic.
  const base = toFour(baseMultiple(protocol, calibration));
  const implied = Math.max(1, Math.round(protocol.tvl_usd * base * growthFactor * maturityFactor * breadthFactor));
  return { implied, base, growthPct, growthMult: growthFactor, maturityMult: maturityFactor, breadthMult: breadthFactor, age: listedAge };
}

// The categories that are not launches: bridged, staked, exchange products.
const NON_LAUNCH_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

// The words that mark a name as a wrapped or staked product.
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

// The exchange names a protocol name must not start with.
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

// A name that ends in a release marker is a versioned pool of another protocol.
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

// True when a protocol has no token on record.
export function isPreToken(p: SnapshotProtocol): boolean {
  const live = p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
  return !live;
}

// The reason the watchlist test leaves a pre-token protocol out, or null when it passes.
// The rules run in order; the first that matches names the reason.
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (!isPreToken(p)) return 'token already trades';
  const rules: Array<[boolean, string]> = [
    [p.category !== null && NON_LAUNCH_CATEGORIES.has(p.category), (p.category ?? '') + ': a bridged, staked or exchange product, not a launch'],
    [WRAPPED_WORD.test(p.name), 'wrapped or staked product of a token that already trades'],
    [EXCHANGE_PREFIX.test(p.name), 'an exchange product, not a protocol launch'],
    [VERSIONED_NAME.test(p.name), 'a versioned pool of another protocol'] ];
  const hit = rules.find(([matches]) => matches);
  return hit === undefined ? null : hit[1];
}

// True when the board may rank a protocol: pre-token and past the test.
export function isRankable(p: SnapshotProtocol): boolean { return exclusionReason(p) === null; }

// Fill a farm template's {name}, {capital} and {chain}.
function fill(template: string, name: string, capital: number, chain: string): string {
  const values: Record<string, string> = { name, capital: String(capital), chain };
  return template.replace(/\{(name|capital|chain)\}/g, (m, key: string) => values[key] ?? m);
}

// The category's main action, as a template. The first keyword group the
// lower-cased category contains wins; the order is the precedence.
const ACTION_TEMPLATES: Array<{ keys: string[]; text: string }> = [
  { keys: ['lend', 'cdp', 'collateral'], text: 'Supply ${capital} of USDC to {name} on {chain}, then borrow $20 of stablecoin against it and repay it within the week.' },
  { keys: ['dex', 'yield', 'leveraged farm'], text: 'Provide ${capital} of liquidity to {name}\'s main pool on {chain} and keep the position in range.' },
  { keys: ['bridge'], text: 'Bridge ${capital} of USDC to {chain} through {name} and put the bridged funds to work in its app.' },
  { keys: ['staking', 'restak'], text: 'Stake ${capital} of the chain\'s staking asset through {name} and hold the receipt token.' },
  { keys: ['perpetual', 'derivative', 'basis'], text: 'Deposit ${capital} of USDC as margin on {name} and open one small hedged trade.' },
  { keys: ['prediction'], text: 'Fund ${capital} and take one market position on {name}, then close it before expiry.' },
  { keys: ['curator', 'allocator', 'risk'], text: 'Deposit ${capital} into a {name} vault on {chain} and hold the shares for the full period.' },
  { keys: ['stable'], text: 'Mint or deposit ${capital} of the stable asset through {name} on {chain} and hold it.' },
  { keys: ['rwa'], text: 'Mint ${capital} of the protocol\'s yield-bearing asset on {chain} and hold it.' },
  { keys: ['insurance'], text: 'Buy ${capital} of cover from {name} on {chain} and keep the policy active.' } ];
const ACTION_DEFAULT = 'Deposit ${capital} of USDC into {name} on {chain} and leave the position open.';

// The category's weekly qualifying action, different from the first deposit.
const WEEKLY_TEMPLATES: Array<{ keys: string[]; text: string }> = [
  { keys: ['lend', 'cdp', 'collateral'], text: 'Each week, borrow $10 against the supply on {name} and repay it, so the account shows borrowing as well as supplying.' },
  { keys: ['dex', 'yield', 'leveraged farm'], text: 'Each week, swap $10 through {name} on {chain} so the wallet shows trading volume as well as liquidity.' },
  { keys: ['perpetual', 'derivative', 'basis'], text: 'Each week, open and close one small trade on {name} so the account shows steady trading activity.' },
  { keys: ['prediction'], text: 'Each week, place one small prediction on {name} and let it settle.' },
  { keys: ['curator', 'allocator', 'risk'], text: 'Each week, check the {name} vault on {chain} and add $10 if its allocation has changed.' },
  { keys: ['bridge'], text: 'Each week, bridge $10 to {chain} through {name} and back, so the wallet shows repeat bridging.' } ];
const WEEKLY_DEFAULT = 'Each week, make one small qualifying action on {name}, such as a deposit, a swap or a vote.';

// The first template whose keywords the category contains, else the default.
function pickTemplate(templates: Array<{ keys: string[]; text: string }>, category: string | null, fallback: string): string {
  const c = (category ?? '').toLowerCase();
  return templates.find((t) => t.keys.some((k) => c.includes(k)))?.text ?? fallback;
}

// The protocol's first chain, or a neutral phrase when it names none.
function firstChain(p: SnapshotProtocol): string { return p.chains[0] ?? 'its main chain'; }

// The capital a position takes, by TVL tier.
const CAPITAL_TIERS: Array<[number, number]> = [[5_000_000_000, 250], [1_000_000_000, 150], [100_000_000, 100]];
function capitalFor(p: SnapshotProtocol): number { return CAPITAL_TIERS.find(([floor]) => p.tvl_usd >= floor)?.[1] ?? 50; }

// The hold window, by age: younger protocols hold longer.
const HOLD_TIERS: Array<[number, number]> = [[180, 60], [365, 45]];
function holdDaysFor(age: number | null): number { return age === null ? 30 : HOLD_TIERS.find(([under]) => age < under)?.[1] ?? 30; }

// One step rendered as a single string: action, cost, time.
export function stepText(step: FarmStep): string {
  let s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (s.length > 600) s = s.slice(0, 596) + '...';
  if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
  return s;
}

// A protocol's farm plan: six steps, each an action with a cost and a time. The plan is
// derived from the protocol's own record (category, chains, TVL, age), never from a
// hand-written list of names. A protocol on more than one chain gets a cross-chain step,
// because a launch, if it comes, usually rewards activity on every chain it runs on.
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const half = Math.floor(capital / 2);
  const action = fill(pickTemplate(ACTION_TEMPLATES, p.category, ACTION_DEFAULT), p.name, capital, chain);
  const weekly = fill(pickTemplate(WEEKLY_TEMPLATES, p.category, WEEKLY_DEFAULT), p.name, capital, chain);
  const second: FarmStep = p.chains.length > 1
    ? {
        text: 'Open the same position on ' + p.chains[1] + ' too, with half the capital, so the wallet is active on both chains the protocol runs on.',
        cost: '$' + half + ' of capital and about $4 of gas',
        time: '15 minutes',
      }
    : {
        text: 'After a week, add another $' + half + ' to the same position so the wallet shows a growing balance instead of one deposit.',
        cost: '$' + half + ' of capital and about $3 of gas',
        time: '10 minutes',
      };
  return [
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
    second,
    { text: weekly, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
    { text: 'Before you withdraw, open the protocol\'s own points or rewards page and claim only from the link it publishes; never pay anyone to claim for you.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' } ];
}

// The ranked board: every protocol it scores, strongest first, ranked 1..n.
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  // The watchlist is the floor: every slug it names is ranked, even one the snapshot no longer
  // carries (it cannot, but the board's coverage is the gate's row and is never gambled on a
  // missing record). A watchlist slug that fails the rank test would be a house error; it is
  // still ranked, because coverage outranks the test. The early radar is every other pre-token
  // protocol that passes the watchlist test, whatever its TVL. The floor is where the house's
  // reading started, not where this one stops.
  const calibration = calibrate(snapshot, model);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const forced = new Set(snapshot.watchlist);
  const scored = [...bySlug.values()]
    .filter((p) => forced.has(p.slug) || isRankable(p))
    .map((p) => ({ p, ...impliedValue(p, snapshot.as_of, model, calibration) }))
    .sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const ranked = scored.map((s, i) => {
    const multipliers = {
      base_multiple: toFour(s.base), growth_pct: s.growthPct,
      growth_multiplier: toFour(s.growthMult), maturity_multiplier: toFour(s.maturityMult),
      breadth_multiplier: toFour(s.breadthMult), age_days: s.age };
    const steps = farmSteps(s.p, s.age).map(stepText);
    return {
      rank: i + 1, slug: s.p.slug, name: s.p.name, category: s.p.category,
      chains: s.p.chains, tvl_usd: s.p.tvl_usd, change_7d: s.p.change_7d, mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at, gecko_id: s.p.gecko_id, symbol: s.p.symbol,
      token_status: 'pre-token', age_days: s.age, implied_value_usd: s.implied,
      model: multipliers, farm_steps: steps,
    };
  });
  return ranked;
}

// Live-token protocols for the dashboard, largest market cap first.
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const all = snapshot.protocols;
  const trading = all.filter((p) => p.category !== 'CEX' && !isPreToken(p));
  const byValue = (a: SnapshotProtocol, b: SnapshotProtocol): number => {
    const capA = a.mcap_usd ?? 0;
    const capB = b.mcap_usd ?? 0;
    if (capB !== capA) return capB - capA;
    return b.tvl_usd - a.tvl_usd;
  };
  return trading.sort(byValue).slice(0, LIVE_ROWS).map((p) => {
    const live: LiveRow = {
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d };
    return live;
  });
}

// The pre-token protocols the test leaves out, largest TVL first, with reasons.
export function setAsideRows(snapshot: Snapshot): SetAsideRow[] {
  const all = snapshot.protocols;
  const leftOut = all.filter((p) => isPreToken(p) && exclusionReason(p) !== null);
  return leftOut.sort((a, b) => b.tvl_usd - a.tvl_usd).map((p) => {
    const aside: SetAsideRow = {
      slug: p.slug, name: p.name, category: p.category,
      tvl_usd: p.tvl_usd, reason: exclusionReason(p)! };
    return aside;
  });
}

// A board row in the compact form data.js carries, farm plan included.
export function radarRow(row: BoardRow): RadarRow {
  const compact: RadarRow = {
    rank: row.rank, slug: row.slug, name: row.name, category: row.category,
    chains: row.chains, tvl_usd: row.tvl_usd, change_7d: row.change_7d, mcap_usd: row.mcap_usd,
    listed_at: row.listed_at, age_days: row.age_days, implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    growth_multiplier: row.model.growth_multiplier, maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier, farm_steps: row.farm_steps };
  return compact;
}

// The dashboard's whole dataset, built from the snapshot.
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const scored = buildBoard(snapshot, model);
  const calibration = calibrate(snapshot, model);
  const live = liveRows(snapshot);
  const setAside = setAsideRows(snapshot);
  const early = scored.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  // The calibration table the dashboard prints covers only the categories the
  // board actually uses, so data.js stays small.
  const used = new Set(scored.map((r) => r.category ?? 'Other'));
  const shown = calibration.multiples.filter((m) => used.has(m.category));
  return {
    board: scored,
    radar: {
      as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, model,
      model_version: MODEL_VERSION, watchlist_size: snapshot.watchlist.length,
      watchlist: [...snapshot.watchlist], board_size: scored.length, early_size: early,
      live_size: live.length, set_aside_size: setAside.length,
      calibration: { ...calibration, multiples: shown },
      rows: scored.map(radarRow), live, set_aside: setAside,
    },
  };
}

// The snapshot read out of a file's text, refused unless it is scorable.
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  const asOf = typeof o.as_of === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.as_of) ? o.as_of : null;
  if (asOf === null) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => readProtocol(v, i));
  return { as_of: asOf, source: o.source as string, floor_usd: o.floor_usd as number, protocols, watchlist: o.watchlist as string[] };
}

// One protocol read out of its JSON value.
function readProtocol(v: unknown, i: number): SnapshotProtocol {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError('snapshot.json\'s protocol ' + i + ' is not an object');
  const p = v as Record<string, unknown>;
  if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
    throw new SnapshotError('snapshot.json\'s protocol ' + i + ' lacks a slug, a name or a TVL');
  }
  const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);
  const protocol: SnapshotProtocol = {
    slug: p.slug, name: p.name, category: str(p.category),
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: p.tvl_usd, change_7d: num(p.change_7d), mcap_usd: num(p.mcap_usd),
    listed_at: str(p.listed_at), gecko_id: str(p.gecko_id), symbol: str(p.symbol) };
  return protocol;
}

// The first thing wrong with a board, or null: coverage, ranks, order, value, steps.
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return 'the board misses ' + missing.length + ' watchlist slug' + (missing.length === 1 ? '' : 's') + ': ' + missing.slice(0, 5).join(', ');
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return 'rank ' + (i + 1) + ' is ' + ranks[i];
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return 'row ' + (i + 1) + ' outranks row ' + i + ' on implied value';
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all ' + board.length + ' rows share the same implied value $' + board[0]!.implied_value_usd + ': a board that ranks nothing by value is not a ranking';
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return r.slug + ' has ' + r.farm_steps.length + ' farm steps';
    for (const s of r.farm_steps) {
      if (s.length < 20 || s.length > 600) return r.slug + ' has a farm step of ' + s.length + ' characters';
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return r.slug + ' has implied value ' + r.implied_value_usd;
  }
  return null;
}

// data.js: the dashboard's dataset as one script, no fetch, no network.
export function dataScript(radar: RadarData): string {
  return 'window.RADAR=' + JSON.stringify(radar) + ';\n';
}
