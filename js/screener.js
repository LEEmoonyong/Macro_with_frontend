// ============================================
//  주식 스크리너 (Finviz 스타일, 3탭) — 전체 미국 상장 스냅샷
//  Descriptive : 전체 6천여 종목 (SCREENER_DATA)
//  Fundamental/Technical : 시총 상위 ~1000종목 (SCREENER_FUND)
//  데이터는 빌드 시점 스냅샷, 클릭 시 실시간 상세로 이동.
// ============================================

(function () {
  const $ = (id) => document.getElementById(id);
  const PER_PAGE = 30;

  function rows() { return window.SCREENER_DATA || []; }
  function fund(sym) { return (window.SCREENER_FUND && window.SCREENER_FUND[sym]) || null; }

  // ── 범위 테스트 빌더 ──
  const over = n => v => v != null && v >= n;
  const under = n => v => v != null && v < n;
  const btw = (a, b) => v => v != null && v >= a && v < b;
  const pos = () => v => v != null && v > 0;
  const neg = () => v => v != null && v < 0;

  // ── 필터 정의 (key → {label, tab, src, get, type, opts:[[val,label,test]]}) ──
  const D = (r, k) => r[k];                 // descriptive: SCREENER_DATA 필드
  const F = (k) => (r) => { const f = fund(r.s); return f ? f[k] : null; }; // fund 필드

  const SPEC = {
    // ===== Descriptive =====
    sector:   { label: '섹터', tab: 'd', type: 'list', get: r => r.se },
    industry: { label: '산업', tab: 'd', type: 'list', get: r => r.in },
    country:  { label: '국가', tab: 'd', type: 'list', get: r => r.c },
    mc:    { label: '시가총액', tab: 'd', type: 'range', get: r => r.mc, opts: [
      ['mega', '메가 (>$200B)', over(200000)], ['large', '대형 ($10~200B)', btw(10000, 200000)],
      ['mid', '중형 ($2~10B)', btw(2000, 10000)], ['small', '소형 ($300M~2B)', btw(300, 2000)],
      ['micro', '초소형 (<$300M)', under(300)] ] },
    price: { label: '주가', tab: 'd', type: 'range', get: r => r.p, opts: [
      ['u5', '< $5', under(5)], ['5_10', '$5~10', btw(5, 10)], ['10_20', '$10~20', btw(10, 20)],
      ['20_50', '$20~50', btw(20, 50)], ['50_100', '$50~100', btw(50, 100)], ['o100', '> $100', over(100)] ] },
    vol: { label: '거래량', tab: 'd', type: 'range', get: r => r.v, opts: [
      ['o100k', '> 10만', over(1e5)], ['o500k', '> 50만', over(5e5)], ['o1m', '> 100만', over(1e6)],
      ['o5m', '> 500만', over(5e6)], ['o10m', '> 1000만', over(1e7)] ] },
    ipo: { label: 'IPO 연도', tab: 'd', type: 'range', get: r => r.ipo, opts: [
      ['y1', '최근 1년 (2025~)', over(2025)], ['y3', '최근 3년 (2023~)', over(2023)],
      ['y5', '최근 5년 (2021~)', over(2021)], ['y10', '최근 10년 (2016~)', over(2016)],
      ['b2010', '2010 이전', under(2010)] ] },

    // ===== Fundamental =====
    pe:   { label: 'P/E', tab: 'f', type: 'range', get: F('pe'), opts: [
      ['profit', '흑자 (>0)', pos()], ['u10', '< 10', under(10)], ['u15', '< 15', under(15)],
      ['u20', '< 20', under(20)], ['u25', '< 25', under(25)], ['o30', '> 30', over(30)] ] },
    ps:   { label: 'P/S', tab: 'f', type: 'range', get: F('ps'), opts: [
      ['u1', '< 1', under(1)], ['u2', '< 2', under(2)], ['u4', '< 4', under(4)], ['o10', '> 10', over(10)] ] },
    pb:   { label: 'P/B', tab: 'f', type: 'range', get: F('pb'), opts: [
      ['u1', '< 1', under(1)], ['u2', '< 2', under(2)], ['u4', '< 4', under(4)] ] },
    divY: { label: '배당수익률', tab: 'f', type: 'range', get: F('divY'), opts: [
      ['o0', '배당 있음 (>0)', pos()], ['o1', '> 1%', over(1)], ['o2', '> 2%', over(2)],
      ['o3', '> 3%', over(3)], ['o5', '> 5%', over(5)] ] },
    gm:   { label: '매출총이익률', tab: 'f', type: 'range', get: F('gm'), opts: [
      ['o20', '> 20%', over(20)], ['o40', '> 40%', over(40)], ['o60', '> 60%', over(60)] ] },
    om:   { label: '영업이익률', tab: 'f', type: 'range', get: F('om'), opts: [
      ['pos', '흑자', pos()], ['o10', '> 10%', over(10)], ['o20', '> 20%', over(20)] ] },
    nm:   { label: '순이익률', tab: 'f', type: 'range', get: F('nm'), opts: [
      ['pos', '흑자', pos()], ['o10', '> 10%', over(10)], ['o20', '> 20%', over(20)] ] },
    roe:  { label: 'ROE', tab: 'f', type: 'range', get: F('roe'), opts: [
      ['pos', '> 0%', pos()], ['o10', '> 10%', over(10)], ['o15', '> 15%', over(15)], ['o20', '> 20%', over(20)] ] },
    roa:  { label: 'ROA', tab: 'f', type: 'range', get: F('roa'), opts: [
      ['pos', '> 0%', pos()], ['o5', '> 5%', over(5)], ['o10', '> 10%', over(10)] ] },
    de:   { label: '부채/자본', tab: 'f', type: 'range', get: F('de'), opts: [
      ['u0.5', '< 0.5', under(0.5)], ['u1', '< 1', under(1)], ['o1', '> 1', over(1)] ] },
    cr:   { label: '유동비율', tab: 'f', type: 'range', get: F('cr'), opts: [
      ['o1', '> 1', over(1)], ['o1.5', '> 1.5', over(1.5)], ['o2', '> 2', over(2)] ] },
    epsg: { label: 'EPS성장 TTM', tab: 'f', type: 'range', get: F('epsg'), opts: [
      ['pos', '> 0%', pos()], ['o10', '> 10%', over(10)], ['o20', '> 20%', over(20)] ] },
    salg: { label: '매출성장 TTM', tab: 'f', type: 'range', get: F('salg'), opts: [
      ['pos', '> 0%', pos()], ['o10', '> 10%', over(10)], ['o20', '> 20%', over(20)] ] },

    // ===== Technical =====
    change: { label: '당일 등락', tab: 't', type: 'range', get: r => r.ch, opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o2', '> +2%', over(2)], ['o5', '> +5%', over(5)],
      ['d2', '< -2%', under(-2)], ['d5', '< -5%', under(-5)] ] },
    perfW: { label: '성과 (1주)', tab: 't', type: 'range', get: F('pW'), opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o5', '> +5%', over(5)], ['d5', '< -5%', under(-5)] ] },
    perfM: { label: '성과 (1개월)', tab: 't', type: 'range', get: F('pM'), opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o10', '> +10%', over(10)], ['d10', '< -10%', under(-10)] ] },
    perfQ: { label: '성과 (3개월)', tab: 't', type: 'range', get: F('pQ'), opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o20', '> +20%', over(20)], ['d20', '< -20%', under(-20)] ] },
    perfYTD: { label: '성과 (YTD)', tab: 't', type: 'range', get: F('pYTD'), opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o20', '> +20%', over(20)], ['d20', '< -20%', under(-20)] ] },
    perfY: { label: '성과 (1년)', tab: 't', type: 'range', get: F('pY'), opts: [
      ['up', '상승', pos()], ['down', '하락', neg()], ['o50', '> +50%', over(50)], ['d30', '< -30%', under(-30)] ] },
    beta: { label: '베타', tab: 't', type: 'range', get: F('beta'), opts: [
      ['u1', '< 1 (저변동)', under(1)], ['o1', '> 1', over(1)], ['o1.5', '> 1.5 (고변동)', over(1.5)] ] },
  };

  const TABS = [['d', 'Descriptive'], ['f', 'Fundamental'], ['t', 'Technical']];
  const SORTS = [['mc', '시가총액'], ['p', '현재가'], ['ch', '등락률'], ['v', '거래량'], ['pe', 'P/E'], ['divY', '배당%'], ['s', '티커'], ['n', '회사명']];

  const state = { tab: 'd', filters: {}, q: '', sort: 'mc', dir: 'desc', page: 1 };
  let _built = false, _searchTimer = null;

  // ── 포맷 ──
  function fmtCap(m) { if (m == null) return '—'; if (m >= 1e6) return '$' + (m / 1e6).toFixed(2) + 'T'; if (m >= 1e3) return '$' + (m / 1e3).toFixed(1) + 'B'; return '$' + Math.round(m) + 'M'; }
  function fmtVol(v) { if (v == null) return '—'; if (v >= 1e9) return (v / 1e9).toFixed(1) + 'B'; if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M'; if (v >= 1e3) return (v / 1e3).toFixed(0) + 'K'; return String(v); }
  function uniq(key, pred) { const set = new Set(); for (const r of rows()) { if (pred && !pred(r)) continue; if (r[key]) set.add(r[key]); } return [...set].sort((a, b) => a.localeCompare(b)); }

  function passes(r) {
    for (const key in state.filters) {
      const val = state.filters[key];
      if (!val) continue;
      const spec = SPEC[key];
      const v = spec.get(r);
      if (spec.type === 'list') { if (v !== val) return false; }
      else { const o = spec.opts.find(x => x[0] === val); if (o && !o[2](v)) return false; }
    }
    if (state.q) { const q = state.q.toLowerCase(); if (!(r.s.toLowerCase().includes(q) || (r.n || '').toLowerCase().includes(q))) return false; }
    return true;
  }

  function sortVal(r, k) {
    if (k === 'pe' || k === 'divY') { const f = fund(r.s); return f ? f[k] : null; }
    return r[k];
  }

  function filtered() {
    const list = rows().filter(passes);
    const dir = state.dir === 'asc' ? 1 : -1;
    const k = state.sort;
    const numeric = ['mc', 'p', 'ch', 'v', 'pe', 'divY'].includes(k);
    return list.sort((a, b) => {
      let x = sortVal(a, k), y = sortVal(b, k);
      if (numeric) { x = x == null ? -Infinity : x; y = y == null ? -Infinity : y; return (x - y) * dir; }
      x = String(x || '').toLowerCase(); y = String(y || '').toLowerCase();
      return x < y ? -dir : x > y ? dir : 0;
    });
  }

  function activeFilterCount() { return Object.values(state.filters).filter(Boolean).length; }

  // 현재 탭의 필터 그리드 HTML
  function filterGrid() {
    const keys = Object.keys(SPEC).filter(k => SPEC[k].tab === state.tab);
    const fundTab = state.tab !== 'd';
    let html = keys.map(k => {
      const spec = SPEC[k];
      let opts = '<option value="">전체</option>';
      if (spec.type === 'list') {
        const list = k === 'industry'
          ? uniq('in', state.filters.sector ? (r => r.se === state.filters.sector) : null)
          : uniq(k === 'sector' ? 'se' : 'c');
        opts += list.map(s => `<option value="${s.replace(/"/g, '&quot;')}">${s}</option>`).join('');
      } else {
        opts += spec.opts.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('');
      }
      const cur = state.filters[k] || '';
      return `<label>${spec.label}
        <select data-fk="${k}">${opts.replace(`value="${cur}"`, `value="${cur}" selected`)}</select>
      </label>`;
    }).join('');
    if (fundTab) html += `<div class="scr-tabnote">※ 펀더멘털·기술 필터는 시총 상위 ~1000종목에 적용됩니다</div>`;
    return html;
  }

  function buildUI() {
    const view = $('screener-view');
    if (!view) return;
    view.innerHTML = `
      <div class="scr-header">
        <h2>주식 스크리너</h2>
        <p class="ind-desc">미국 상장 전체 ${rows().length.toLocaleString()}개 · Finviz 스타일 (데이터: 스냅샷, 클릭 시 실시간 상세)</p>
      </div>
      <div class="scr-tabs">
        ${TABS.map(t => `<button class="scr-tab${t[0] === state.tab ? ' active' : ''}" data-tab="${t[0]}">${t[1]}</button>`).join('')}
        <span class="scr-active-count" id="scr-active"></span>
        <button id="scr-reset" class="btn-mini">전체 초기화</button>
      </div>
      <div class="scr-filters" id="scr-filters">${filterGrid()}</div>
      <div class="scr-controls">
        <input type="text" id="scr-search" class="compare-input" placeholder="티커/회사명 검색…" autocomplete="off" />
        <label class="scr-inline">정렬 <select id="scr-sort">${SORTS.map(s => `<option value="${s[0]}"${s[0] === state.sort ? ' selected' : ''}>${s[1]}</option>`).join('')}</select></label>
        <label class="scr-inline">방향 <select id="scr-dir"><option value="desc"${state.dir === 'desc' ? ' selected' : ''}>내림차순</option><option value="asc"${state.dir === 'asc' ? ' selected' : ''}>오름차순</option></select></label>
        <span class="scr-meta" id="scr-count"></span>
      </div>
      <div class="scr-table-wrap">
        <table class="data-table scr-table">
          <thead><tr>
            <th>#</th><th>티커</th><th>회사명</th><th>섹터</th>
            <th class="num">시총</th><th class="num">현재가</th><th class="num">등락</th>
            <th class="num">P/E</th><th class="num">배당%</th><th class="num">거래량</th>
          </tr></thead>
          <tbody id="scr-tbody"></tbody>
        </table>
      </div>
      <div class="scr-pagination" id="scr-pagination"></div>
    `;

    view.querySelectorAll('.scr-tab').forEach(b => b.addEventListener('click', () => {
      state.tab = b.dataset.tab;
      view.querySelectorAll('.scr-tab').forEach(x => x.classList.toggle('active', x.dataset.tab === state.tab));
      $('scr-filters').innerHTML = filterGrid();
      bindFilterSelects();
    }));
    $('scr-reset').addEventListener('click', () => {
      state.filters = {}; state.q = ''; state.page = 1;
      $('scr-filters').innerHTML = filterGrid(); bindFilterSelects();
      $('scr-search').value = '';
      render();
    });
    $('scr-search').addEventListener('input', e => {
      clearTimeout(_searchTimer); const v = e.target.value;
      _searchTimer = setTimeout(() => { state.q = v.trim(); state.page = 1; render(); }, 200);
    });
    $('scr-sort').addEventListener('change', e => { state.sort = e.target.value; render(); });
    $('scr-dir').addEventListener('change', e => { state.dir = e.target.value; render(); });
    bindFilterSelects();
    _built = true;
  }

  function bindFilterSelects() {
    $('scr-filters').querySelectorAll('select[data-fk]').forEach(sel => {
      sel.addEventListener('change', () => {
        const k = sel.dataset.fk;
        state.filters[k] = sel.value;
        // 섹터 변경 시 산업 옵션 갱신
        if (k === 'sector') {
          state.filters.industry = '';
          const indSel = $('scr-filters').querySelector('select[data-fk="industry"]');
          if (indSel) {
            const list = uniq('in', sel.value ? (r => r.se === sel.value) : null);
            indSel.innerHTML = '<option value="">전체</option>' + list.map(s => `<option value="${s.replace(/"/g, '&quot;')}">${s}</option>`).join('');
          }
        }
        state.page = 1; render();
      });
    });
  }

  function render() {
    const list = filtered();
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    if (state.page > pages) state.page = pages;
    const start = (state.page - 1) * PER_PAGE;
    const pageRows = list.slice(start, start + PER_PAGE);

    const af = activeFilterCount();
    const ac = $('scr-active'); if (ac) ac.textContent = af ? `필터 ${af}개 적용` : '';
    $('scr-count').textContent = `${total.toLocaleString()}개 · ${state.page}/${pages}p`;

    $('scr-tbody').innerHTML = pageRows.map((r, i) => {
      const f = fund(r.s);
      const chg = r.ch == null ? '—' : `<span class="${r.ch >= 0 ? 'up' : 'down'}">${r.ch >= 0 ? '+' : ''}${r.ch.toFixed(2)}%</span>`;
      const pe = f && f.pe != null ? f.pe.toFixed(1) : '—';
      const dy = f && f.divY != null ? f.divY.toFixed(2) + '%' : '—';
      return `<tr data-sym="${r.s}">
        <td>${start + i + 1}</td>
        <td class="scr-tick">${r.s}</td>
        <td class="scr-name" title="${(r.n || '').replace(/"/g, '&quot;')}">${r.n || ''}</td>
        <td>${r.se || '—'}</td>
        <td class="num">${fmtCap(r.mc)}</td>
        <td class="num">${r.p != null ? r.p.toFixed(2) : '—'}</td>
        <td class="num">${chg}</td>
        <td class="num">${pe}</td>
        <td class="num">${dy}</td>
        <td class="num">${fmtVol(r.v)}</td>
      </tr>`;
    }).join('');
    $('scr-tbody').querySelectorAll('tr').forEach(tr => tr.addEventListener('click', () => { location.hash = `#/s/${tr.dataset.sym}`; }));

    renderPagination(pages);
  }

  function renderPagination(pages) {
    const el = $('scr-pagination');
    if (pages <= 1) { el.innerHTML = ''; return; }
    const p = state.page;
    const nums = [...new Set([1, pages, p, p - 1, p + 1, p - 2, p + 2])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
    let html = `<button class="scr-pg" data-pg="${Math.max(1, p - 1)}" ${p === 1 ? 'disabled' : ''}>‹</button>`;
    let last = 0;
    for (const n of nums) { if (n - last > 1) html += `<span class="scr-pg-gap">…</span>`; html += `<button class="scr-pg${n === p ? ' active' : ''}" data-pg="${n}">${n}</button>`; last = n; }
    html += `<button class="scr-pg" data-pg="${Math.min(pages, p + 1)}" ${p === pages ? 'disabled' : ''}>›</button>`;
    el.innerHTML = html;
    el.querySelectorAll('.scr-pg[data-pg]').forEach(b => b.addEventListener('click', () => { state.page = +b.dataset.pg; render(); window.scrollTo(0, 0); }));
  }

  function load() {
    const view = $('screener-view');
    if (!view) return;
    if (!window.SCREENER_DATA || !window.SCREENER_DATA.length) { view.innerHTML = '<p class="dash-error">스크리너 데이터를 불러올 수 없습니다.</p>'; return; }
    if (!_built) buildUI();
    render();
  }

  window.Screener = { load };
})();
