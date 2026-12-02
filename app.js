/* Tech Pulse app: renders the daily JSON files in data/ into four pages. */
(function () {
  'use strict';

  const PAGES = { internships: 'Internships', stocks: 'Stocks', startups: 'Startups', models: 'Models' };
  const CATS = ['AI / LLM apps', 'Dev tools', 'Robotics & hardware'];
  const CAT_FILL = ['#f7df6e', '#b3cdf3', '#f6b9d9'];
  const STATUSES = ['To apply', 'Applied', 'Interview', 'Offer', 'Rejected'];
  const STORE_KEY = 'tp.applications.v1';
  const state = { data: {}, target: '', track: '', cat: '' };

  /* ---------- helpers ---------- */
  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  const NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; }
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const link = (u, text, cls) => { const s = safeUrl(u); return s ? el('a', { href: s, target: '_blank', rel: 'noopener', class: cls }, text) : document.createTextNode(text); };
  const isNum = (v) => v !== null && v !== '' && v !== undefined && !isNaN(+v);
  const fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtInt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  const pct = (v) => (isNum(v) ? (+v > 0 ? '+' : +v < 0 ? '−' : '') + fmt2.format(Math.abs(+v)) + '%' : '—');
  const num = (v) => (isNum(v) ? fmt2.format(+v) : '—');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(s) {
    if (!s) return '—';
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(String(s));
    if (!m) return String(s);
    return (m[3] ? +m[3] + ' ' : '') + MONTHS[+m[2] - 1] + ' ' + m[1];
  }
  function daysUntil(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - today) / 864e5);
  }
  const inDays = (n) => (n == null ? '' : n === 0 ? 'today' : n > 0 ? 'in ' + n + (n === 1 ? ' day' : ' days') : Math.abs(n) + (n === -1 ? ' day ago' : ' days ago'));
  const tCls = (t) => (String(t || '').startsWith('Sep') ? 'Sep' : String(t || '').startsWith('Feb') ? 'Feb' : 'Both');
  const signCls = (v) => (+v > 0 ? 'up' : +v < 0 ? 'down' : '');
  function msg(text, ok) { const p = $('app-msg'); p.textContent = text; p.className = 'msg ' + (ok ? 'ok' : 'bad'); p.hidden = !text; if (text) setTimeout(() => { if (p.textContent === text) p.hidden = true; }, 4000); }

  /* ---------- storage (applications stay on this device) ---------- */
  function loadApps() { try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function saveApps(list) { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; } catch (e) { msg('Could not save on this device (storage is blocked).', false); return false; } }
  function addApp(row) {
    const list = loadApps();
    list.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), added: new Date().toISOString(), ...row });
    if (saveApps(list)) { msg('Added ' + row.company + ' to your applications.', true); renderApps(); }
  }

  /* ---------- navigation ---------- */
  function openPage(id, scroll) {
    if (!PAGES[id]) id = 'internships';
    for (const p of Object.keys(PAGES)) $(p).hidden = p !== id;
    document.querySelectorAll('.tab').forEach((t) => { const on = t.dataset.page === id; t.classList.toggle('on', on); if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
    $('page-title').textContent = PAGES[id];
    document.title = PAGES[id] + ' · Tech Pulse';
    if (scroll) window.scrollTo(0, 0);
    if (id === 'stocks' || id === 'startups') requestAnimationFrame(() => { renderMovers(); renderFunding(); });
  }
  window.addEventListener('hashchange', () => openPage(location.hash.slice(1), true));

  /* ---------- data ---------- */
  const FILES = ['meta', 'stocks', 'startups', 'models', 'internships', 'timeline', 'watch', 'skills'];
  async function loadAll(force) {
    const btn = $('refresh'); btn.classList.add('spin');
    const results = await Promise.all(FILES.map(async (f) => {
      try {
        const r = await fetch('data/' + f + '.json' + (force ? '?t=' + Date.now() : ''), { cache: 'no-cache' });
        if (!r.ok) throw new Error(r.status);
        return [f, await r.json()];
      } catch (e) { return [f, state.data[f] || null]; }
    }));
    for (const [f, v] of results) state.data[f] = v;
    btn.classList.remove('spin');
    renderAll();
  }

  /* ---------- internships ---------- */
  function renderInternships() {
    const tl = (state.data.timeline || []).map((r) => ({ ...r, days: daysUntil(r.date) })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const next = tl.find((r) => r.kind === 'Deadline' && r.days != null && r.days >= 0);
    if (next) { $('next-days').replaceChildren(String(next.days), el('small', null, next.days === 1 ? 'day left' : 'days left')); $('next-name').textContent = next.milestone + ' (' + fmtDate(next.date) + ')'; }
    else { $('next-days').textContent = '—'; $('next-name').textContent = state.data.timeline ? 'No upcoming deadline in the timeline.' : 'Could not load the timeline.'; }
    const start = (name) => { const r = tl.find((x) => x.milestone === name); return r && r.days != null ? String(r.days) : '—'; };
    $('sep-days').textContent = start('Internship 1 starts');
    $('feb-days').textContent = start('Internship 2 starts');

    $('steps').replaceChildren(...(tl.length ? tl.map((r) => el('li', { class: r.days != null && r.days < 0 ? 'past' : null },
      el('span', { class: 'dot t-' + tCls(r.target) }),
      el('div', null,
        el('div', { class: 'item-meta' }, el('span', { class: 'when' }, fmtDate(r.date) + ' · ' + inDays(r.days)), el('span', { class: 'pill t-' + tCls(r.target) }, r.kind)),
        el('b', null, r.milestone),
        r.note ? el('div', { class: 'note' }, r.note) : null))) : [el('li', { class: 'empty' }, 'Timeline not loaded.')]));

    renderPrograms();
    renderApps();

    const watch = (state.data.watch || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    $('watch').replaceChildren(...(watch.length ? watch.map((r) => el('li', null,
      el('div', { class: 'item-meta' }, el('span', { class: 'pill i-' + (r.impact || 'Neutral') }, r.signal), fmtDate(r.date), safeUrl(r.source) ? link(r.source, host(r.source)) : null),
      r.headline)) : [el('li', { class: 'empty' }, 'No Google news loaded.')]));

    const skills = state.data.skills || [];
    $('skills').replaceChildren(...skills.map((r) => el('span', { class: 'skill k-' + String(r.track).split('/')[0] }, r.skill)));
    $('skill-list').replaceChildren(...skills.map((r) => el('li', null, el('b', null, r.skill + ': '), r.evidence)));
  }

  function renderPrograms() {
    const order = { Open: 0, Expected: 1, Watch: 2, Closed: 3 };
    const rows = (state.data.internships || [])
      .filter((r) => (!state.target || r.fits === state.target || r.fits === 'Both') && (!state.track || r.track === state.track))
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || String(a.deadline || '9').localeCompare(String(b.deadline || '9')));
    if (!state.data.internships) { $('programs').replaceChildren(el('li', { class: 'err' }, 'Could not load the programs.')); return; }
    if (!rows.length) { $('programs').replaceChildren(el('li', { class: 'empty' }, 'No programs match these filters yet.')); return; }
    const tracked = new Set(loadApps().map((a) => (a.company + '|' + a.role).toLowerCase()));
    $('programs').replaceChildren(...rows.map((r) => {
      const isTracked = tracked.has((r.company + '|' + r.program).toLowerCase());
      const d = daysUntil(r.deadline);
      return el('li', { class: 'item' },
        el('div', { class: 'item-top' },
          el('span', { class: 'item-title' }, r.company),
          el('button', { type: 'button', class: 'mini', disabled: isTracked, 'aria-label': 'Add ' + r.company + ' ' + r.program + ' to my applications',
            onclick: () => addApp({ company: r.company, role: r.program, target: r.fits === 'Both' ? (state.target || 'Sep 2027') : r.fits, deadline: r.deadline || '', status: 'To apply', link: safeUrl(r.url) || '' }) },
            isTracked ? '✓ Tracked' : '+ Track')),
        el('div', { class: 'item-sub' }, link(r.url, r.program)),
        el('div', { class: 'item-meta' },
          el('span', { class: 'pill s-' + r.status }, r.status),
          el('span', { class: 'pill t-' + tCls(r.fits) }, r.fits),
          el('span', { class: 'pill' }, r.track),
          r.deadline ? el('span', { class: 'num' + (d != null && d >= 0 && d <= 14 ? ' down' : '') }, 'Deadline ' + fmtDate(r.deadline) + (d != null ? ' · ' + inDays(d) : '')) : null),
        el('div', { class: 'item-sub' }, (r.location ? r.location + '. ' : '') + (r.note || '')));
    }));
  }

  function renderApps() {
    const list = loadApps().sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999')));
    if (!list.length) { $('apps').replaceChildren(el('li', { class: 'empty' }, 'No applications yet. Tap “+ Track” on a program above, or add one below.')); return; }
    $('apps').replaceChildren(...list.map((r) => {
      const sel = el('select', { 'aria-label': 'Status for ' + r.company }, ...STATUSES.map((s) => el('option', { value: s }, s)));
      sel.value = STATUSES.includes(r.status) ? r.status : 'To apply';
      sel.addEventListener('change', () => { const all = loadApps(); const x = all.find((a) => a.id === r.id); if (x) { x.status = sel.value; saveApps(all); } });
      const rm = el('button', { type: 'button', class: 'mini ghost', 'aria-label': 'Remove ' + r.company }, 'Remove');
      rm.addEventListener('click', () => {
        if (rm.dataset.armed !== '1') { rm.dataset.armed = '1'; rm.textContent = 'Tap again to remove'; return; }
        saveApps(loadApps().filter((a) => a.id !== r.id)); renderApps(); renderPrograms();
      });
      const d = daysUntil(r.deadline);
      return el('li', { class: 'item' },
        el('div', { class: 'item-top' }, el('span', { class: 'item-title' }, r.company), sel),
        el('div', { class: 'item-sub' }, safeUrl(r.link) ? link(r.link, r.role) : r.role),
        el('div', { class: 'item-meta' },
          el('span', { class: 'pill t-' + tCls(r.target) }, r.target || '—'),
          r.deadline ? el('span', { class: 'num' + (d != null && d >= 0 && d <= 14 ? ' down' : '') }, fmtDate(r.deadline) + (d != null ? ' · ' + inDays(d) : '')) : el('span', null, 'No deadline'),
          rm));
    }));
  }

  $('app-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = (id) => $(id).value.trim();
    const dl = $('f-deadline');
    const row = { company: v('f-company'), role: v('f-role'), target: v('f-target'), deadline: dl.value && dl.validity.valid ? dl.value : '', status: v('f-status'), link: safeUrl(v('f-link')) || '' };
    if (!row.company || !row.role) { msg('Fill in at least the company and the role.', false); return; }
    addApp(row); renderPrograms(); ev.target.reset();
  });
  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(loadApps(), null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'tech-pulse-applications.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('import').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    try {
      const rows = JSON.parse(await f.text());
      if (!Array.isArray(rows)) throw new Error('not a list');
      const clean = rows.filter((r) => r && typeof r.company === 'string' && typeof r.role === 'string').map((r) => ({
        id: typeof r.id === 'string' ? r.id : 'a' + Math.random().toString(36).slice(2, 10), company: r.company.slice(0, 80), role: r.role.slice(0, 120),
        target: r.target === 'Feb 2028' ? 'Feb 2028' : 'Sep 2027', deadline: /^\d{4}-\d{2}-\d{2}$/.test(r.deadline || '') ? r.deadline : '',
        status: STATUSES.includes(r.status) ? r.status : 'To apply', link: safeUrl(r.link) || '', added: typeof r.added === 'string' ? r.added : new Date().toISOString() }));
      const have = new Set(loadApps().map((a) => a.id));
      if (saveApps(loadApps().concat(clean.filter((r) => !have.has(r.id))))) { msg('Imported ' + clean.length + ' applications.', true); renderApps(); renderPrograms(); }
    } catch (e) { msg('That file is not a Tech Pulse backup.', false); }
    ev.target.value = '';
  });

  /* ---------- stocks ---------- */
  function renderStocks() {
    const rows = state.data.stocks;
    if (!rows) { $('stocks-lede').textContent = 'Could not load stock data.'; return; }
    const by = (t) => rows.find((r) => r.ticker === t);
    const spx = by('SPX'), comp = by('COMP');
    const watched = rows.filter((r) => r.group !== 'Index' && isNum(r.change_pct));
    const top = watched.slice().sort((a, b) => Math.abs(b.change_pct) - Math.abs(a.change_pct))[0];
    const asOf = rows[0] && rows[0].as_of;
    $('stocks-lede').replaceChildren('At the ' + fmtDate(asOf) + ' close the Nasdaq moved ', el('b', { class: signCls(comp && comp.change_pct) }, pct(comp && comp.change_pct)),
      ' and the S&P 500 ', el('b', { class: signCls(spx && spx.change_pct) }, pct(spx && spx.change_pct)), '.',
      ...(top ? [' Biggest move: ' + (top.name === top.ticker ? top.name : top.name + ' (' + top.ticker + ')') + ' at ', el('b', { class: signCls(top.change_pct) }, pct(top.change_pct)), '.'] : []));
    for (const [k, r] of [['spx', spx], ['comp', comp]]) {
      $(k + '-close').textContent = r ? num(r.close) : '—';
      const c = $(k + '-chg'); c.textContent = r ? pct(r.change_pct) : '—'; c.className = 'chg ' + (r ? signCls(r.change_pct) : '');
    }
    const up = watched.filter((r) => +r.change_pct > 0).length, total = watched.length;
    $('breadth').textContent = up + ' of ' + total;
    const ring = svg('svg', { viewBox: '-50 -50 100 100', role: 'img', 'aria-label': up + ' of ' + total + ' watched stocks closed higher' });
    const arc = (a0, a1, color) => {
      if (a1 - a0 < 0.001) return;
      const R = 44, r = 32, large = a1 - a0 > Math.PI ? 1 : 0, p = (rad, a) => [rad * Math.sin(a), -rad * Math.cos(a)];
      const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r, a1), [x3, y3] = p(r, a0);
      ring.append(svg('path', { d: `M${x0} ${y0}A${R} ${R} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 ${large} 0 ${x3} ${y3}Z`, fill: color, stroke: '#1d1b19', 'stroke-width': 1 }));
    };
    const split = total ? (up / total) * Math.PI * 2 : 0;
    if (total && up === total) arc(0, Math.PI * 2 - 0.0001, '#9ccf6e'); else if (total && up === 0) arc(0, Math.PI * 2 - 0.0001, '#f59a86');
    else { arc(0, split, '#9ccf6e'); arc(split, Math.PI * 2, '#f59a86'); }
    $('ring').replaceChildren(ring, el('span', null, up + '/' + total));
    renderMovers();
    $('stock-list').replaceChildren(...rows.map((r) => el('li', { class: 'item' },
      el('div', { class: 'item-top' }, el('span', { class: 'item-title' }, r.ticker + ' · ' + r.name), el('span', { class: 'num ' + signCls(r.change_pct) }, pct(r.change_pct))),
      el('div', { class: 'item-meta' }, el('span', { class: 'pill' }, r.group), 'Close ' + num(r.close), r.note ? '· ' + r.note : '', safeUrl(r.source) ? link(r.source, host(r.source)) : null))));
  }

  function barChart(box, rows, opts) {
    const W = box.clientWidth; if (!W) return;
    const rh = 28, H = rows.length * rh + 8;
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': opts.label });
    box.replaceChildren(s);
    const meas = svg('text', { x: 0, y: 0 }); s.append(meas);
    const wOf = (t) => { meas.textContent = t; return meas.getComputedTextLength(); };
    const labelW = Math.min(W * 0.42, Math.max(...rows.map((r) => wOf(r.label))) + 10);
    const valW = Math.max(...rows.map((r) => wOf(r.text))) + 12;
    meas.remove();
    const draw = opts.diverging ? (() => {
      const ext = Math.max(...rows.map((r) => Math.abs(r.v))) || 1;
      const x0 = labelW + valW, x1 = W - valW, zero = (x0 + x1) / 2;
      s.append(svg('line', { x1: zero, x2: zero, y1: 2, y2: H - 2, stroke: '#1d1b19', 'stroke-dasharray': '2 4', opacity: .5 }));
      return (r) => { const w = Math.max(4, Math.abs(r.v) / ext * (x1 - zero)); return { x: r.v >= 0 ? zero : zero - w, w, vx: r.v >= 0 ? zero + w + 6 : zero - w - 6, anchor: r.v >= 0 ? 'start' : 'end' }; };
    })() : (() => {
      const max = Math.max(...rows.map((r) => r.v)) || 1, x0 = labelW, x1 = W - valW;
      return (r) => { const w = Math.max(rh * 0.6, r.v / max * (x1 - x0)); return { x: x0, w, vx: x0 + w + 6, anchor: 'start' }; };
    })();
    rows.forEach((r, i) => {
      const y = 4 + i * rh, h = rh * 0.72, g = draw(r);
      s.append(svg('rect', { x: g.x, y, width: g.w, height: h, rx: h / 2, fill: r.fill, stroke: '#1d1b19', 'stroke-width': 1 }));
      const lt = svg('text', { x: labelW - 8, y: y + h / 2, dy: '0.35em', 'text-anchor': 'end' }); lt.textContent = r.label; s.append(lt);
      const vt = svg('text', { x: g.vx, y: y + h / 2, dy: '0.35em', 'text-anchor': g.anchor, class: 'v' }); vt.textContent = r.text; s.append(vt);
    });
  }
  function renderMovers() {
    const rows = (state.data.stocks || []).filter((r) => r.group !== 'Index' && isNum(r.change_pct))
      .map((r) => ({ label: r.ticker, v: +r.change_pct, text: pct(r.change_pct), fill: +r.change_pct >= 0 ? '#9ccf6e' : '#f59a86' })).sort((a, b) => b.v - a.v);
    if (!$('stocks').hidden && rows.length) barChart($('movers'), rows, { diverging: true, label: 'Daily percent change per watched stock, biggest gain first' });
  }

  /* ---------- startups ---------- */
  function renderStartups() {
    const all = state.data.startups;
    if (!all) { $('startups-lede').textContent = 'Could not load startup data.'; return; }
    const total = all.reduce((t, r) => t + (isNum(r.amount_usd_m) ? +r.amount_usd_m : 0), 0);
    $('startups-lede').replaceChildren(all.length + ' recent rounds, together ', el('b', null, '$' + fmtInt.format(total) + 'M'), '. Tap a company to open its website.');
    renderFunding();
    const rows = all.filter((r) => !state.cat || r.category === state.cat).sort((a, b) => (+b.amount_usd_m || 0) - (+a.amount_usd_m || 0));
    $('startup-list').replaceChildren(...(rows.length ? rows.map((r) => el('li', { class: 'item' },
      el('div', { class: 'item-top' }, el('span', { class: 'item-title' }, link(r.website, r.company)), el('span', { class: 'num' }, isNum(r.amount_usd_m) ? '$' + fmtInt.format(+r.amount_usd_m) + 'M' : 'Undisclosed')),
      el('div', { class: 'item-sub' }, r.focus),
      el('div', { class: 'item-meta' }, el('span', { class: 'pill c' + Math.max(0, CATS.indexOf(r.category)) }, r.category), r.round, r.valuation ? '· ' + r.valuation : '', '· ' + fmtDate(r.date), safeUrl(r.source) ? link(r.source, host(r.source)) : null)))
      : [el('li', { class: 'empty' }, 'No rounds in this category today.')]));
  }
  function renderFunding() {
    const rows = (state.data.startups || []).filter((r) => (!state.cat || r.category === state.cat) && isNum(r.amount_usd_m))
      .map((r) => ({ label: r.company, v: +r.amount_usd_m, text: '$' + fmtInt.format(+r.amount_usd_m) + 'M', fill: CAT_FILL[Math.max(0, CATS.indexOf(r.category))] })).sort((a, b) => b.v - a.v);
    if ($('startups').hidden) return;
    if (!rows.length) { $('funding').replaceChildren(el('p', { class: 'empty' }, 'No disclosed rounds in this category.')); return; }
    barChart($('funding'), rows, { label: 'Latest funding round per startup, in millions of US dollars' });
  }

  /* ---------- models ---------- */
  function renderModels() {
    const rows = (state.data.models || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    $('model-list').replaceChildren(...(rows.length ? rows.map((r) => el('li', { class: 'item' },
      el('div', { class: 'item-top' }, el('span', { class: 'item-title' }, r.model), el('span', { class: 'pill k-' + String(r.kind).replace(/[^A-Za-z-]/g, '') }, r.kind)),
      el('div', { class: 'item-meta' }, r.lab, '· ' + fmtDate(r.date), safeUrl(r.source) ? link(r.source, host(r.source)) : null),
      r.note ? el('div', { class: 'item-sub' }, r.note) : null))
      : [el('li', { class: state.data.models ? 'empty' : 'err' }, state.data.models ? 'No models listed.' : 'Could not load the models.')]));
  }

  /* ---------- wiring ---------- */
  function renderAll() {
    renderInternships(); renderStocks(); renderStartups(); renderModels();
    const u = state.data.meta && state.data.meta.updated;
    $('updated').textContent = u ? 'Data updated ' + new Date(u).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · Sources linked on every item' : 'Offline: showing the last saved data.';
  }
  document.querySelectorAll('.chips').forEach((group) => group.addEventListener('click', (ev) => {
    const b = ev.target.closest('.chip'); if (!b) return;
    group.querySelectorAll('.chip').forEach((c) => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); });
    const key = group.dataset.group; state[key] = b.dataset.v || '';
    if (key === 'cat') renderStartups(); else renderPrograms();
  }));
  $('refresh').addEventListener('click', () => loadAll(true));
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { renderMovers(); renderFunding(); }, 150); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadAll(false); });

  const h = new Date().getHours();
  $('greeting').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  openPage(location.hash.slice(1), false);
  loadAll(false);

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
