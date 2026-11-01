// ============================================
//  관심종목 (Watchlist) — localStorage 기반
//  홈 미니카드 그리드 + 종목 페이지 ⭐ 토글
//  사용: Watchlist.load() / toggle(sym) / has(sym) / renderStar(sym)
// ============================================

(function () {
  const $ = (id) => document.getElementById(id);
  const LS_KEY = 'watchlist:v1';

  function getList() {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; }
    catch { return []; }
  }
  function setList(arr) {
    try { localStorage.setItem(LS_KEY, JSON.stringify([...new Set(arr)])); } catch {}
  }
  function has(sym) { return getList().includes(sym.toUpperCase()); }

  function toggle(sym) {
    sym = sym.toUpperCase();
    const list = getList();
    const i = list.indexOf(sym);
    if (i >= 0) list.splice(i, 1);
    else list.unshift(sym);
    setList(list);
    return list.includes(sym);
  }

  // ── 숫자 포맷 ──
  function fmtPrice(v) {
    if (v == null || isNaN(v)) return '—';
    return v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v.toFixed(2);
  }
  function fmtSigned(v, d = 2) {
    if (v == null || isNaN(v)) return '—';
    return `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
  }

  // ── 홈 미니카드 ──
  function buildCard(sym) {
    const card = document.createElement('article');
    card.className = 'index-mini-card watch-mini-card';
    card.id = `watch-card-${sym}`;
    card.innerHTML = `
      <div class="index-mini-head">
        <div>
          <div class="index-mini-name">${sym}</div>
          <div class="index-mini-date" data-date>—</div>
        </div>
        <button class="watch-remove" title="관심종목 제거" aria-label="제거">✕</button>
      </div>
      <div class="index-mini-chart-wrap">
        <canvas id="watch-chart-${sym}"></canvas>
        <div class="index-mini-price" data-price>—</div>
      </div>
      <div class="index-mini-chg" data-chg>—</div>
    `;
    card.querySelector('.watch-remove').addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      toggle(sym);
      load();                       // 그리드 갱신
      if (window.StockView && STATE.view === 'stock') renderStar(STATE.stockSymbol);
    });
    // 카드 본문 클릭 → 종목 이동
    card.addEventListener('click', () => { location.hash = `#/s/${sym}`; });
    card.style.cursor = 'pointer';
    return card;
  }

  function renderCard(sym, data) {
    const card = $(`watch-card-${sym}`);
    if (!card || !data?.bars?.length) { card?.classList.add('error'); return; }
    card.classList.remove('error');
    card.classList.add('has-chart');
    const { bars, prevClose, change, changePct, last } = data;
    const up = change != null ? change >= 0 : true;
    card.querySelector('[data-price]').textContent = fmtPrice(last?.close);
    const chgEl = card.querySelector('[data-chg]');
    chgEl.textContent = change != null ? `${fmtSigned(change)} (${fmtSigned(changePct)}%)` : '—';
    chgEl.className = `index-mini-chg ${up ? 'up' : 'down'}`;
    ChartRenderer.intradayMini(`watch-chart-${sym}`, bars, { prevClose, change });
  }

  function load() {
    const section = $('watchlist-section');
    const grid = $('watchlist-grid');
    if (!section || !grid) return;

    const list = getList();
    if (!list.length) {
      section.style.display = 'none';
      return;
    }
    section.style.display = '';
    grid.innerHTML = '';
    list.forEach(sym => grid.appendChild(buildCard(sym)));

    // 데이터 로드 (winner 인프라 재사용 — 병렬)
    const fire = (sym, opts) => StockSearch.intraday(sym, opts)
      .then(d => renderCard(sym, d))
      .catch(() => $(`watch-card-${sym}`)?.classList.add('error'));

    if (StockSearch.hasProxyWinner?.()) {
      list.forEach(sym => fire(sym, { parallel: true }));
    } else {
      fire(list[0], { priority: true }).finally(() => {
        list.slice(1).forEach(sym => fire(sym, { parallel: true }));
      });
    }
  }

  // ── 종목 페이지 ⭐ 버튼 ──
  function renderStar(sym) {
    const btn = $('stk-watch-btn');
    if (!btn || !sym) return;
    const on = has(sym);
    btn.textContent = on ? '★ 관심' : '☆ 관심';
    btn.classList.toggle('active', on);
    btn.onclick = () => {
      toggle(sym);
      renderStar(sym);
      load(); // 홈 그리드도 최신화 (다음 방문 시 반영)
      if (window.toast) toast(has(sym) ? '관심종목 추가됨' : '관심종목 제거됨');
    };
  }

  window.Watchlist = { load, toggle, has, renderStar, getList };
})();
