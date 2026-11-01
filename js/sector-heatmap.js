// ============================================
//  S&P 500 섹터 히트맵 (11개 SPDR 섹터 ETF, 1일 등락률)
//  사용: SectorHeatmap.load(force)
// ============================================

(function () {
  const $ = (id) => document.getElementById(id);

  const SECTORS = [
    { sym: 'XLK',  name: '기술' },
    { sym: 'XLF',  name: '금융' },
    { sym: 'XLV',  name: '헬스케어' },
    { sym: 'XLY',  name: '경기소비재' },
    { sym: 'XLP',  name: '필수소비재' },
    { sym: 'XLE',  name: '에너지' },
    { sym: 'XLI',  name: '산업재' },
    { sym: 'XLB',  name: '소재' },
    { sym: 'XLU',  name: '유틸리티' },
    { sym: 'XLRE', name: '부동산' },
    { sym: 'XLC',  name: '커뮤니케이션' },
  ];

  const LS_KEY = 'home:sectors:v1';
  const LS_TTL = 5 * 60 * 1000;

  function lsGet() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const { t, data } = JSON.parse(raw);
      if (Date.now() - t > LS_TTL) return null;
      return data;
    } catch { return null; }
  }
  function lsSet(data) {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ t: Date.now(), data })); } catch {}
  }

  // 등락률 → 배경색 (빨강=하락, 초록=상승)
  function heatColor(pct) {
    if (pct == null || isNaN(pct)) return 'var(--bg-elev-2)';
    const clamped = Math.max(-3, Math.min(3, pct));
    const intensity = Math.min(0.85, 0.18 + Math.abs(clamped) / 3 * 0.67);
    return clamped >= 0
      ? `rgba(34,197,94,${intensity.toFixed(2)})`
      : `rgba(239,68,68,${intensity.toFixed(2)})`;
  }

  function buildGrid() {
    const wrap = $('sector-heatmap-wrap');
    if (!wrap || wrap.dataset.built === '1') return;
    wrap.innerHTML = SECTORS.map(s => `
      <a class="sector-cell" id="sector-${s.sym}" href="#/s/${s.sym}">
        <div class="sector-name">${s.name}</div>
        <div class="sector-sym">${s.sym}</div>
        <div class="sector-chg" data-chg>—</div>
      </a>
    `).join('');
    wrap.dataset.built = '1';
  }

  function renderCell(sym, pct) {
    const cell = $(`sector-${sym}`);
    if (!cell) return;
    const chg = cell.querySelector('[data-chg]');
    cell.style.background = heatColor(pct);
    chg.textContent = pct == null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`;
    cell.classList.toggle('up', pct >= 0);
    cell.classList.toggle('down', pct < 0);
  }

  function hydrate() {
    const cached = lsGet();
    if (cached) Object.entries(cached).forEach(([sym, pct]) => renderCell(sym, pct));
  }

  // 동시 실행 제한 풀
  async function runPool(items, worker, concurrency) {
    let i = 0;
    const next = async () => {
      while (i < items.length) { const idx = i++; await worker(items[idx]); }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
  }

  function load(force) {
    const wrap = $('sector-heatmap-wrap');
    if (!wrap) return;
    buildGrid();
    if (force) { try { localStorage.removeItem(LS_KEY); } catch {} }
    else hydrate();

    const result = {};
    const fetchOne = (s) =>
      StockSearch.intraday(s.sym, { parallel: true })
        .then(d => { result[s.sym] = d.changePct; renderCell(s.sym, d.changePct); lsSet(result); })
        .catch(() => renderCell(s.sym, null));

    // 지수(4개)가 winner를 확보하도록 살짝 늦춰 시작 + 동시 4개로 제한
    // → 11개를 한꺼번에 쏘지 않아 프록시 rate-limit 회피
    const start = () => runPool(SECTORS, fetchOne, 4);

    if (StockSearch.hasProxyWinner?.()) {
      setTimeout(start, 300);
    } else if (StockSearch.whenProxyWinner) {
      // 지수 로딩이 winner를 잡을 때까지 대기 후 시작 (최대 8초)
      StockSearch.whenProxyWinner().then(() => setTimeout(start, 200));
    } else {
      setTimeout(start, 600);
    }
  }

  window.SectorHeatmap = { load };
})();
