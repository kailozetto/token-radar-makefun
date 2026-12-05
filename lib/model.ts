// The token radar's model, radar-3: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol);
// the snapshot's live-token protocols are kept apart and shown as the market's own values, never
// mixed into the ranked board. Nothing is ever special-cased by name: the same functions score
// every row, and every number below is fitted from the snapshot's own figures at build time.
//
// Implied (launch) value, fitted from the traded peers in the same snapshot:
//   1. Size curve: OLS on log(market cap) against log(TVL) over the traded protocols gives
//      fitted_mcap = exp(a + b * ln(tvl)). A sublinear slope (b < 1) means a giant protocol's
//      token is worth proportionally less of its TVL than a small one's.
//   2. Category tilt: each category's median mcap/TVL among its traded peers, shrunk toward the
//      global median with a prior weight of 5 protocols. Categories with few traded peers fall
//      back toward the global multiple instead of trusting a noisy median.
//   3. Growth: clamp(change_7d, -80, 200) per cent, weight 0.8.
//   4. Maturity: 0.55 + min(age_days, 1460) / 1460 * 0.6 (unknown age: 365 days).
//   fitted_value = fitted_mcap * tilt * growthMult * maturityMult
//
// Token odds, from the snapshot's own record, with hierarchical shrinkage (radar-3): the share
// of protocols in the same category and age band that already record a token is a sparse cell,
// so it is shrunk toward its age band's rate (prior weight 10), and the band's rate is itself
// shrunk toward the global share (prior weight 20); the result is clamped to [0.05, 0.95].
// Radar-2 shrank the cell straight to the global share; on held-out halves of this snapshot the
// hierarchy scores a lower log-loss (printed on the dashboard), so the hierarchy is what ships.
//   expected_value = fitted_value * odds
//   implied_value_usd (the board's rank) = round(expected_value)
//
// The held-out tests, run at build time and printed on the dashboard: the traded protocols are
// split in two by a hash of their slug, the model is fitted on one half and used to predict the
// other half's market caps. Radar-2's test scored only the size curve and tilts; radar-3 scores
// the fitted value the board actually uses (curve x tilt x growth x maturity), and adds a
// second hash split, a walk-forward split (fit on the older half, score the newer half), a
// placebo (category labels shuffled on the fit half: the tilts should stop earning their keep)
// and a held-out log-loss for the odds model against the global rate alone. The dashboard
// reports every number, flattering or not: if a term does not beat its baseline held out, the
// page says so.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted value model: everything the dashboard states and the page can recompute. */
export interface FittedModel {
  size_intercept: number;
  size_slope: number;
  global_multiple: number;
  category_tilts: Record<string, number>;
  category_counts: Record<string, number>;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  /** Prior weight shrinking a category x age-band odds cell toward its age band's rate. */
  odds_cell_prior: number;
  /** Prior weight shrinking an age band's odds rate toward the global share. */
  odds_band_prior: number;
  odds_floor: number;
  odds_cap: number;
  global_odds: number;
  /** Held-out tests, fitted on half the traded peers, scored on the other half. */
  heldout: {
    peers_fit: number;
    peers_test: number;
    /** The board's full fitted value (curve x tilt x growth x maturity), median abs log10 error. */
    fitted_median_abs_log10_error: number;
    /** Size curve and tilts alone (what radar-2's test scored), same split. */
    curve_tilt_median_abs_log10_error: number;
    flat_median_abs_log10_error: number;
    fitted_beats_flat: boolean;
    /** Whether the full fitted value beats the flat baseline on all three splits. */
    beats_flat_all_splits: boolean;
    /** A second hash split of the peers, full fitted value against the flat baseline. */
    split2_fitted_median_abs_log10_error: number;
    split2_flat_median_abs_log10_error: number;
    /** Walk-forward: fitted on the older half of the peers, scored on the newer half. */
    walkforward_fitted_median_abs_log10_error: number;
    walkforward_flat_median_abs_log10_error: number;
    walkforward_peers_test: number;
    /** Placebo: category labels shuffled on the fit half (median over seven shuffles), first split. */
    placebo_median_abs_log10_error: number;
  };
  /** Held-out log-loss of the odds model against the global rate alone, same hash split. */
  odds_heldout: {
    protocols_fit: number;
    protocols_test: number;
    model_log_loss: number;
    global_log_loss: number;
    model_beats_global: boolean;
  };
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** The growth and maturity priors: fixed constants of the fitted value, stated on the dashboard. */
const GROWTH_WEIGHT = 0.8;
const GROWTH_FLOOR = -80;
const GROWTH_CAP = 200;
const MATURITY_FLOOR = 0.55;
const MATURITY_RANGE = 0.6;
const MATURITY_DAYS = 1460;
const UNKNOWN_AGE_DAYS = 365;
/** Odds shrinkage priors: a cell toward its age band's rate, a band toward the global share. */
const ODDS_CELL_PRIOR = 10;
const ODDS_BAND_PRIOR = 20;
const ODDS_FLOOR = 0.05;
const ODDS_CAP = 0.95;

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 158;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  token_odds: number;
  model: {
    size_curve_value_usd: number;
    category_tilt: number;
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    /** How many protocols stand behind this row's odds cell (its category and age band). */
    odds_cell_total: number;
    /** The shrunk token rate of this row's age band, before the cell's own record is mixed in. */
    odds_band_rate: number;
  };
  farm_cost_usd: number;
  farm_days: number;
  farm_verdict: string;
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  token_odds: number;
  /** Protocols in this row's odds cell (category and age band), and the band's shrunk rate. */
  odds_cell_total: number;
  odds_band_rate: number;
  category_tilt: number;
  /** Traded peers standing behind this row's category tilt. */
  category_peers: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_cost_usd: number;
  farm_days: number;
  farm_verdict: string;
  farm_steps: string[];
  watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** How the 758 protocols were accounted for: every one lands in exactly one lane. */
export interface Ledger {
  total: number;
  ranked: number;
  watchlist_ranked: number;
  early_ranked: number;
  live_shown: number;
  live_rest: number;
  excluded_wrapped_staked_bridge: number;
  excluded_cex: number;
  excluded_versioned: number;
  excluded_below_floor_not_ranked: number;
}

/** Everything the dashboard needs: the board, the live set, the fitted model and the ledger. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FittedModel;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  ledger: Ledger;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Median of a non-empty array of numbers. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product of a token that already trades. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names a wrapped product may begin with. */
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol is a wrapped, staked or bridged product of a token that already trades. */
export function isWrappedProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return true;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return true;
  return false;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not a product of a traded token, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isWrappedProduct(p) && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** A deterministic 0/1 split of a slug, for the held-out test. */
function splitHalf(slug: string): 0 | 1 {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return (h % 2) as 0 | 1;
}

/** Age band for the odds model: under a year, 1-2 years, 2-4 years, over 4 years, unknown. */
function ageBand(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 365) return '<1y';
  if (age < 730) return '1-2y';
  if (age < 1460) return '2-4y';
  return '4y+';
}

/** Fit the size curve (OLS on log mcap vs log TVL) and the category tilts on a set of traded peers. */
function fitValueTerms(peers: SnapshotProtocol[]): {
  intercept: number;
  slope: number;
  globalMultiple: number;
  tilts: Record<string, number>;
  counts: Record<string, number>;
} {
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const n = peers.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const slope = sxx > 0 ? sxy / sxx : 1;
  const intercept = my - slope * mx;
  // Winsorize the ratios at the 90th percentile before any median: one tiny-TVL peer with
  // a 400x ratio must not set its whole category's multiple (a single-peer category would
  // otherwise inherit the outlier wholesale).
  const ratios = peers.map((p) => p.mcap_usd! / p.tvl_usd);
  const sorted = [...ratios].sort((a, b) => a - b);
  const cap = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))];
  const win = (r: number): number => Math.min(r, cap);
  const globalMultiple = median(ratios.map(win));
  const byCat = new Map<string, number[]>();
  for (const p of peers) {
    const c = p.category ?? 'Uncategorised';
    const arr = byCat.get(c) ?? [];
    arr.push(win(p.mcap_usd! / p.tvl_usd));
    byCat.set(c, arr);
  }
  const tilts: Record<string, number> = {};
  const counts: Record<string, number> = {};
  for (const [c, rs] of byCat) {
    const m = median(rs);
    // Shrink toward the global median with a prior weight of 5 protocols, and clamp the tilt
    // so no category's multiple can run more than 5x the global one.
    const tilt = ((rs.length * m + 5 * globalMultiple) / (rs.length + 5)) / globalMultiple;
    tilts[c] = Math.min(5, Math.max(0.2, tilt));
    counts[c] = rs.length;
  }
  return { intercept, slope, globalMultiple, tilts, counts };
}

/** The size-curve value for a TVL, from a fitted intercept and slope. */
function sizeCurveValue(tvl: number, intercept: number, slope: number): number {
  return Math.exp(intercept + slope * Math.log(tvl));
}

/** The fitted odds model: token counts by age band and by category x age-band cell. */
interface OddsFit {
  global: number;
  bands: Map<string, { with: number; total: number }>;
  byKey: Map<string, { with: number; total: number }>;
}

/** Fit the odds model: P(a protocol records a token), counted by age band and by category x age band. */
function fitOdds(protocols: SnapshotProtocol[], asOf: string): OddsFit {
  let withToken = 0;
  let counted = 0;
  const bands = new Map<string, { with: number; total: number }>();
  const byKey = new Map<string, { with: number; total: number }>();
  for (const p of protocols) {
    if (isWrappedProduct(p)) continue;
    counted += 1;
    const band = ageBand(ageDays(asOf, p.listed_at));
    const b = bands.get(band) ?? { with: 0, total: 0 };
    b.total += 1;
    const key = `${p.category ?? 'Uncategorised'}|${band}`;
    const cell = byKey.get(key) ?? { with: 0, total: 0 };
    cell.total += 1;
    if (!isPreToken(p)) {
      b.with += 1;
      cell.with += 1;
      withToken += 1;
    }
    bands.set(band, b);
    byKey.set(key, cell);
  }
  return { global: counted > 0 ? withToken / counted : 0, bands, byKey };
}

/** An age band's token rate, shrunk toward the global share with the band prior. */
function bandRate(odds: OddsFit, band: string): number {
  const b = odds.bands.get(band);
  return b === undefined ? odds.global : (b.with + ODDS_BAND_PRIOR * odds.global) / (b.total + ODDS_BAND_PRIOR);
}

/** The launch odds for one protocol, and the evidence behind them. The cell (the protocol's own
 * category and age band) is shrunk toward its age band's rate with the cell prior: a cell of
 * three protocols moves the band's rate a little, a cell of fifty moves it a lot. */
function tokenOddsDetail(p: SnapshotProtocol, asOf: string, odds: OddsFit): { odds: number; cellTotal: number; bandRate: number } {
  const band = ageBand(ageDays(asOf, p.listed_at));
  const base = bandRate(odds, band);
  const cell = odds.byKey.get(`${p.category ?? 'Uncategorised'}|${band}`);
  const raw = cell === undefined ? base : (cell.with + ODDS_CELL_PRIOR * base) / (cell.total + ODDS_CELL_PRIOR);
  return { odds: Math.min(ODDS_CAP, Math.max(ODDS_FLOOR, raw)), cellTotal: cell?.total ?? 0, bandRate: base };
}

/** The launch odds for one protocol under the fitted odds model. */
function tokenOdds(p: SnapshotProtocol, asOf: string, odds: OddsFit): number {
  return tokenOddsDetail(p, asOf, odds).odds;
}

/** A second deterministic 0/1 split of a slug, for the held-out suite's second split. */
function splitHalf2(slug: string): 0 | 1 {
  let h = 7;
  for (let i = 0; i < slug.length; i++) h = (h * 131 + slug.charCodeAt(i)) >>> 0;
  return (h % 2) as 0 | 1;
}

/** The fitted value of one protocol under a set of fitted terms: the board's full formula
 * (curve x tilt x growth x maturity) or, with `full` false, curve x tilt alone. */
function fittedWithTerms(p: SnapshotProtocol, snapshot: Snapshot, terms: ReturnType<typeof fitValueTerms>, full: boolean): number {
  const size = sizeCurveValue(p.tvl_usd, terms.intercept, terms.slope);
  const tilt = terms.tilts[p.category ?? 'Uncategorised'] ?? 1;
  if (!full) return size * tilt;
  const growthPct = Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, finite(p.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * GROWTH_WEIGHT;
  const age = ageDays(snapshot.as_of, p.listed_at) ?? UNKNOWN_AGE_DAYS;
  const maturityMult = MATURITY_FLOOR + (Math.min(Math.max(age, 0), MATURITY_DAYS) / MATURITY_DAYS) * MATURITY_RANGE;
  return size * tilt * growthMult * maturityMult;
}

/** Median absolute log10 error of a predictor over a set of traded peers. */
function medianErr(peers: SnapshotProtocol[], predict: (p: SnapshotProtocol) => number): number {
  if (peers.length === 0) return 0;
  return median(peers.map((p) => Math.abs(Math.log10(predict(p) / p.mcap_usd!))));
}

/** fitValueTerms with the category labels shuffled by a seeded shuffle: one placebo fit.
 * A single shuffle is a lottery ticket, so the suite medians several seeds (see fitModel). */
function placeboTerms(peers: SnapshotProtocol[], seed: number): ReturnType<typeof fitValueTerms> {
  let t = seed >>> 0;
  const rnd = (): number => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const cats = peers.map((p) => p.category);
  for (let i = cats.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cats[i], cats[j]] = [cats[j]!, cats[i]!];
  }
  return fitValueTerms(peers.map((p, i) => ({ ...p, category: cats[i] ?? null })));
}

/** Fit the whole model on the snapshot, and run the held-out suite on the traded peers. */
export function fitModel(snapshot: Snapshot): FittedModel {
  const peers = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const full = fitValueTerms(peers);
  const usable = (fit: SnapshotProtocol[]): SnapshotProtocol[] => (fit.length >= 10 ? fit : peers);

  // Primary split (the one radar-2 used): full fitted value, curve+tilt alone, flat baseline, placebo.
  const fitHalf = peers.filter((p) => splitHalf(p.slug) === 0);
  const testHalf = peers.filter((p) => splitHalf(p.slug) === 1);
  const fit = fitValueTerms(usable(fitHalf));
  const fittedMed = medianErr(testHalf, (p) => fittedWithTerms(p, snapshot, fit, true));
  const curveTiltMed = medianErr(testHalf, (p) => fittedWithTerms(p, snapshot, fit, false));
  const flatMed = medianErr(testHalf, (p) => 0.25 * p.tvl_usd);
  const placeboMed = median(
    [1, 2, 3, 4, 5, 6, 7].map((s) => medianErr(testHalf, (p) => fittedWithTerms(p, snapshot, placeboTerms(usable(fitHalf), s * 1000 + 42), true))),
  );

  // Second split, a different hash of the slug.
  const fit2 = fitValueTerms(usable(peers.filter((p) => splitHalf2(p.slug) === 0)));
  const test2 = peers.filter((p) => splitHalf2(p.slug) === 1);
  const split2Med = medianErr(test2, (p) => fittedWithTerms(p, snapshot, fit2, true));
  const split2Flat = medianErr(test2, (p) => 0.25 * p.tvl_usd);

  // Walk-forward: fit on the older half of the dated peers (plus the undated), score the newer half.
  const dated = peers
    .filter((p) => ageDays(snapshot.as_of, p.listed_at) !== null)
    .sort((x, y) => (ageDays(snapshot.as_of, y.listed_at) ?? 0) - (ageDays(snapshot.as_of, x.listed_at) ?? 0) || (x.slug < y.slug ? -1 : 1));
  const wfHalf = Math.floor(dated.length / 2);
  const wfTest = dated.slice(0, wfHalf);
  const wfFit = fitValueTerms(usable([...dated.slice(wfHalf), ...peers.filter((p) => ageDays(snapshot.as_of, p.listed_at) === null)]));
  const wfMed = medianErr(wfTest, (p) => fittedWithTerms(p, snapshot, wfFit, true));
  const wfFlat = medianErr(wfTest, (p) => 0.25 * p.tvl_usd);

  // Odds held-out: fit the odds on one hash half of the non-wrapped universe, log-loss on the other.
  const universe = snapshot.protocols.filter((p) => !isWrappedProduct(p));
  const oddsFitHalf = universe.filter((p) => splitHalf(p.slug) === 0);
  const oddsTestHalf = universe.filter((p) => splitHalf(p.slug) === 1);
  const oddsFit = fitOdds(oddsFitHalf, snapshot.as_of);
  const logLoss = (predict: (p: SnapshotProtocol) => number): number => {
    if (oddsTestHalf.length === 0) return 0;
    let s = 0;
    for (const p of oddsTestHalf) {
      const q = Math.min(0.999, Math.max(0.001, predict(p)));
      const y = isPreToken(p) ? 0 : 1;
      s += -(y * Math.log(q) + (1 - y) * Math.log(1 - q));
    }
    return s / oddsTestHalf.length;
  };
  const oddsModelLL = logLoss((p) => tokenOdds(p, snapshot.as_of, oddsFit));
  const oddsGlobalLL = logLoss(() => oddsFit.global);

  const odds = fitOdds(snapshot.protocols, snapshot.as_of);
  return {
    size_intercept: round4(full.intercept),
    size_slope: round4(full.slope),
    global_multiple: round4(full.globalMultiple),
    category_tilts: Object.fromEntries(Object.entries(full.tilts).map(([k, v]) => [k, round4(v)])),
    category_counts: full.counts,
    growth_weight: GROWTH_WEIGHT,
    growth_floor: GROWTH_FLOOR,
    growth_cap: GROWTH_CAP,
    maturity_floor: MATURITY_FLOOR,
    maturity_range: MATURITY_RANGE,
    maturity_days: MATURITY_DAYS,
    unknown_age_days: UNKNOWN_AGE_DAYS,
    odds_cell_prior: ODDS_CELL_PRIOR,
    odds_band_prior: ODDS_BAND_PRIOR,
    odds_floor: ODDS_FLOOR,
    odds_cap: ODDS_CAP,
    global_odds: round4(odds.global),
    heldout: {
      peers_fit: fitHalf.length,
      peers_test: testHalf.length,
      fitted_median_abs_log10_error: round4(fittedMed),
      curve_tilt_median_abs_log10_error: round4(curveTiltMed),
      flat_median_abs_log10_error: round4(flatMed),
      fitted_beats_flat: fittedMed < flatMed,
      beats_flat_all_splits: fittedMed < flatMed && split2Med < split2Flat && wfMed < wfFlat,
      split2_fitted_median_abs_log10_error: round4(split2Med),
      split2_flat_median_abs_log10_error: round4(split2Flat),
      walkforward_fitted_median_abs_log10_error: round4(wfMed),
      walkforward_flat_median_abs_log10_error: round4(wfFlat),
      walkforward_peers_test: wfTest.length,
      placebo_median_abs_log10_error: round4(placeboMed),
    },
    odds_heldout: {
      protocols_fit: oddsFitHalf.length,
      protocols_test: oddsTestHalf.length,
      model_log_loss: round4(oddsModelLL),
      global_log_loss: round4(oddsGlobalLL),
      model_beats_global: oddsModelLL < oddsGlobalLL,
    },
  };
}

/** The multipliers and values one protocol gets under the fitted model. */
export function scoreProtocol(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  model: FittedModel,
  odds: OddsFit,
): {
  fitted: number;
  expected: number;
  oddsValue: number;
  oddsCellTotal: number;
  oddsBandRate: number;
  sizeValue: number;
  tilt: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
} {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const rawGrowth = finite(p.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const sizeValue = sizeCurveValue(p.tvl_usd, model.size_intercept, model.size_slope);
  const tilt = model.category_tilts[p.category ?? 'Uncategorised'] ?? 1;
  const fitted = sizeValue * tilt * growthMult * maturityMult;
  const detail = tokenOddsDetail(p, snapshot.as_of, odds);
  const expected = fitted * detail.odds;
  return { fitted, expected, oddsValue: detail.odds, oddsCellTotal: detail.cellTotal, oddsBandRate: detail.bandRate, sizeValue, tilt, growthPct, growthMult, maturityMult, age };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** Gas for one action on the protocol's main chain, from the chain's own fee level. */
function gasFor(chain: string): number {
  const cheap = ['Base', 'Arbitrum', 'Optimism', 'Polygon', 'BSC', 'BNB Chain', 'Solana', 'Unichain', 'Sui', 'Aptos'];
  if (cheap.includes(chain)) return 2;
  if (chain === 'Ethereum') return 12;
  return 5;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('nft')) return `Buy or list one NFT through ${name} on ${chain} and keep the listing live.`;
  if (c.includes('gaming') || c.includes('betting')) return `Deposit $${capital} and play one round on ${name}.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The farm verdict: whether one farmer's plausible share of the airdrop covers the cost.
 * The airdrop pool is a stated 5% of the implied value, split among an estimated farmer count
 * of sqrt(TVL / $1,000) — farmer counts grow sublinearly with size, the way activity does.
 * Farm when the share clears the cost twenty times over, Thin when it clears it five times
 * over, Skip otherwise. The assumptions are stated on the dashboard, not hidden. */
export function farmVerdict(expected: number, cost: number, tvl: number): string {
  const farmers = Math.max(1, Math.sqrt(tvl / 1000));
  const share = (expected * 0.05) / farmers;
  if (share >= cost * 15) return 'Farm: one farmer\'s share clears the cost fifteen times over';
  if (share >= cost * 5) return 'Thin: one farmer\'s share clears the cost five times over';
  return 'Skip: one farmer\'s share does not clear five times the cost';
}

/** The weekly qualifying action, in the category's own terms: what a farmer repeats so the
 * activity keeps counting, not a generic "do something each week". */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount of USDC against the supply each week and repay it within the same week, so both sides of ${name}'s market count the wallet.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('liquidity')) return `Swap a small amount through ${name}'s main pool each week as well as holding the liquidity, so volume and the position both count.`;
  if (c.includes('bridge')) return `Bridge a small amount back in the opposite direction once a month, so both of ${name}'s routes count, and keep the weekly deposit on the main route.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards each week and restake them through ${name}, so the balance compounds and the activity stays current.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Roll the small hedge each week: close it and reopen it at the current price, keeping the margin in ${name} the whole time.`;
  if (c.includes('prediction')) return `Place one small position in a new market on ${name} each week instead of leaving the first position to expire untouched.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move a small part of the deposit between two of ${name}'s vaults each month, so more than one vault counts the wallet.`;
  return `Make one qualifying action each week in ${name}, such as a deposit, a borrow, a swap or a vote.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time; the board's top
 * rows (deep = true) get two further steps drawn from the protocol's own record — its second
 * chain, its seven-day TVL move, its youth — or, when none of those apply, a 30-day top-up.
 * Every step is derived from the record (category, chains, TVL, age, growth), never from a
 * hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, expected: number, deep = false): { steps: FarmStep[]; costUsd: number; days: number; verdict: string } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(chain);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  let costUsd = capital + gas * 6;
  const steps: FarmStep[] = [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyActionFor(p),
      cost: `about $${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
  ];
  if (deep) {
    const extras: FarmStep[] = [];
    if (p.chains.length >= 2) {
      const chain2 = p.chains[1]!;
      const gas2 = gasFor(chain2);
      extras.push({
        text: `Repeat the core action on ${chain2}: bridge about $${Math.round(capital / 2)} there and open the same position, so the wallet counts on ${chain2} as well as ${chain}.`,
        cost: `about $${gas2} of gas plus the bridge fee`,
        time: '20 minutes once',
      });
      costUsd += gas2 * 2;
    }
    const growth = p.change_7d;
    if (growth !== null && growth >= 20) {
      extras.push({
        text: `${p.name}'s TVL grew ${growth.toFixed(1)}% in the last seven days: points seasons and snapshots tend to be announced while growth is high, so keep the weekly actions unbroken while it lasts.`,
        cost: 'nothing extra',
        time: '2 minutes to check each week',
      });
    } else if (growth !== null && growth <= -20) {
      extras.push({
        text: `${p.name}'s TVL fell ${Math.abs(growth).toFixed(1)}% in the last seven days: keep the position at the planned size and add nothing until the weekly change turns back up.`,
        cost: 'nothing extra',
        time: '2 minutes to check each week',
      });
    }
    if (age !== null && age < 180) {
      extras.push({
        text: `${p.name} has been tracked for only ${age} days: early activity is the cheapest to keep and the likeliest to be counted, so do not let a week lapse.`,
        cost: 'nothing',
        time: '2 minutes',
      });
    }
    if (extras.length < 2) {
      extras.push({
        text: `After 30 days, compare ${p.name}'s TVL with the day you started: if it has grown, add the same $${capital} again so your share of the activity does not dilute.`,
        cost: `$${capital} more capital, only if TVL grew`,
        time: '10 minutes once',
      });
      costUsd += capital;
    }
    steps.push(...extras.slice(0, 2));
  }
  steps.push(
    {
      text: `Join the protocol's own community channel and watch for its points or rewards announcement.`,
      cost: 'nothing',
      time: '10 minutes a week',
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  );
  const verdict = farmVerdict(expected, costUsd, p.tvl_usd);
  return { steps, costUsd, days: hold, verdict };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && !isWrappedProduct(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; model: FittedModel; ledger: Ledger } {
  const model = fitModel(snapshot);
  const odds = fitOdds(snapshot.protocols, snapshot.as_of);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols the watchlist does not name, by TVL, capped — above
  // or below the floor alike. The watchlist is a floor, never a ceiling, and a pre-token
  // protocol above it that the house's rule left out is still a subject for the radar.
  // Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const s = scoreProtocol(p, snapshot, model, odds);
    return { p, ...s };
  });
  scored.sort((a, b) => b.expected - a.expected || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board: BoardRow[] = scored.map((s, i) => {
    const plan = farmSteps(s.p, s.age, s.expected, i < 10);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: Math.max(1, Math.round(s.expected)),
      fitted_value_usd: Math.max(1, Math.round(s.fitted)),
      token_odds: round4(s.oddsValue),
      model: {
        size_curve_value_usd: Math.max(1, Math.round(s.sizeValue)),
        category_tilt: round4(s.tilt),
        category_multiple: round4(model.global_multiple * s.tilt),
        growth_pct: round4(s.growthPct),
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
        odds_cell_total: s.oddsCellTotal,
        odds_band_rate: round4(s.oddsBandRate),
      },
      farm_cost_usd: plan.costUsd,
      farm_days: plan.days,
      farm_verdict: plan.verdict,
      farm_steps: plan.steps.map(stepText),
    };
  });

  // The ledger: every one of the 758 protocols lands in exactly one lane.
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const live = liveRows(snapshot);
  const liveSlugs = new Set(live.map((r) => r.slug));
  let wrapped = 0;
  let cex = 0;
  let versioned = 0;
  let belowFloor = 0;
  let liveRest = 0;
  for (const p of snapshot.protocols) {
    if (rankedSlugs.has(p.slug)) continue;
    if (liveSlugs.has(p.slug)) continue;
    if (p.category === 'CEX') { cex++; continue; }
    if (isWrappedProduct(p)) { wrapped++; continue; }
    if (VERSIONED.test(p.name)) { versioned++; continue; }
    if (!isPreToken(p)) { liveRest++; continue; }
    belowFloor++;
  }
  const ledger: Ledger = {
    total: snapshot.protocols.length,
    ranked: board.length,
    watchlist_ranked: snapshot.watchlist.filter((s) => rankedSlugs.has(s)).length,
    early_ranked: board.length - snapshot.watchlist.filter((s) => rankedSlugs.has(s)).length,
    live_shown: live.length,
    live_rest: liveRest,
    excluded_wrapped_staked_bridge: wrapped,
    excluded_cex: cex,
    excluded_versioned: versioned,
    excluded_below_floor_not_ranked: belowFloor,
  };
  return { board, model, ledger };
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow, watchlist: string[], categoryCounts: Record<string, number>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    fitted_value_usd: row.fitted_value_usd,
    token_odds: row.token_odds,
    odds_cell_total: row.model.odds_cell_total,
    odds_band_rate: row.model.odds_band_rate,
    category_peers: categoryCounts[row.category ?? 'Uncategorised'] ?? 0,
    category_tilt: row.model.category_tilt,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_cost_usd: row.farm_cost_usd,
    farm_days: row.farm_days,
    farm_verdict: row.farm_verdict,
    farm_steps: row.farm_steps,
    watchlist: watchlist.includes(row.slug),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, model, ledger } = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, snapshot.watchlist, model.category_counts)),
    live,
    ledger,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
