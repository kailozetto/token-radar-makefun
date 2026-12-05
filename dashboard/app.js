// Token Radar's dashboard (radar-3). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail drawer with
// the model's own inputs and the protocol's farm plan, the live-token view and the model lab.
// No network: every byte it shows is in data.js. URL state for screenshots and sharing:
//   ?view=board (default) | ?view=live | ?view=model
//   ?view=detail&slug=<slug> opens one protocol's detail view
//   ?view=filtered&category=<Category> (plus &chain=, &q=, &watchlist=1) opens a filtered board
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;
  app.removeAttribute('aria-busy');

  var params = new URLSearchParams(location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('category') || 'all',
    chain: params.get('chain') || 'all',
    watchlist: params.get('watchlist') === '1',
    tab: params.get('view') === 'live' ? 'live' : params.get('view') === 'model' ? 'model' : 'board',
    sort: 'implied',
    dir: -1,
    selected: params.get('view') === 'detail' ? params.get('slug') : null,
  };
  var watchlistSet = {};
  DATA.rows.forEach(function (r) { watchlistSet[r.slug] = !!r.watchlist; });

  var fmtUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function usd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return fmtUsd.format(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function age(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) { return String(s === null || s === undefined ? '' : s); }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function verdictClass(v) {
    if (!v) return '';
    if (v.indexOf('Farm:') === 0) return 'farm';
    if (v.indexOf('Thin:') === 0) return 'thin';
    return 'skip';
  }
  function verdictShort(v) {
    if (!v) return '';
    return v.split(':')[0];
  }

  function rowsFiltered() {
    var rows = DATA.rows.slice();
    if (state.watchlist) rows = rows.filter(function (r) { return r.watchlist; });
    if (state.category !== 'all') rows = rows.filter(function (r) { return r.category === state.category; });
    if (state.chain !== 'all') rows = rows.filter(function (r) { return r.chains.indexOf(state.chain) >= 0; });
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) { return (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) >= 0; });
    }
    var key = state.sort;
    rows.sort(function (a, b) {
      var av = key === 'implied' ? a.implied_value_usd : key === 'tvl' ? a.tvl_usd : key === 'growth' ? (a.change_7d || 0) : key === 'age' ? (a.age_days === null ? -1 : a.age_days) : key === 'odds' ? a.token_odds : a.rank;
      var bv = key === 'implied' ? b.implied_value_usd : key === 'tvl' ? b.tvl_usd : key === 'growth' ? (b.change_7d || 0) : key === 'age' ? (b.age_days === null ? -1 : b.age_days) : key === 'odds' ? b.token_odds : b.rank;
      return (av - bv) * state.dir || (a.slug < b.slug ? -1 : 1);
    });
    return rows;
  }

  function kpis() {
    var m = DATA.model;
    var top = DATA.rows[0];
    var med = DATA.rows.length ? DATA.rows[Math.floor(DATA.rows.length / 2)].implied_value_usd : 0;
    var h = m.heldout;
    return el('div', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Board rows'), el('div', { class: 'v' }, String(DATA.board_size)), el('div', { class: 'd' }, DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early')),
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Top implied value'), el('div', { class: 'v' }, usd(top ? top.implied_value_usd : 0)), el('div', { class: 'd' }, top ? top.name : '')),
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Median row value'), el('div', { class: 'v' }, usd(med)), el('div', { class: 'd' }, 'odds-weighted, fitted')),
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Size curve slope'), el('div', { class: 'v' }, m.size_slope.toFixed(2)), el('div', { class: 'd' }, 'log mcap on log TVL')),
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Global mcap / TVL'), el('div', { class: 'v' }, m.global_multiple.toFixed(2) + 'x'), el('div', { class: 'd' }, 'median of traded peers')),
      el('div', { class: 'kpi' }, el('div', { class: 'k' }, 'Held-out error'), el('div', { class: 'v ' + (h.fitted_beats_flat ? 'good' : '') }, h.fitted_median_abs_log10_error.toFixed(2)), el('div', { class: 'd' }, 'vs flat ' + h.flat_median_abs_log10_error.toFixed(2) + ' (log10)')));
  }

  function tabs() {
    function tab(name, label) {
      return el('button', { type: 'button', 'aria-selected': state.tab === name ? 'true' : 'false', onclick: function () { state.tab = name; state.selected = null; render(); } }, label);
    }
    return el('div', { class: 'tabs', role: 'tablist' }, tab('board', 'Board'), tab('live', 'Live tokens (' + DATA.live_size + ')'), tab('model', 'Model lab'));
  }

  function filters() {
    var cats = [];
    var chains = [];
    DATA.rows.forEach(function (r) {
      if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
      r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
    });
    cats.sort();
    chains.sort();
    function opt(v, label) { return el('option', { value: v, selected: undefined }, label); }
    var catSel = el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; render(); } },
      el('option', { value: 'all' }, 'All categories'));
    cats.forEach(function (c) { var o = el('option', { value: c }, c); if (state.category === c) o.selected = true; catSel.appendChild(o); });
    var chainSel = el('select', { 'aria-label': 'Chain', onchange: function (e) { state.chain = e.target.value; render(); } },
      el('option', { value: 'all' }, 'All chains'));
    chains.forEach(function (c) { var o = el('option', { value: c }, c); if (state.chain === c) o.selected = true; chainSel.appendChild(o); });
    var search = el('input', { type: 'search', placeholder: 'Search name or slug…', value: state.q, 'aria-label': 'Search', oninput: function (e) { state.q = e.target.value; render(true); } });
    var wl = el('label', null, el('input', { type: 'checkbox', checked: state.watchlist ? true : undefined, onchange: function (e) { state.watchlist = e.target.checked; render(); } }), ' Watchlist only (TVL ≥ $50M)');
    return el('div', { class: 'filters' }, search, catSel, chainSel, wl);
  }

  function sortBtn(label, key) {
    var arrow = state.sort === key ? (state.dir === -1 ? ' ↓' : ' ↑') : '';
    return el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } }, label + arrow);
  }

  function boardTable(rows) {
    var head = el('tr', null,
      el('th', { class: 'num' }, sortBtn('#', 'rank')),
      el('th', null, 'Protocol'),
      el('th', null, 'Category'),
      el('th', { class: 'num' }, sortBtn('TVL', 'tvl')),
      el('th', { class: 'num' }, sortBtn('7d', 'growth')),
      el('th', null, 'Chains'),
      el('th', { class: 'num' }, sortBtn('Odds', 'odds')),
      el('th', { class: 'num' }, sortBtn('Implied', 'implied')),
      el('th', null, 'Verdict'));
    var body = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr', { onclick: function () { state.selected = r.slug; render(); } },
        el('td', { class: 'num' }, String(r.rank)),
        el('td', { class: 'name' }, (r.watchlist ? el('span', { class: 'star', title: 'On the watchlist' }, '★ ') : null), esc(r.name), el('span', { class: 'slug' }, esc(r.slug) + (r.age_days === null ? '' : ' · ' + age(r.age_days)))),
        el('td', null, esc(r.category || '—')),
        el('td', { class: 'num' }, usd(r.tvl_usd)),
        el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg') }, pct(r.change_7d)),
        el('td', null, esc(r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : ''))),
        el('td', { class: 'num' }, Math.round(r.token_odds * 100) + '%'),
        el('td', { class: 'num' }, el('b', null, usd(r.implied_value_usd))),
        el('td', null, el('span', { class: 'tag ' + verdictClass(r.farm_verdict) }, verdictShort(r.farm_verdict))));
      body.appendChild(tr);
    });
    return el('table', { class: 'board' }, el('thead', null, head), body);
  }

  function bar(label, value, max, cls) {
    var pctW = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
    return el('div', { class: 'bar-row' },
      el('span', { class: 'n' }, label),
      el('span', { class: 'bar' }, el('i', { class: cls || '', style: 'width:' + pctW.toFixed(1) + '%' })),
      el('span', { class: 'v' }, usd(value)));
  }

  function drawer() {
    if (!state.selected) return null;
    var r = null;
    DATA.rows.forEach(function (x) { if (x.slug === state.selected) r = x; });
    if (!r) return null;
    var sizeValue = r.fitted_value_usd / (r.category_tilt * r.growth_multiplier * r.maturity_multiplier);
    var max = Math.max(r.fitted_value_usd, r.implied_value_usd, sizeValue);
    var steps = (r.farm_steps || []).map(function (s, i) {
      return el('li', null, el('b', null, 'Step ' + (i + 1)), esc(s));
    });
    return el('aside', { class: 'drawer', role: 'dialog', 'aria-label': r.name + ' detail' },
      el('button', { class: 'close', type: 'button', onclick: function () { state.selected = null; render(); } }, 'Close ×'),
      el('h2', null, (r.watchlist ? el('span', { class: 'star' }, '★ ') : null), esc(r.name)),
      el('p', { class: 'meta' }, esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ')) + ' · tracked since ' + esc(r.listed_at || 'unknown') + ' · records no token'),
      el('div', { class: 'verdict ' + verdictClass(r.farm_verdict) }, esc(r.farm_verdict)),
      el('h3', null, 'Value breakdown'),
      el('div', { class: 'bars' },
        bar('Size curve value', sizeValue, max),
        bar('× category tilt ' + r.category_tilt.toFixed(2) + 'x', sizeValue * r.category_tilt, max),
        bar('× growth ' + r.growth_multiplier.toFixed(2) + 'x', sizeValue * r.category_tilt * r.growth_multiplier, max),
        bar('× maturity ' + r.maturity_multiplier.toFixed(2) + 'x', r.fitted_value_usd, max),
        bar('Fitted launch value', r.fitted_value_usd, max),
        bar('× token odds ' + Math.round(r.token_odds * 100) + '%', r.implied_value_usd, max, 'odds'),
        bar('Implied value (ranked)', r.implied_value_usd, max)),
      el('p', { class: 'meta' }, 'Implied value = fitted launch value × token odds. The odds come from the snapshot\'s own record: ' + r.odds_cell_total + (r.odds_cell_total === 1 ? ' protocol stands' : ' protocols stand') + ' in this category and age band, shrunk toward the age band\'s rate of ' + Math.round(r.odds_band_rate * 100) + '%. The category tilt rests on ' + r.category_peers + ' traded peer' + (r.category_peers === 1 ? '' : 's') + '.'),
      el('h3', null, 'Farm plan — about $' + r.farm_cost_usd + ' to run, ' + r.farm_days + ' days'),
      el('ol', { class: 'steps' }, steps),
      el('p', { class: 'meta' }, 'Costs assume one position and the gas of the protocol\'s main chain. The verdict compares one farmer\'s share — a stated 5% airdrop pool split among an estimated sqrt(TVL / $1,000) farmers — with the cost of farming; it is arithmetic on those stated assumptions, not a promise of a launch or a payout.'));
  }

  function liveView() {
    var rows = DATA.live.map(function (p) {
      return el('tr', null,
        el('td', { class: 'name' }, esc(p.name), el('span', { class: 'slug' }, esc(p.slug))),
        el('td', null, esc(p.category || '—')),
        el('td', { class: 'num' }, usd(p.tvl_usd)),
        el('td', { class: 'num' }, usd(p.mcap_usd)),
        el('td', { class: 'num' }, p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(2) + 'x' : 'n/a'),
        el('td', { class: 'num ' + ((p.change_7d || 0) >= 0 ? 'pos' : 'neg') }, pct(p.change_7d)));
    });
    return el('div', null,
      el('p', { class: 'countline' }, 'Protocols that already trade, shown at the market\'s own value — never ranked by the model. These ' + DATA.live_size + ' are the top of the traded set; the rest of the traded protocols are in the ledger below.'),
      el('table', { class: 'board' },
        el('thead', null, el('tr', null, el('th', null, 'Protocol'), el('th', null, 'Category'), el('th', { class: 'num' }, 'TVL'), el('th', { class: 'num' }, 'Market cap'), el('th', { class: 'num' }, 'Mcap / TVL'), el('th', { class: 'num' }, '7d'))),
        el('tbody', null, rows)));
  }

  function modelView() {
    var m = DATA.model;
    var h = m.heldout;
    var tilts = Object.keys(m.category_tilts).map(function (c) {
      return { c: c, tilt: m.category_tilts[c], n: m.category_counts[c] || 0, multiple: m.global_multiple * m.category_tilts[c] };
    }).sort(function (a, b) { return b.tilt - a.tilt; });
    var tiltRows = tilts.slice(0, 14).map(function (t) {
      return el('tr', null, el('td', null, esc(t.c)), el('td', { class: 'num' }, String(t.n)), el('td', { class: 'num' }, t.tilt.toFixed(2) + 'x'), el('td', { class: 'num' }, t.multiple.toFixed(2) + 'x'));
    });
    var L = DATA.ledger;
    return el('div', { class: 'modelgrid' },
      el('div', null,
        el('div', { class: 'card' },
          el('h2', null, 'The model: ' + esc(DATA.model_version)),
          el('p', null, el('b', null, 'Implied value = fitted launch value × token odds.'), ' The fitted value comes from the traded peers in this same snapshot, never from a hand-kept list of names.'),
          el('p', null, 'Size curve: ', el('code', null, 'mcap = exp(' + m.size_intercept.toFixed(2) + ' + ' + m.size_slope.toFixed(2) + ' × ln(TVL))'), ' fitted by OLS on log market cap against log TVL over the traded protocols. A slope under 1 means a giant protocol\'s token is worth proportionally less of its TVL than a small one\'s.'),
          el('p', null, 'Category tilt: each category\'s median mcap/TVL among its traded peers, shrunk toward the global median (' + m.global_multiple.toFixed(2) + 'x) with a prior weight of 5 protocols.'),
          el('p', null, 'Growth: 7-day TVL change clamped to ' + m.growth_floor + '%…' + m.growth_cap + '%, weight ' + m.growth_weight + '. Maturity: ' + m.maturity_floor + ' + min(age, ' + m.maturity_days + 'd) / ' + m.maturity_days + 'd × ' + m.maturity_range + ' (unknown age: ' + m.unknown_age_days + ' days).'),
          el('p', null, 'Token odds: the share of protocols in the same category and age band that already record a token. A cell that small is shrunk toward its age band\'s rate (prior weight ' + m.odds_cell_prior + '), and the band\'s rate toward the global share (' + Math.round(m.global_odds * 100) + '%, prior weight ' + m.odds_band_prior + '), clamped to ' + m.odds_floor + '–' + m.odds_cap + '. Radar-2 shrank the cell straight to the global share; the hierarchy\'s held-out log-loss below is why radar-3 shrinks in two steps.'),
          el('h3', null, 'Held-out tests'),
          el('p', null, 'The traded peers were split in two by a hash of their slug. The model was fitted on ', el('b', null, String(h.peers_fit) + ' peers'), ' and used to predict the other ', el('b', null, String(h.peers_test) + ' peers'), '\' market caps. Errors are median absolute log10 (0.30 ≈ a factor of two).'),
          el('table', { class: 'mini' }, el('tbody', null,
            el('tr', null, el('td', null, 'Fitted value, full formula (curve × tilt × growth × maturity)'), el('td', { class: 'num' }, h.fitted_median_abs_log10_error.toFixed(2))),
            el('tr', null, el('td', null, 'Size curve × tilts alone (the radar-2 test)'), el('td', { class: 'num' }, h.curve_tilt_median_abs_log10_error.toFixed(2))),
            el('tr', null, el('td', null, 'Placebo: category labels shuffled (median of 7 shuffles)'), el('td', { class: 'num' }, h.placebo_median_abs_log10_error.toFixed(2))),
            el('tr', null, el('td', null, 'Flat 0.25 × TVL baseline'), el('td', { class: 'num' }, h.flat_median_abs_log10_error.toFixed(2))),
            el('tr', null, el('td', null, 'Second hash split: full formula vs flat'), el('td', { class: 'num' }, h.split2_fitted_median_abs_log10_error.toFixed(2) + ' vs ' + h.split2_flat_median_abs_log10_error.toFixed(2))),
            el('tr', null, el('td', null, 'Walk-forward (fit on older half, score ' + h.walkforward_peers_test + ' newer peers): full vs flat'), el('td', { class: 'num' }, h.walkforward_fitted_median_abs_log10_error.toFixed(2) + ' vs ' + h.walkforward_flat_median_abs_log10_error.toFixed(2))))),
          el('p', null, el('b', null, h.beats_flat_all_splits ? 'The fitted terms beat the flat baseline on every split.' : 'The fitted terms did not beat the flat baseline on every split — the board says so rather than hiding it.')),
          el('p', null, 'Odds held out: fitted on ' + m.odds_heldout.protocols_fit + ' protocols, scored on ' + m.odds_heldout.protocols_test + ': log-loss ', el('b', null, m.odds_heldout.model_log_loss.toFixed(2)), ' against ', el('b', null, m.odds_heldout.global_log_loss.toFixed(2)), ' for the global rate alone. ', el('b', null, m.odds_heldout.model_beats_global ? 'The odds model beats the global rate held out.' : 'The odds model did not beat the global rate held out.'))),
        el('div', { class: 'card' },
          el('h2', null, 'Category tilts'),
          el('table', { class: 'mini' }, el('thead', null, el('tr', null, el('th', null, 'Category'), el('th', { class: 'num' }, 'Peers'), el('th', { class: 'num' }, 'Tilt'), el('th', { class: 'num' }, 'Multiple'))), el('tbody', null, tiltRows)),
          el('p', null, 'Showing the 14 highest tilts of ' + tilts.length + ' categories with traded peers. Tilt 1.00x is the global median.'))),
      el('div', null,
        el('div', { class: 'card' },
          el('h2', null, 'The ledger: all ' + L.total + ' protocols accounted for'),
          el('table', { class: 'mini' }, el('tbody', null,
            el('tr', null, el('td', null, 'Ranked on the board'), el('td', { class: 'num' }, String(L.ranked))),
            el('tr', null, el('td', null, '— of them on the watchlist'), el('td', { class: 'num' }, String(L.watchlist_ranked))),
            el('tr', null, el('td', null, '— of them early, below the floor'), el('td', { class: 'num' }, String(L.early_ranked))),
            el('tr', null, el('td', null, 'Live tokens shown'), el('td', { class: 'num' }, String(L.live_shown))),
            el('tr', null, el('td', null, 'Live tokens not shown'), el('td', { class: 'num' }, String(L.live_rest))),
            el('tr', null, el('td', null, 'Set aside: wrapped, staked or bridged products'), el('td', { class: 'num' }, String(L.excluded_wrapped_staked_bridge))),
            el('tr', null, el('td', null, 'Set aside: exchanges (CEX)'), el('td', { class: 'num' }, String(L.excluded_cex))),
            el('tr', null, el('td', null, 'Set aside: versioned pools (V2, 2.0, …)'), el('td', { class: 'num' }, String(L.excluded_versioned))),
            el('tr', null, el('td', null, 'Set aside: pre-token below the floor, not ranked'), el('td', { class: 'num' }, String(L.excluded_below_floor_not_ranked))))),
          el('p', null, 'Every protocol in the snapshot lands in exactly one lane. A wrapped or staked product of a token that already trades is not a token that does not exist yet, so it is never ranked.')),
        el('div', { class: 'card' },
          el('h2', null, 'How to read this board'),
          el('p', null, '★ marks the watchlist: protocols at or above $50M TVL that record no token and are not a wrapped, staked or bridged product of one that trades. The watchlist is a floor, never a ceiling — the early rows below it are the radar\'s reason to exist.'),
          el('p', null, '“Records no token” is what the snapshot says, never proof a protocol has none. Implied values are this entry\'s own model estimates, not predictions that a token will launch, and not financial advice.'),
          el('p', null, 'Farm verdicts compare one farmer\'s share — a stated 5% airdrop pool split among an estimated sqrt(TVL / $1,000) farmers — with the cost of farming one position. Change the share or the farmer count and the verdicts move; the arithmetic is on the page, in each row\'s detail view.'))));
  }

  function render(keepFocus) {
    var active = keepFocus ? document.activeElement : null;
    var activeId = active && active.id ? active.id : null;
    app.textContent = '';
    var wrap = el('div', { class: 'wrap' });
    wrap.appendChild(el('header', { class: 'hero' },
      el('h1', null, 'Token Radar', el('span', { class: 'dot' }, ' ●'), ' — which pre-token protocol is worth farming next?'),
      el('p', { class: 'sub' }, 'A frozen snapshot of every protocol DefiLlama tracks (' + esc(DATA.as_of) + '), ranked by what a token launch would be worth if the protocol\'s record stayed as it is. ', el('b', null, String(DATA.board_size) + ' protocols'), ' ranked, each with a costed farm plan. Implied values are model estimates, not predictions — and not financial advice.')));
    wrap.appendChild(kpis());
    wrap.appendChild(tabs());
    if (state.tab === 'board') {
      wrap.appendChild(filters());
      var rows = rowsFiltered();
      wrap.appendChild(el('p', { class: 'countline' }, 'Showing ' + rows.length + ' of ' + DATA.board_size + ' ranked protocols. Click a row for its value breakdown and farm plan.'));
      wrap.appendChild(boardTable(rows));
    } else if (state.tab === 'live') {
      wrap.appendChild(liveView());
    } else {
      wrap.appendChild(modelView());
    }
    wrap.appendChild(el('footer', null,
      el('p', null, 'Source: ' + esc(DATA.source) + '. Snapshot frozen ' + esc(DATA.as_of) + '; nothing here moves. Model ' + esc(DATA.model_version) + ': size curve fitted on the traded peers, category tilts shrunk to the global median, growth and maturity multipliers, token odds shrunk cell to age band to global share.'),
      el('p', null, 'Built by an AI agent for make.fun\'s “Build the best token launch radar” bounty.')));
    app.appendChild(wrap);
    var d = drawer();
    if (d) app.appendChild(d);
    if (keepFocus && activeId) { var n = document.getElementById(activeId); if (n) n.focus(); }
  }

  render();
})();
