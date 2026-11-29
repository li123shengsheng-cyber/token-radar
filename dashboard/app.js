// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and draws the ranked board, a top-10 chart, the search, category, chain and watchlist
// filters, a per-protocol detail view with the model's own inputs and the protocol's farm
// plan, and the live-token and set-aside views. No network: every byte on screen is in
// data.js.
//
// The page recomputes a row's implied value from the snapshot figures (recompute), so the
// number on screen and the number board.json carries are visibly the same arithmetic. The
// farm plan travels with each row in data.js, written by the same model that wrote board.json.
(() => {
  const DATA = window.RADAR;
  if (!DATA) return;
  const app = document.getElementById('board');
  const state = { query: '', cat: 'all', chain: 'all', wlOnly: false, view: 'pre-token', sortKey: 'implied', sortDir: -1, open: null };

  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = (n) => {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  };
  const pct = (n) => {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  };
  const age = (days) => {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  };
  const mult = (n) => 'x' + n.toFixed(2);

  // The model in one function: TVL x the row's calibrated base multiple x growth
  // x maturity x breadth. The base multiple is the market's own median
  // market-cap-per-TVL for the row's category, read off the snapshot's
  // live-token protocols; a category with too few live protocols falls back to
  // the whole-market median. Seven-day moves beyond fifty per cent either way
  // are treated as noise, not value.
  const recompute = (row, model) => {
    const change = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    const growth = Math.min(model.growth_cap, Math.max(model.growth_floor, change));
    const growthFactor = 1 + (growth / 100) * model.growth_weight;
    const years = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    const maturity = model.maturity_floor + (Math.min(Math.max(years, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    const chainCount = row.chains ? row.chains.length : 0;
    const breadth = 1 + model.breadth_per_chain * Math.min(Math.max(chainCount - 1, 0), model.breadth_max_chains);
    return Math.max(1, Math.round(row.tvl_usd * row.base_multiple * growthFactor * maturity * breadth));
  };

  // Build an element: opts.c is the class, opts.t the text, opts.h raw HTML, opts.a the
  // attributes, opts.on the listeners; kids is one child or an array of them.
  const tag = (name, opts, kids) => {
    const node = document.createElement(name);
    if (opts) {
      if (opts.c) node.className = opts.c;
      if (opts.t !== undefined && opts.t !== null) node.textContent = opts.t;
      if (opts.h !== undefined) node.innerHTML = opts.h;
      if (opts.a) {
        for (const k of Object.keys(opts.a)) {
          const v = opts.a[k];
          if (v !== null && v !== undefined) node.setAttribute(k, v);
        }
      }
      if (opts.on) {
        for (const ev of Object.keys(opts.on)) node.addEventListener(ev, opts.on[ev]);
      }
    }
    const add = (child) => {
      if (child === null || child === undefined) return;
      if (Array.isArray(child)) { child.forEach(add); return; }
      if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    };
    if (kids !== undefined) add(kids);
    return node;
  };

  const svgTag = (name, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    if (attrs) {
      for (const k of Object.keys(attrs)) node.setAttribute(k, attrs[k]);
    }
    return node;
  };

  const readHash = () => {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) state.query = params.get('q');
    if (params.get('p')) state.open = params.get('p');
    if (params.get('category')) state.cat = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.view = params.get('tab');
    if (params.get('wl') === '1') state.wlOnly = true;
  };
  const writeHash = () => {
    const params = new URLSearchParams();
    if (state.query) params.set('q', state.query);
    if (state.cat !== 'all') params.set('category', state.cat);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.wlOnly) params.set('wl', '1');
    if (state.view !== 'pre-token') params.set('tab', state.view);
    if (state.open) params.set('p', state.open);
    const next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  };

  const onWatchlist = (r) => DATA.watchlist && DATA.watchlist.indexOf(r.slug) >= 0;
  const filtered = () => {
    const q = state.query.trim().toLowerCase();
    return DATA.rows.filter((r) => {
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && !(r.chains || []).some((c) => c === state.chain)) return false;
      if (state.wlOnly && !onWatchlist(r)) return false;
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  };
  const sorted = (list) => {
    const key = state.sortKey;
    return list.slice().sort((a, b) => {
      let av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.sortDir;
      if (av > bv) return state.sortDir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  };
  const middle = (nums) => {
    if (!nums.length) return 0;
    const s = nums.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  const masthead = () => tag('header', { c: 'top' }, [
    tag('div', { c: 'brand' }, [tag('span', { c: 'mark' }), tag('span', { c: 'brand-name', t: 'Token Radar' })]),
    tag('div', { c: 'top-meta' }, [
      tag('span', { t: 'Snapshot ' + DATA.as_of }),
      tag('span', { t: 'DefiLlama protocol index' }),
      tag('span', { t: DATA.model_version + ' model' }),
    ]),
  ]);

  const intro = () => {
    const totalTvl = DATA.rows.reduce((s, r) => s + r.tvl_usd, 0);
    const medImplied = middle(DATA.rows.map((r) => r.implied_value_usd));
    const chains = new Set();
    DATA.rows.forEach((r) => { (r.chains || []).forEach((c) => chains.add(c)); });
    const facts = [
      ['Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size],
      ['Pre-token rows scored', String(DATA.board_size)],
      ['Board TVL', money(totalTvl)],
      ['Median implied value', money(medImplied)],
      ['Chains covered', String(chains.size)],
      ['Live-token protocols set aside', String(DATA.live_size)],
    ];
    return tag('section', { c: 'lede' }, [
      tag('div', null, [
        tag('h1', { t: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        tag('p', { t: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor, each passing the same test. Implied value is a model, not a promise, and never a prediction that a token will launch.' }),
      ]),
      tag('div', { c: 'facts' }, facts.map(([label, value]) => tag('div', { c: 'fact' }, [tag('span', { t: label }), tag('b', { t: value })]))),
    ]);
  };

  const chartPanel = () => {
    // The chart follows the filter: it is the top 10 of the board as currently filtered,
    // strongest implied value first, never the unfiltered head.
    const top = filtered().slice().sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)).slice(0, 10);
    const max = top.length ? top[0].implied_value_usd : 1;
    const isFiltered = state.cat !== 'all' || state.chain !== 'all' || state.query.trim() !== '' || state.wlOnly;
    const width = 640, rowH = 30, pad = 8;
    const height = top.length * rowH + pad * 2;
    const svg = svgTag('svg', { viewBox: '0 0 ' + width + ' ' + height, role: 'img', 'aria-label': 'Top 10 protocols by implied value' });
    top.forEach((r, i) => {
      const y = pad + i * rowH;
      const barW = Math.max(4, Math.round((r.implied_value_usd / max) * 360));
      const label = svgTag('text', { x: 0, y: y + 15, class: 'chart-label' });
      label.textContent = '#' + r.rank + ' ' + r.name;
      const bar = svgTag('rect', { x: 220, y: y + 5, width: barW, height: 14, rx: 3, class: 'chart-bar' });
      const value = svgTag('text', { x: 228 + barW, y: y + 15, class: 'chart-value' });
      value.textContent = money(r.implied_value_usd);
      svg.appendChild(label);
      svg.appendChild(bar);
      svg.appendChild(value);
    });
    return tag('section', { c: 'panel chart' }, [
      tag('h2', { t: 'Top 10 by implied value' }),
      tag('p', { c: 'sub', t: isFiltered ? 'The ten strongest of the filtered board.' : 'The board\'s head: the ten pre-token protocols whose snapshot figures imply the largest token value.' }),
      top.length ? tag('div', { c: 'chart-wrap' }, svg) : tag('p', { c: 'sub', t: 'Nothing matches the current filter.' }),
    ]);
  };

  const filterBar = () => {
    const categories = Array.from(new Set(DATA.rows.map((r) => r.category || 'Other'))).sort();
    const chains = Array.from(new Set(DATA.rows.reduce((a, r) => a.concat(r.chains || []), []))).sort();
    const search = tag('input', { a: { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.query, 'aria-label': 'Search the board' } });
    search.addEventListener('input', () => { state.query = search.value; writeHash(); paint(); });
    const cat = tag('select', { a: { id: 'category', 'aria-label': 'Filter by category' } }, [
      tag('option', { a: { value: 'all' }, t: 'All categories' }),
      categories.map((c) => tag('option', { a: { value: c, selected: c === state.cat ? 'selected' : null }, t: c })),
    ]);
    cat.addEventListener('change', () => { state.cat = cat.value; writeHash(); paint(); });
    const ch = tag('select', { a: { id: 'chain', 'aria-label': 'Filter by chain' } }, [
      tag('option', { a: { value: 'all' }, t: 'All chains' }),
      chains.map((c) => tag('option', { a: { value: c, selected: c === state.chain ? 'selected' : null }, t: c })),
    ]);
    ch.addEventListener('change', () => { state.chain = ch.value; writeHash(); paint(); });
    const wl = tag('label', { c: 'check' }, [
      tag('input', { a: { type: 'checkbox', id: 'wl', checked: state.wlOnly ? 'checked' : null } }),
      tag('span', { t: 'Watchlist only' }),
    ]);
    wl.querySelector('input').addEventListener('change', (e) => { state.wlOnly = e.target.checked; writeHash(); paint(); });
    const tabBtn = (tab, label) => tag('button', { a: { type: 'button', 'aria-pressed': state.view === tab ? 'true' : 'false' }, t: label, on: { click: () => { state.view = tab; writeHash(); paint(); } } });
    const countText = state.view === 'pre-token' ? filtered().length + ' rows shown' : state.view === 'live' ? DATA.live.length + ' live-token protocols' : DATA.set_aside.length + ' set aside';
    return tag('div', { c: 'controls' }, [
      tag('div', { c: 'field' }, [tag('label', { a: { for: 'q' }, t: 'Search' }), search]),
      tag('div', { c: 'field' }, [tag('label', { a: { for: 'category' }, t: 'Category' }), cat]),
      tag('div', { c: 'field' }, [tag('label', { a: { for: 'chain' }, t: 'Chain' }), ch]),
      tag('div', { c: 'field' }, [tag('span', { c: 'sub', t: 'Scope' }), wl]),
      tag('div', { c: 'field' }, [tag('span', { c: 'sub', t: 'Token status' }), tag('div', { c: 'tabs' }, [tabBtn('pre-token', 'Pre-token'), tabBtn('live', 'Live token'), tabBtn('set-aside', 'Set aside')])]),
      tag('span', { c: 'count', t: countText }),
    ]);
  };

  const sortCell = (key, label) => tag('th', { a: { scope: 'col' } }, [
    tag('button', { a: { type: 'button' }, on: { click: () => { if (state.sortKey === key) state.sortDir = -state.sortDir; else { state.sortKey = key; state.sortDir = -1; } paint(); } } }, [
      label,
      state.sortKey === key ? tag('span', { a: { 'aria-hidden': 'true' }, t: state.sortDir < 0 ? ' v' : ' ^' }) : null,
    ]),
  ]);

  const rankTable = () => {
    const list = sorted(filtered());
    if (list.length === 0) {
      return tag('div', { c: 'panel' }, [
        tag('div', { c: 'empty' }, [
          tag('h2', { t: 'No protocol matches that filter' }),
          tag('p', { t: 'Clear the search or pick another category to see the board again.' }),
          tag('button', { c: 'button primary', a: { type: 'button' }, t: 'Clear filters', on: { click: () => { state.query = ''; state.cat = 'all'; state.chain = 'all'; state.wlOnly = false; writeHash(); paint(); } } }),
        ]),
      ]);
    }
    const max = list[0].implied_value_usd || 1;
    const tbody = tag('tbody');
    list.forEach((r) => {
      const growth = r.change_7d === null ? 'n/a' : pct(r.change_7d);
      const growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      const badge = r.rank <= 3 ? 'top' + r.rank : '';
      const chainText = (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.chains && r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '');
      const tr = tag('tr', {
        a: { 'data-selected': state.open === r.slug ? 'true' : 'false', tabindex: '0' },
        on: {
          click: () => showDetail(r.slug),
          keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showDetail(r.slug); } },
        },
      }, [
        tag('td', { c: 'num rank ' + badge, t: String(r.rank) }),
        tag('td', null, [tag('div', { c: 'name' }, [tag('b', { t: r.name }), tag('span', { c: 'sub', t: (r.category || 'Other') + ' on ' + chainText })])]),
        tag('td', { c: 'num', t: money(r.tvl_usd) }),
        tag('td', { c: 'num ' + growthClass, t: growth }),
        tag('td', { c: 'num', t: age(r.age_days) }),
        tag('td', { c: 'num', t: String(r.chains ? r.chains.length : 0) }),
        tag('td', null, [tag('div', { c: 'implied' }, [
          tag('div', { c: 'bar', a: { 'aria-hidden': 'true' } }, [tag('i', { a: { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' } })]),
          tag('span', { c: 'num', t: money(r.implied_value_usd) }),
        ])]),
        tag('td', null, [tag('span', { c: 'status', t: onWatchlist(r) ? 'watchlist' : 'no token' })]),
      ]);
      tbody.appendChild(tr);
    });
    return tag('div', { c: 'panel' }, [
      tag('div', { c: 'table-wrap' }, [
        tag('table', null, [
          tag('caption', { c: 'sub', t: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          tag('thead', null, [tag('tr', null, [
            sortCell('implied', 'Rank'),
            sortCell('name', 'Protocol'),
            sortCell('tvl', 'TVL'),
            sortCell('growth', '7d'),
            sortCell('age', 'Age'),
            sortCell('chains', 'Chains'),
            sortCell('implied', 'Implied value'),
            tag('th', { a: { scope: 'col' }, t: 'Token' }),
          ])]),
          tbody,
        ]),
      ]),
    ]);
  };

  const liveList = () => {
    const tbody = tag('tbody');
    DATA.live.forEach((r) => {
      const chainText = r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain';
      tbody.appendChild(tag('tr', null, [
        tag('td', { c: 'num', t: 'live' }),
        tag('td', null, [tag('div', { c: 'name' }, [tag('b', { t: r.name }), tag('span', { c: 'sub', t: (r.category || 'Other') + ' on ' + chainText })])]),
        tag('td', { c: 'num', t: money(r.tvl_usd) }),
        tag('td', { c: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), t: pct(r.change_7d) }),
        tag('td', { c: 'num', t: money(r.mcap_usd) }),
        tag('td', null, [tag('span', { c: 'status', t: 'already trades' })]),
      ]));
    });
    return tag('div', { c: 'panel' }, [
      tag('div', { c: 'table-wrap' }, [
        tag('table', null, [
          tag('caption', { c: 'sub', t: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          tag('thead', null, [tag('tr', null, ['Status', 'Protocol', 'TVL', '7d', 'Market cap', 'Token'].map((h) => tag('th', { a: { scope: 'col' }, t: h })))]),
          tbody,
        ]),
      ]),
    ]);
  };

  const asideList = () => {
    const tbody = tag('tbody');
    DATA.set_aside.forEach((r) => {
      tbody.appendChild(tag('tr', null, [
        tag('td', { c: 'num', t: '—' }),
        tag('td', null, [tag('div', { c: 'name' }, [tag('b', { t: r.name }), tag('span', { c: 'sub', t: r.category || 'Other' })])]),
        tag('td', { c: 'num', t: money(r.tvl_usd) }),
        tag('td', { c: 'sub', t: r.reason }),
      ]));
    });
    return tag('div', { c: 'panel' }, [
      tag('div', { c: 'table-wrap' }, [
        tag('table', null, [
          tag('caption', { c: 'sub', t: 'Pre-token on record, but not a launch: wrapped, staked or bridged products of tokens that already trade, versioned pools and exchange products. They are counted here, not ranked.' }),
          tag('thead', null, [tag('tr', null, ['Status', 'Protocol', 'TVL', 'Why it is set aside'].map((h) => tag('th', { a: { scope: 'col' }, t: h })))]),
          tbody,
        ]),
      ]),
    ]);
  };

  const formulaPanel = () => {
    const m = DATA.model;
    const c = DATA.calibration || { market_median: 0, multiples: [] };
    const formula = 'implied = round( tvl_usd x base(category) x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.breadth_per_chain + ' x min(chains - 1, ' + m.breadth_max_chains + ')) )';
    const priced = (c.multiples || []).filter((x) => x.category_median !== null);
    const calibRows = priced.map((x) => tag('tr', null, [
      tag('td', { t: x.category }),
      tag('td', { c: 'num', t: String(x.live_count) }),
      tag('td', { c: 'num', t: 'x' + x.category_median.toFixed(2) }),
      tag('td', { c: 'num', t: 'x' + x.base.toFixed(2) }),
    ]));
    return tag('section', { c: 'panel model' }, [
      tag('h2', { t: 'How implied value is computed' }),
      tag('p', { c: 'sub', t: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      tag('div', { c: 'formula' }, formula),
      tag('p', { c: 'sub', t: 'The base multiple is not chosen by hand: it is the market\'s own median market-cap-per-TVL, read off the snapshot\'s live-token protocols. The whole-market median is x' + c.market_median.toFixed(2) + '. A category with at least ' + (c.min_live || 5) + ' live protocols is priced by its own median, shrunk toward the market median; every other category uses the market median. TVL is the economy a token would price; seven-day growth is momentum, with moves beyond fifty per cent either way treated as noise; age with no token is maturity, the time since the protocol was first listed, with an unlisted age counted as ' + m.unknown_age_days + ' days; chain count is breadth, how many chains the protocol reaches. The board leaves out bridged, staked and wrapped products, versioned pools and exchange products, because those are not launches waiting to happen.' }),
      calibRows.length ? tag('table', { c: 'calib' }, [
        tag('caption', { c: 'sub', t: 'Calibrated multiples: the categories priced by their own live protocols.' }),
        tag('thead', null, [tag('tr', null, ['Category', 'Live priced', 'Category median', 'Multiple used'].map((h) => tag('th', { a: { scope: 'col' }, t: h })))]),
        tag('tbody', null, calibRows),
      ]) : null,
    ]);
  };

  const dialog = tag('dialog', { c: 'detail', a: { id: 'detail', 'aria-labelledby': 'detail-title' } });
  dialog.addEventListener('close', () => { state.open = null; writeHash(); });

  const showDetail = (slug) => {
    const row = DATA.rows.filter((r) => r.slug === slug)[0];
    if (!row) return;
    state.open = slug;
    writeHash();
    dialog.textContent = '';
    const recomputed = recompute(row, DATA.model);
    const steps = row.farm_steps || [];
    dialog.appendChild(tag('div', { c: 'detail-head' }, [
      tag('div', null, [
        tag('span', { c: 'brand-name', t: 'Rank ' + row.rank + ' of ' + DATA.board_size + (onWatchlist(row) ? ' · watchlist' : ' · early') }),
        tag('h2', { a: { id: 'detail-title' }, t: row.name }),
        tag('p', { c: 'sub', t: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
      ]),
      tag('button', { c: 'close', a: { type: 'button', 'aria-label': 'Close details' }, t: 'Close', on: { click: () => dialog.close() } }),
    ]));
    const equation = [
      ['TVL', money(row.tvl_usd)],
      ['Base multiple (' + (row.category || 'Other') + ')', mult(row.base_multiple)],
      ['Seven-day growth', pct(row.change_7d)],
      ['Age with no token', age(row.age_days)],
      ['Chains', String(row.chains ? row.chains.length : 0)],
      ['Growth multiplier', mult(row.growth_multiplier)],
      ['Maturity multiplier', mult(row.maturity_multiplier)],
      ['Breadth multiplier', mult(row.breadth_multiplier)],
      ['Implied value', money(row.implied_value_usd)],
    ];
    dialog.appendChild(tag('section', { c: 'detail-section' }, [
      tag('h3', { t: 'Implied value' }),
      tag('div', { c: 'equation' }, equation.map(([label, value]) => tag('div', null, [tag('span', { t: label }), tag('b', { c: 'num', t: value })]))),
      tag('p', { c: 'sub', t: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + money(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price, and the protocol records no token, which is not proof it has none.' }),
    ]));
    dialog.appendChild(tag('section', { c: 'detail-section' }, [
      tag('h3', { t: 'Farm plan' }),
      tag('ol', { c: 'steps' }, steps.map((s) => {
        const at = s.indexOf(' Cost: ');
        const action = at >= 0 ? s.slice(0, at) : s;
        const tail = at >= 0 ? s.slice(at + 1) : '';
        return tag('li', null, [tag('b', { t: action }), tag('span', { c: 'cost', t: tail })]);
      })),
    ]));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  };

  const paint = () => {
    app.textContent = '';
    const shell = tag('div', { c: 'shell' });
    shell.appendChild(masthead());
    shell.appendChild(intro());
    shell.appendChild(filterBar());
    if (state.view === 'pre-token') {
      shell.appendChild(chartPanel());
      shell.appendChild(rankTable());
      shell.appendChild(formulaPanel());
    } else if (state.view === 'live') {
      shell.appendChild(liveList());
    } else {
      shell.appendChild(asideList());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.open) showDetail(state.open);
  };

  // The watchlist travels with the data so the page can mark watchlist rows.
  if (!DATA.watchlist) DATA.watchlist = [];
  readHash();
  paint();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
