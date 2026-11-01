// ============================================
//  홈 화면 대시보드 — 지수 / Fear&Greed / 일일 경제지표
// ============================================

const $h = (id) => document.getElementById(id);

const US_INDEXES = [
  { id: 'nasdaq',  symbol: '^IXIC', name: 'NASDAQ' },
  { id: 'dow',     symbol: '^DJI',  name: 'DOW' },
  { id: 'sp500',   symbol: '^GSPC', name: 'S&P 500' },
  { id: 'russell', symbol: '^RUT',  name: 'RUSSELL 2000' },
];

const HOME_LS_PREFIX = 'home:dash:v2:'; // v2: CNN 공식 Fear & Greed 값으로 교체 (이전 캐시 무효화)
const HOME_LS_TTL = 10 * 60 * 1000;

// v1 캐시(잘못된 fg 값 포함) 일괄 삭제 — 한 번만 실행
try {
  Object.keys(localStorage)
    .filter(k => k.startsWith('home:dash:v1:'))
    .forEach(k => localStorage.removeItem(k));
} catch { /* ignore */ }

const FG_RATING_KO = {
  'extreme fear': '극단적 공포',
  'fear': '공포',
  'neutral': '중립',
  'greed': '탐욕',
  'extreme greed': '극단적 탐욕',
};

function homeLsGet(key) {
  try {
    const raw = localStorage.getItem(HOME_LS_PREFIX + key);
    if (!raw) return null;
    const { t, data } = JSON.parse(raw);
    if (Date.now() - t > HOME_LS_TTL) return null;
    return data;
  } catch { return null; }
}

function homeLsSet(key, data) {
  try {
    localStorage.setItem(HOME_LS_PREFIX + key, JSON.stringify({ t: Date.now(), data }));
  } catch { /* ignore */ }
}

function fmtIndexPrice(v) {
  if (v == null || isNaN(v)) return '—';
  return v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : v.toFixed(2);
}

function fmtSigned(v, digits = 2) {
  if (v == null || isNaN(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;
}

function fmtIndexDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fgRatingKo(rating) {
  if (!rating) return '—';
  return FG_RATING_KO[String(rating).toLowerCase()] || rating;
}

function fgColor(score) {
  if (score <= 25) return '#ef4444';
  if (score <= 45) return '#f97316';
  if (score <= 55) return '#eab308';
  if (score <= 75) return '#84cc16';
  return '#22c55e';
}

function fgLabel(score) {
  if (score <= 25) return 'Extreme Fear';
  if (score <= 45) return 'Fear';
  if (score <= 55) return 'Neutral';
  if (score <= 75) return 'Greed';
  return 'Extreme Greed';
}

// CNN 공식 Fear & Greed Index 엔드포인트 (CORS 직접 호출 불가 → 프록시 경유)
const FG_CNN_URL = 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata';
// 순서 = 신뢰도 순. cors.lol은 브라우저 UA로 CNN에 요청 → 차단 안 됨 (검증됨).
// 앞쪽 3개(cors.lol/codetabs/allorigins)는 Origin 검사가 없어 file://에서도 동작.
// 뒤쪽 2개(corsproxy.io/.org)는 Origin 요구 → file://일 땐 제외.
const FG_FILE_MODE = (typeof location !== 'undefined' && location.protocol === 'file:');
const _ALL_FG_PROXIES = [
  (url) => `https://api.cors.lol/?url=${encodeURIComponent(url)}`,
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.org/?${encodeURIComponent(url)}`,
];
const FG_PROXIES = FG_FILE_MODE ? _ALL_FG_PROXIES.slice(0, 3) : _ALL_FG_PROXIES;

// CNN 공식값 (가장 정확) — 여러 프록시 병렬 레이스
async function fetchFearGreedCNN() {
  const ctrls = FG_PROXIES.map(() => new AbortController());
  const reqs = FG_PROXIES.map((wrap, i) =>
    fetch(wrap(FG_CNN_URL), { mode: 'cors', signal: ctrls[i].signal })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => {
        let d;
        try { d = JSON.parse(t); } catch { throw new Error('Invalid JSON (proxy block)'); }
        // 응답 형식 검증 — CNN의 정확한 응답인지 확인
        if (!d?.fear_and_greed || (d.fear_and_greed.score == null)) {
          throw new Error('no score');
        }
        ctrls.forEach((c, j) => j !== i && c.abort());
        console.info('[FearGreed] CNN OK via proxy #' + i);
        return d;
      })
  );
  const json = await Promise.any(reqs);
  const fg = json.fear_and_greed;
  const score = Math.round(Number(fg.score));
  const hist = (json?.fear_and_greed_historical?.data || [])
    .map(p => ({
      date: new Date(p.x).toISOString().slice(0, 10),
      value: Number(p.y),
    }))
    .filter(p => p.date && !isNaN(p.value))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-90);
  return {
    score,
    rating: (fg.rating || fgLabel(score)).toLowerCase(),
    history: hist,
    source: 'CNN',
  };
}

// 폴백 — feargreedchart.com (CNN과 값이 다를 수 있음)
async function fetchFearGreedFallback() {
  const res = await fetch('https://feargreedchart.com/api/?action=all');
  if (!res.ok) throw new Error('Fear & Greed HTTP ' + res.status);
  const data = await res.json();
  const score = data?.score?.score;
  if (score == null) throw new Error('no score');
  const hist = (data?.recent || [])
    .map(p => ({ date: p.date, value: p.score }))
    .filter(p => p.date && p.value != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-90);
  return {
    score,
    rating: fgLabel(score).toLowerCase(),
    history: hist,
    source: 'FearGreedChart (대체)',
  };
}

async function fetchFearGreedFast() {
  // CNN 공식값 우선 — 실패 시에만 다른 소스로 폴백
  try {
    return await fetchFearGreedCNN();
  } catch (e) {
    console.warn('[FearGreed] CNN 실패, 대체 소스 시도:', e?.message || e);
    return await fetchFearGreedFallback();
  }
}

function buildIndexCard(indexDef) {
  const card = document.createElement('article');
  card.className = 'index-mini-card';
  card.id = `index-card-${indexDef.id}`;
  card.innerHTML = `
    <div class="index-mini-head">
      <div>
        <div class="index-mini-name">${indexDef.name}</div>
        <div class="index-mini-date" data-date>—</div>
      </div>
      <div class="index-mini-chg" data-chg>—</div>
    </div>
    <div class="index-mini-chart-wrap">
      <canvas id="index-chart-${indexDef.id}"></canvas>
      <div class="index-mini-price" data-price>—</div>
    </div>
  `;
  return card;
}

// 장 시작/마감 ISO 문자열 — Yahoo meta 우선, 없으면 bars 마지막 거래일 9:30~16:00 ET
function sessionRangeIso(bars, meta) {
  const tp = meta?.currentTradingPeriod?.regular;
  if (tp?.start && tp?.end) {
    const startIso = new Date(tp.start * 1000).toISOString();
    const endIso   = new Date(tp.end   * 1000).toISOString();
    // meta 세션이 bars 일자와 다른 경우(주말·휴장 등)는 fallback 사용
    if (bars.length) {
      const barDay = bars[bars.length - 1].datetime.slice(0, 10);
      if (startIso.slice(0, 10) === barDay) return { startIso, endIso };
    } else {
      return { startIso, endIso };
    }
  }
  // Fallback: bars의 마지막 거래일 9:30~16:00 ET (gmtoffset 사용)
  if (!bars.length) return {};
  const lastBar = new Date(bars[bars.length - 1].datetime);
  const offsetSec = meta?.gmtoffset ?? -18000; // 기본 EST(UTC-5); DST는 Yahoo가 제공
  const offsetMs  = offsetSec * 1000;
  const local = new Date(lastBar.getTime() + offsetMs);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const openUtc  = Date.UTC(y, m, d, 9, 30) - offsetMs;
  const closeUtc = Date.UTC(y, m, d, 16, 0) - offsetMs;
  return {
    startIso: new Date(openUtc).toISOString(),
    endIso:   new Date(closeUtc).toISOString(),
  };
}

function renderIndexCard(indexDef, data) {
  const card = $h(`index-card-${indexDef.id}`);
  if (!card || !data?.bars?.length) {
    card?.classList.add('error');
    return;
  }

  card.classList.remove('error');
  card.classList.add('has-chart');
  const { bars, prevClose, change, changePct, last, meta } = data;
  const up = change != null ? change >= 0 : true;
  const chgEl = card.querySelector('[data-chg]');
  const priceEl = card.querySelector('[data-price]');
  const dateEl = card.querySelector('[data-date]');

  dateEl.textContent = fmtIndexDate(last?.datetime);
  chgEl.textContent = change != null
    ? `${fmtSigned(change)} (${fmtSigned(changePct)}%)`
    : '—';
  chgEl.className = `index-mini-chg ${up ? 'up' : 'down'}`;
  priceEl.textContent = fmtIndexPrice(last?.close);

  const { startIso, endIso } = sessionRangeIso(bars, meta);
  ChartRenderer.intradayMini(`index-chart-${indexDef.id}`, bars, {
    prevClose,
    change,
    sessionStart: startIso,
    sessionEnd:   endIso,
  });
}

function renderFearGreedPanel(data) {
  const panel = $h('fear-greed-panel');
  if (!panel) return;

  const score = Math.round(data.score);
  const color = fgColor(score);
  const rating = fgRatingKo(data.rating || fgLabel(score).toLowerCase());
  const hist = (data.history || []).slice(-90);

  panel.innerHTML = `
    <div class="fg-main">
      <div class="fg-score-wrap">
        <div class="fg-score" style="color:${color}">${score}</div>
        <div class="fg-rating">${rating}</div>
        <div class="fg-source">${data.source} · 0=극단적 공포, 100=극단적 탐욕</div>
      </div>
      <div class="fg-gauge-wrap">
        <div class="fg-gauge-bar">
          <div class="fg-gauge-gradient"></div>
          <div class="fg-gauge-marker" style="left:${score}%"></div>
        </div>
        <div class="fg-gauge-labels">
          <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
        </div>
      </div>
    </div>
    <div class="fg-chart-wrap">
      <canvas id="fg-history-chart"></canvas>
    </div>
    <a class="fred-link fg-link" href="https://edition.cnn.com/markets/fear-and-greed" target="_blank" rel="noopener">CNN Fear & Greed Index ↗</a>
  `;

  if (hist.length) {
    ChartRenderer.render('fg-history-chart', [{
      label: 'Fear & Greed',
      data: hist,
      color,
    }], { unit: '', timeUnit: 'month' });
  }
}

function renderDailyMacroFromSeries({ spData, dxyData, y10Data }) {
  ChartRenderer.multiScale('dash-daily-macro', [
    {
      label: 'S&P 500',
      data: spData,
      color: '#ef4444',
      yAxisID: 'ySp',
      format: (v) => v.toLocaleString('en-US', { maximumFractionDigits: 0 }),
    },
    {
      label: '달러 인덱스',
      data: dxyData,
      color: '#22c55e',
      yAxisID: 'yDxy',
      format: (v) => v.toFixed(2),
    },
    {
      label: '미국채 10Y',
      data: y10Data,
      color: '#f59e0b',
      yAxisID: 'y10y',
      format: (v) => v.toFixed(2) + '%',
    },
  ], {
    axes: [
      { id: 'ySp', position: 'left', color: '#ef4444' },
      { id: 'yDxy', position: 'right', color: '#22c55e' },
      { id: 'y10y', position: 'right', color: '#f59e0b', offset: true },
    ],
  });
}

// 일일 매크로 시리즈: 모두 FRED 사용 (Yahoo 큐와 분리하여 지수 카드와 경쟁 X)
const DAILY_MACRO_SERIES = [
  { key: 'spData',  id: 'SP500'    },
  { key: 'dxyData', id: 'DTWEXBGS' },
  { key: 'y10Data', id: 'DGS10'    },
];

async function fetchDailyMacroSeries() {
  const results = await Promise.all(
    DAILY_MACRO_SERIES.map(s => FREDApi.observationsRecent(s.id, 1).catch(() => []))
  );
  const out = {};
  DAILY_MACRO_SERIES.forEach((s, i) => { out[s.key] = results[i]; });
  return out;
}

function initIndexCards() {
  const row = $h('index-ticker-row');
  if (!row || row.dataset.built === '1') return;
  row.innerHTML = '';
  US_INDEXES.forEach(def => row.appendChild(buildIndexCard(def)));
  row.dataset.built = '1';
}

function hydrateFromCache() {
  US_INDEXES.forEach(def => {
    const cached = StockSearch.intradayCached?.(def.symbol) || homeLsGet(`idx:${def.symbol}`);
    if (cached?.bars?.length) renderIndexCard(def, cached);
  });

  const fg = homeLsGet('fg');
  if (fg) renderFearGreedPanel(fg);

  const macro = homeLsGet('macro');
  if (macro) renderDailyMacroFromSeries(macro);
}

function markIndexLoaded(loaded, total, note) {
  if (!note) return;
  if (loaded >= total) {
    note.textContent = 'Yahoo Finance · 장중 5분봉 (약 15~20분 지연 가능)';
  } else {
    note.textContent = `차트 로딩 중… (${loaded}/${total})`;
  }
}

// 단일 지수 intraday fetch → 렌더 (성공/실패 모두 markOne). 항상 resolve.
function fetchIndexIntraday(def, opts, markOne) {
  return StockSearch.intraday(def.symbol, opts)
    .then(data => {
      homeLsSet(`idx:${def.symbol}`, data);
      renderIndexCard(def, data);
    })
    .catch(e => {
      console.warn(`[Index ${def.id}]`, e?.message || e);
      const card = $h(`index-card-${def.id}`);
      if (card && !card.classList.contains('has-chart')) card.classList.add('error');
    })
    .finally(() => markOne(def.id));
}

function loadIndices({ silent = false } = {}) {
  const rest = US_INDEXES.filter(d => d.id !== 'nasdaq');
  const nasdaq = US_INDEXES.find(d => d.id === 'nasdaq');
  // silent(자동 새로고침) 시에는 note를 건드리지 않아 "로딩 중…" 깜빡임 방지
  const note = silent ? null : $h('index-delay-note');
  const loadedSet = new Set();

  const markOne = (id) => {
    if (loadedSet.has(id)) return;
    loadedSet.add(id);
    markIndexLoaded(loadedSet.size, US_INDEXES.length, note);
  };

  // NASDAQ 선행: 첫 race로 프록시 winner 확보 (intraday v8 엔드포인트만 사용 —
  // 차단이 잦은 v7 quote 배치 요청은 제거해 프록시 rate-limit 경쟁을 없앰)
  if (nasdaq) fetchIndexIntraday(nasdaq, { priority: true }, markOne);

  // 나머지 3종목: winner가 잡히는 즉시(=NASDAQ 첫 응답 시점, 렌더 대기 X) 병렬 발사.
  // winner가 있으면 winnerOnly 경로로 true-parallel, timeout이면 각자 race로 자가복구.
  StockSearch.whenProxyWinner().then(() => {
    rest.forEach(def => fetchIndexIntraday(def, { parallel: true }, markOne));
  });
}

// ── 장중 자동 새로고침 — 지수 5분봉을 주기적으로 다시 받아 최신 봉 유지 ──
// (단발성 로드만 있던 기존 구조 탓에 페이지를 켜둔 채 두면 첫 로드 시점 봉에서
//  차트가 멈춰 있었음. 아래 타이머가 장중에 자동으로 다시 그려준다.)
const LIVE_REFRESH_MS = 60 * 1000; // 1분마다 점검
let _liveTimer = null;

// 마지막으로 받은 지수 데이터의 marketState로 '장 진행 중' 여부 추정.
// 데이터가 아직 없으면(=정보 부족) 일단 갱신 시도, 전부 CLOSED일 때만 중단.
function indicesMarketActive() {
  let sawState = false;
  for (const def of US_INDEXES) {
    const d = StockSearch.intradayCached?.(def.symbol);
    const st = (d?.marketState || '').toUpperCase();
    if (!st) continue;
    sawState = true;
    if (st !== 'CLOSED' && st !== 'PREPRE' && st !== 'POSTPOST') return true;
  }
  return !sawState; // marketState를 한 번도 못 봤으면 안전하게 갱신 시도
}

function liveRefreshTick() {
  if (document.hidden) return;                              // 백그라운드 탭이면 skip
  const home = $h('home-view');
  if (!home || !home.classList.contains('active')) return; // 홈 화면일 때만
  if (!indicesMarketActive()) return;                      // 장 마감이면 skip

  // 지수 intraday 캐시(메모리+LS)를 비우고 재요청 → 최신 5분봉으로 다시 그림
  StockSearch.clearIntradayCache?.(US_INDEXES.map(d => d.symbol));
  loadIndices({ silent: true });
}

function startLiveRefresh() {
  if (_liveTimer) return; // 중복 타이머 방지
  _liveTimer = setInterval(liveRefreshTick, LIVE_REFRESH_MS);
  // 탭을 다시 켜는 즉시 한 번 갱신 → 오래 켜둔 탭의 묵은 차트 바로 복구
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) liveRefreshTick();
  });
}

function loadFearGreed() {
  fetchFearGreedFast()
    .then(data => {
      // CNN 공식 값만 캐시에 보존 — fallback 값은 캐시하지 않아 다음 fetch에서 항상 CNN 재시도
      if (data?.source === 'CNN') {
        homeLsSet('fg', data);
      } else {
        // 이전 캐시(혹시 잘못된 fallback 값)를 제거하여 다음 hydrate 때 표시되지 않도록
        try { localStorage.removeItem(HOME_LS_PREFIX + 'fg'); } catch {}
      }
      renderFearGreedPanel(data);
    })
    .catch(e => {
      console.warn('[FearGreed]', e);
      const panel = $h('fear-greed-panel');
      if (panel && !homeLsGet('fg')) {
        panel.innerHTML = '<p class="dash-error">Fear & Greed Index 로드 실패</p>';
      }
    });
}

function loadDailyMacro() {
  // 캐시된 부분 데이터를 기반으로 시작 → 새 데이터 도착 시 덮어씀
  const cached = homeLsGet('macro') || {};
  const partial = {
    spData:  cached.spData  || [],
    dxyData: cached.dxyData || [],
    y10Data: cached.y10Data || [],
  };

  let arrived = 0;
  const total = DAILY_MACRO_SERIES.length;
  let renderTimer = null;
  const scheduleRender = () => {
    // 동일 tick에 여러 시리즈가 도착해도 한 번만 그림
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = null;
      renderDailyMacroFromSeries(partial);
    }, 0);
  };

  DAILY_MACRO_SERIES.forEach(s => {
    FREDApi.observationsRecent(s.id, 1)
      .then(data => {
        partial[s.key] = data;
        scheduleRender();
      })
      .catch(e => console.warn('[DailyMacro]', s.id, e))
      .finally(() => {
        if (++arrived === total) homeLsSet('macro', partial);
      });
  });
}

function loadHomeDashboard() {
  const home = $h('home-view');
  if (!home || home.dataset.dashLoaded === '1') return;

  home.dataset.dashLoaded = '1';
  initIndexCards();
  hydrateFromCache();

  // 섹션별 독립 로드 — 완료를 기다리지 않음
  // (loadIndices가 NASDAQ 선행으로 winner 확보 → 나머지 병렬, 별도 prefetch 불필요)
  loadIndices();
  loadFearGreed();
  loadDailyMacro();
  if (typeof EconCalendar  !== 'undefined') void EconCalendar.load();
  if (typeof Watchlist     !== 'undefined') Watchlist.load();
  if (typeof SectorHeatmap !== 'undefined') SectorHeatmap.load();
  if (typeof EarningsWeek  !== 'undefined') EarningsWeek.load();

  startLiveRefresh(); // 장중 지수 차트 자동 갱신 시작
}

// 강제 새로고침: 모든 동적 캐시를 비우고 최신 데이터를 다시 가져옴
function refreshHomeDashboard() {
  const home = $h('home-view');
  if (!home) return;

  // 1) 동적 데이터 캐시 무효화 (메모리 + localStorage)
  StockSearch.clearIntradayCache?.(US_INDEXES.map(d => d.symbol));
  FREDApi.clearSeriesCache?.(DAILY_MACRO_SERIES.map(s => s.id));
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith(HOME_LS_PREFIX))  // idx / fg / macro
      .forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }

  // 2) 지수 카드를 로딩 상태로 초기화 (이전 차트 잔상 제거)
  US_INDEXES.forEach(def => {
    const card = $h(`index-card-${def.id}`);
    if (card) card.classList.remove('has-chart', 'error');
  });
  const note = $h('index-delay-note');
  if (note) note.textContent = '데이터 로딩 중…';

  // 3) dashLoaded 해제 후 재실행 → 캐시가 비어있으므로 전부 fresh fetch
  delete home.dataset.dashLoaded;
  loadHomeDashboard();

  // 4) 자체 캐시를 가진 신규 섹션은 force=true로 강제 갱신
  if (typeof SectorHeatmap !== 'undefined') SectorHeatmap.load(true);
  if (typeof EarningsWeek  !== 'undefined') EarningsWeek.load(true);
}

window.HomeDashboard = {
  load: loadHomeDashboard,
  refresh: refreshHomeDashboard,
  reset() {
    const home = $h('home-view');
    if (home) delete home.dataset.dashLoaded;
  },
};
