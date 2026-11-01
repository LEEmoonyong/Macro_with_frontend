// ============================================
//  이번 주 실적 발표 (Finnhub /calendar/earnings)
//  시가총액 순 정렬 (profile2.marketCapitalization, 7일 캐시)
//  사용: EarningsWeek.load(force)
// ============================================

(function () {
  const $ = (id) => document.getElementById(id);

  const LS_KEY = 'home:earnings:v1';
  const LS_TTL = 60 * 60 * 1000;
  const MCAP_KEY = 'mcap:v1';                 // { SYM: { t, v(백만$) } }
  const MCAP_TTL = 7 * 24 * 60 * 60 * 1000;   // 시총은 천천히 변함 → 7일
  const DISPLAY_PER_DAY = 14;                 // 컬럼당 표시 개수 (스크롤 가능)
  const CANDIDATE_PER_DAY = 14;              // 시총 조회 후보 (매출추정 상위)
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  let _list = [];   // 전체 실적 리스트
  let _caps = {};   // SYM → 시총(백만$)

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

  // ── 시가총액 캐시 ──
  function mcapStore() { try { return JSON.parse(localStorage.getItem(MCAP_KEY)) || {}; } catch { return {}; } }
  function mcapSave(store) { try { localStorage.setItem(MCAP_KEY, JSON.stringify(store)); } catch {} }
  function readCachedCaps(symbols) {
    const store = mcapStore(); const now = Date.now(); const out = {};
    symbols.forEach(s => { const e = store[s]; if (e && now - e.t < MCAP_TTL) out[s] = e.v; });
    return out;
  }

  // 후보 심볼의 시총을 동시성 제한으로 fetch (캐시 우선)
  async function fetchMarketCaps(symbols) {
    const store = mcapStore();
    const now = Date.now();
    const need = symbols.filter(s => { const e = store[s]; return !(e && now - e.t < MCAP_TTL); }).slice(0, 70);

    let i = 0;
    let rateLimited = false;
    async function worker() {
      while (i < need.length && !rateLimited) {
        const s = need[i++];
        try {
          const p = await Finnhub.profile(s);
          store[s] = { t: now, v: (p && typeof p.marketCapitalization === 'number') ? p.marketCapitalization : null };
        } catch (e) {
          if (e?.message === 'RATE_LIMIT') { rateLimited = true; break; }
          store[s] = { t: now, v: null };
        }
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    mcapSave(store);
    return readCachedCaps(symbols);
  }

  // 로컬 날짜 기준 YYYY-MM-DD (toISOString은 UTC라 KST 새벽엔 하루 밀려 금요일이 누락됨)
  function iso(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // 이번 주(월~금) 범위
  function weekRange() {
    const now = new Date();
    const day = now.getDay(); // 0=일
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const mon = new Date(now); mon.setDate(now.getDate() + mondayOffset);
    const fri = new Date(mon); fri.setDate(mon.getDate() + 4);
    return { from: iso(mon), to: iso(fri) };
  }

  function hourLabel(hour) {
    if (hour === 'bmo') return '장전';
    if (hour === 'amc') return '장후';
    if (hour === 'dmh') return '장중';
    return '';
  }

  function fmtEps(v) {
    if (v == null) return '—';
    return (v >= 0 ? '$' : '-$') + Math.abs(v).toFixed(2);
  }

  // 시총(백만$) 포맷
  function fmtMcap(m) {
    if (m == null || isNaN(m)) return '';
    if (m >= 1e6) return '$' + (m / 1e6).toFixed(2) + 'T';
    if (m >= 1e3) return '$' + (m / 1e3).toFixed(1) + 'B';
    if (m >= 1)   return '$' + Math.round(m) + 'M';
    return '';
  }

  function symbolsOf(list) { return [...new Set(list.map(e => e.symbol))]; }

  // 일별 매출추정 상위 N개 심볼 → 시총 조회 후보 (조회 비용 제한)
  function candidateSymbols(list) {
    const byDate = {};
    list.forEach(e => { (byDate[e.date] ||= []).push(e); });
    const set = new Set();
    Object.values(byDate).forEach(arr => {
      arr.slice().sort((a, b) => (b.revEst ?? -1) - (a.revEst ?? -1))
        .slice(0, CANDIDATE_PER_DAY).forEach(e => set.add(e.symbol));
    });
    return [...set];
  }

  function capOf(sym) {
    const v = _caps[sym];
    return (typeof v === 'number') ? v : null;
  }
  // 정렬 키: 시총 우선, 없으면 매출추정(백만 환산) 근사, 그래도 없으면 최하
  function sortVal(e) {
    const c = capOf(e.symbol);
    if (c != null) return c;
    return e.revEst != null ? e.revEst / 1e6 : -1;
  }

  async function fetchEarnings() {
    const { from, to } = weekRange();
    const data = await Finnhub.earningsCalendar(from, to);
    return (data?.earningsCalendar || [])
      .filter(e => e.symbol)
      .map(e => ({
        symbol: e.symbol,
        date: e.date,
        hour: e.hour,
        epsEst: e.epsEstimate,
        epsAct: e.epsActual,
        revEst: e.revenueEstimate,
      }));
  }

  function render() {
    const wrap = $('earnings-week-wrap');
    if (!wrap) return;
    if (!_list.length) {
      wrap.innerHTML = '<p class="dash-note">이번 주 예정된 주요 실적 발표가 없습니다.</p>';
      return;
    }

    const byDate = {};
    _list.forEach(e => { (byDate[e.date] ||= []).push(e); });

    const cols = Object.keys(byDate).sort().map(date => {
      const d = new Date(date + 'T00:00:00');
      const head = `${parseInt(date.slice(5, 7), 10)}/${parseInt(date.slice(8, 10), 10)} (${WEEKDAYS[d.getDay()]})`;
      const shown = byDate[date].slice().sort((a, b) => sortVal(b) - sortVal(a)).slice(0, DISPLAY_PER_DAY);
      const items = shown.map(e => {
        const cap = capOf(e.symbol);
        return `
        <a class="earn-item" href="#/s/${e.symbol}">
          <span class="earn-left">
            <span class="earn-sym">${e.symbol}</span>
            ${cap != null ? `<span class="earn-mcap">${fmtMcap(cap)}</span>` : ''}
          </span>
          <span class="earn-meta">
            ${e.hour ? `<span class="earn-hour">${hourLabel(e.hour)}</span>` : ''}
            ${e.epsEst != null ? `<span class="earn-eps">EPS ${fmtEps(e.epsEst)}</span>` : ''}
          </span>
        </a>`;
      }).join('');
      return `
        <div class="earn-col">
          <div class="earn-col-head">${head} <span class="earn-count">${byDate[date].length}</span></div>
          <div class="earn-col-body">${items}</div>
        </div>
      `;
    }).join('');

    wrap.innerHTML = `<div class="earn-cols">${cols}</div>`;
  }

  function load(force) {
    const wrap = $('earnings-week-wrap');
    if (!wrap) return;
    if (force) { try { localStorage.removeItem(LS_KEY); } catch {} }

    const cached = !force && lsGet();
    if (cached) {
      _list = cached;
      _caps = readCachedCaps(symbolsOf(cached)); // 캐시된 시총 즉시 반영
      render();
    }

    if (!Finnhub.hasKey()) {
      if (!cached) wrap.innerHTML = '<p class="dash-note">Finnhub 키가 필요합니다 (설정에서 입력).</p>';
      return;
    }

    fetchEarnings()
      .then(async (list) => {
        _list = list;
        lsSet(list);
        _caps = readCachedCaps(symbolsOf(list));
        render(); // phase 1: 캐시 시총 + 매출추정 순

        // phase 2: 후보 심볼 시총 조회 후 재정렬
        const fresh = await fetchMarketCaps(candidateSymbols(list));
        _caps = { ...readCachedCaps(symbolsOf(list)), ...fresh };
        render();
      })
      .catch(e => {
        console.warn('[EarningsWeek]', e);
        if (!cached) wrap.innerHTML = '<p class="dash-error">실적 캘린더 로드 실패</p>';
      });
  }

  window.EarningsWeek = { load };
})();
