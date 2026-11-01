// ============================================
//  Main: 전역 상태, DOM 헬퍼, 라우팅, 메뉴, 홈, 초기화
//  각 뷰는 별도 파일:
//    - indicator-view.js → IndicatorView
//    - stock-view.js     → StockView
//    - search-autocomplete.js → SearchAutoComplete
//    - settings-modal.js → SettingsModal
// ============================================

const STATE = {
  view: 'home',           // 'home' | 'indicator' | 'stock'
  currentItem: null,      // 현재 인디케이터 정의
  currentObs: null,       // 현재 인디케이터 원본 관측치
  currentRange: '5Y',
  stockSymbol: null,
  stockRange: '1y',
  recessions: null,
};

// ---------- DOM 헬퍼 (전 모듈 공용) ----------
function $(id) { return document.getElementById(id); }

function show(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  $(id).classList.add('active');
}

function showLoading(on) { $('loading').classList.toggle('hidden', !on); }

let toastTimer;
function toast(msg, kind) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (kind ? ' ' + kind : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3000);
}

// ---------- 텍스트 유틸 (indicator-view 등에서 사용) ----------
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function linkifyText(text) {
  const escaped = escapeHtml(String(text));
  return escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" target="_blank" rel="noopener">$1</a>'
  );
}

// ---------- 메뉴 빌드 (포털 드롭다운) ----------
let _portal = null;
let _hideTimer = null;

function _cancelHide() {
  clearTimeout(_hideTimer);
  _hideTimer = null;
}

function _scheduleHide(delay = 200) {
  // 항상 기존 타이머를 먼저 취소한 뒤 새 타이머 등록
  _cancelHide();
  _hideTimer = setTimeout(() => _portal && _portal.classList.remove('visible'), delay);
}

function _showPortal(cat, navItem) {
  _cancelHide();

  // 내용 채우기 (링크 href로 자연스럽게 이동 → click 핸들러는 포털 닫기만)
  _portal.innerHTML = '';
  cat.items.forEach(item => {
    const a = document.createElement('a');
    a.href = `#/i/${item.id}`;
    a.innerHTML = `<span>${item.name}</span><span class="sub-id">${item.id}</span>`;
    a.addEventListener('click', () => {
      _portal.classList.remove('visible');
    });
    _portal.appendChild(a);
  });

  // 위치 계산 (fixed → viewport 기준)
  const rect = navItem.getBoundingClientRect();
  _portal.style.left = rect.left + 'px';
  _portal.style.top  = rect.bottom + 'px';

  _portal.classList.add('visible');

  // 렌더 후 viewport 넘침 보정
  requestAnimationFrame(() => {
    if (!_portal) return;
    const pr = _portal.getBoundingClientRect();
    if (pr.right > window.innerWidth - 8)
      _portal.style.left = Math.max(8, window.innerWidth - pr.width - 8) + 'px';
    if (pr.bottom > window.innerHeight - 8)
      _portal.style.top  = Math.max(8, rect.top - pr.height) + 'px';
  });
}

function buildNav() {
  const nav = $('main-nav');
  nav.innerHTML = '';

  // ── 포털: body 직하에 하나만 생성 (재호출 시 재사용) ──
  if (!_portal) {
    _portal = document.createElement('div');
    _portal.id = 'nav-portal';
    document.body.appendChild(_portal);

    // 포털 이벤트는 최초 1회만 바인딩
    _portal.addEventListener('mouseenter', _cancelHide);
    _portal.addEventListener('mouseleave', (e) => {
      // 포털에서 nav 아이템으로 이동하는 경우 숨기지 않음
      if (nav.contains(e.relatedTarget)) return;
      _scheduleHide();
    });
  }

  // nav 아이템 생성
  MACRO_CATEGORIES.forEach(cat => {
    const li = document.createElement('div');
    li.className = 'nav-item';
    li.dataset.catId = cat.id;

    const label = document.createElement('span');
    label.className = 'nav-label';
    label.textContent = cat.name;
    li.appendChild(label);

    li.addEventListener('mouseenter', () => _showPortal(cat, li));
    li.addEventListener('mouseleave', (e) => {
      if (_portal.contains(e.relatedTarget) || nav.contains(e.relatedTarget)) return;
      _scheduleHide();
    });

    nav.appendChild(li);
  });

  // nav 전체 이탈 시 (포털로 가는 경우 제외)
  nav.addEventListener('mouseleave', (e) => {
    if (_portal.contains(e.relatedTarget)) return;
    _scheduleHide();
  });
}

// ---------- 라우팅 ----------
function parseHash() {
  const h = location.hash || '';
  if (h === '#/screener') return { type: 'screener' };
  if (h.startsWith('#/i/')) return { type: 'i', id: h.slice(4) };
  if (h.startsWith('#/s/')) return { type: 's', id: h.slice(4) };
  return { type: 'home' };
}

window.addEventListener('hashchange', handleRoute);
function handleRoute() {
  const r = parseHash();
  if (r.type === 'screener') {
    showScreener();
  } else if (r.type === 'i') {
    const item = ITEM_INDEX.get(r.id);
    if (item) IndicatorView.load(item);
    else { toast('지표를 찾을 수 없습니다: ' + r.id, 'error'); navigateHome(); }
  } else if (r.type === 's') {
    StockView.load(r.id);
  } else {
    showHome();
  }
}

function showScreener() {
  STATE.view = 'screener';
  clearNavActive();
  show('screener-view');
  if (typeof Screener !== 'undefined') Screener.load();
}

function navigateToIndicator(id) {
  location.hash = `#/i/${id}`;
}
function navigateToStock(sym) {
  location.hash = `#/s/${sym.toUpperCase()}`;
}
function navigateHome() {
  location.hash = '';
  showHome();
}

function clearNavActive() {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
}

// ---------- 홈 ----------
async function showHome() {
  STATE.view = 'home';
  clearNavActive();
  show('home-view');
  // 대시보드 우선·병렬 로드 (quick cards가 홈 차트를 막지 않음)
  void renderHomeDashboards();
  void renderQuickCards();
  // 관심종목은 매번 갱신 (다른 페이지에서 추가/삭제된 내용 반영 — dashLoaded 가드 우회)
  if (typeof Watchlist !== 'undefined') Watchlist.load();
}

const QUICK_INDICATORS = [
  { id: 'GDPC1',        label: '실질 GDP',              unit: '$B' },
  { id: 'DFEDTARU',     label: '기준 금리 상단',         unit: '%' },
  { id: 'UNRATE',       label: '실업률',                unit: '%' },
  { id: 'PAYEMS',       label: '비농업 고용 (NFP)',      unit: 'K' },
  { id: 'ICSA',         label: '신규 실업수당 청구',      unit: 'K' },
  { id: 'CPIAUCSL_YOY', label: 'CPI YoY',              unit: '%' },
  { id: 'PCEPILFE_YOY', label: 'Core PCE YoY',         unit: '%' },
  { id: 'PPIACO',       label: 'PPI',                  unit: 'Index' },
  { id: 'RSAFS',        label: '소매판매',               unit: '$M' },
  { id: 'UMCSENT',      label: '소비자심리 (미시간대)',    unit: 'Index' },
  { id: 'WALCL',        label: '연준 자산규모',           unit: '$M' },
  { id: 'WDTGAL',       label: 'TGA',                  unit: '$M' },
  { id: 'MTSDS133FMS',  label: '연방 재정수지 (월별)',    unit: '$M' },
  { id: 'IEABC',        label: '경상수지',               unit: '$M' },
];

// 동시 실행 제한 풀 (프록시 rate-limit 방지)
async function runPool(items, worker, concurrency = 4) {
  let i = 0;
  const next = async () => {
    while (i < items.length) {
      const idx = i++;
      await worker(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
}

async function renderQuickCards() {
  const grid = $('quick-grid');
  if (grid.dataset.loaded === '1') return;
  grid.innerHTML = '';
  grid.dataset.loaded = '1';

  // 카드 DOM 먼저 생성
  const tasks = QUICK_INDICATORS.map(q => {
    const el = document.createElement('div');
    el.className = 'q-card';
    el.innerHTML = `
      <div class="q-label">${q.label}</div>
      <div class="q-value" data-v>—</div>
      <div class="q-change" data-c></div>
      <div class="q-date" data-d></div>
    `;
    el.addEventListener('click', () => navigateToIndicator(q.id));
    grid.appendChild(el);
    return { q, el };
  });

  // FRED 요청을 동시 4개로 제한 + 실패 시 1회 재시도 (rate-limit 회복)
  const fetchOne = async ({ q, el }) => {
    const item = ITEM_INDEX.get(q.id);
    const get = () => item ? FREDApi.getSeries(item) : FREDApi.observations(q.id);
    let obs = null;
    try {
      obs = await get();
    } catch {
      await new Promise(r => setTimeout(r, 900));
      try { obs = await get(); } catch { obs = null; }
    }
    if (!obs) { el.querySelector('[data-v]').textContent = '로드 실패'; return; }
    if (!obs.length) return;
    const stats = ChartRenderer.computeStats(obs);
    el.querySelector('[data-v]').textContent = ChartRenderer.fmtValue(stats.latest.value, q.unit);
    const c = el.querySelector('[data-c]');
    if (stats.yoyPct != null) {
      const up = stats.yoyPct >= 0;
      c.textContent = `YoY ${up ? '+' : ''}${stats.yoyPct.toFixed(2)}%`;
      c.classList.add(up ? 'up' : 'down');
    }
    el.querySelector('[data-d]').textContent = stats.latest.date;
  };

  void runPool(tasks, fetchOne, 4);
}

function renderHomeDashboards() {
  if (typeof HomeDashboard !== 'undefined') {
    HomeDashboard.load();
  }
}

// quick 카드가 실제로 가져오는 FRED 시리즈 id 집합 (계산 시리즈는 base/원천 id)
function quickCardSeriesIds() {
  const ids = new Set();
  QUICK_INDICATORS.forEach(q => {
    const item = ITEM_INDEX.get(q.id);
    if (item?.compute === 'yoy' && item.base) ids.add(item.base);
    else if (item?.compute === 'gdpGap') { ids.add('GDPC1'); ids.add('GDPPOT'); }
    else ids.add(q.id);
  });
  return [...ids];
}

// 홈 전체 강제 새로고침: quick 카드 + 대시보드(지수·F&G·매크로·캘린더)
function refreshHome() {
  FREDApi.clearSeriesCache(quickCardSeriesIds());
  const grid = $('quick-grid');
  if (grid) delete grid.dataset.loaded;
  renderQuickCards();
  HomeDashboard.refresh();
}

// 현재 보고 있는 뷰의 데이터를 캐시 우회하여 최신으로 다시 로드
function refreshCurrentView(btn) {
  // 회전 애니메이션 + 중복 클릭 방지 (짧게 비활성화)
  if (btn) {
    btn.classList.add('spinning');
    btn.disabled = true;
    setTimeout(() => { btn.classList.remove('spinning'); btn.disabled = false; }, 1000);
  }

  if (STATE.view === 'home') {
    refreshHome();
  } else if (STATE.view === 'indicator' && STATE.currentItem) {
    const it = STATE.currentItem;
    const ids = it.compute === 'yoy' ? [it.base]
              : it.compute === 'gdpGap' ? ['GDPC1', 'GDPPOT']
              : [it.id];
    FREDApi.clearSeriesCache(ids);
    IndicatorView.load(it);
  } else if (STATE.view === 'stock' && STATE.stockSymbol) {
    StockSearch.clearChartCache([STATE.stockSymbol]);
    StockSearch.clearIntradayCache([STATE.stockSymbol]);
    StockView.invalidateFundamentals();
    StockView.load(STATE.stockSymbol);
  }
  toast('최신 데이터 불러오는 중…');
}

// ---------- 이벤트 바인딩 (얇게 — 각 뷰 API로 위임) ----------
function bindEvents() {
  // 인디케이터 range
  $('range-group').addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    document.querySelectorAll('#range-group button').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    STATE.currentRange = e.target.dataset.range;
    IndicatorView.renderChart();
  });

  ['opt-recession', 'opt-log', 'opt-yoy'].forEach(id => {
    $(id).addEventListener('change', () => IndicatorView.renderChart());
  });

  // 종목 range
  $('stk-range-group').addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    document.querySelectorAll('#stk-range-group button').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    STATE.stockRange = e.target.dataset.range;
    if (STATE.stockSymbol) StockView.load(STATE.stockSymbol);
  });

  // 종목 기술적 지표 토글 (SMA/거래량) — 재요청 없이 차트만 재렌더
  ['opt-sma20', 'opt-sma50', 'opt-sma200', 'opt-volume'].forEach(id => {
    $(id)?.addEventListener('change', () => StockView.renderChart());
  });

  // 인디케이터 비교 컨트롤
  IndicatorView.initCompare();
  $('compare-input')?.addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v) IndicatorView.setCompare(v);
  });
  $('compare-clear')?.addEventListener('click', () => IndicatorView.clearCompare());

  // 종목 검색
  const doSearch = () => {
    const v = $('stock-input').value.trim();
    if (!v) return;
    navigateToStock(v);
  };
  $('stock-search-btn').addEventListener('click', doSearch);
  SearchAutoComplete.init(doSearch);

  // 헤더 brand 클릭 → 홈
  document.querySelector('.brand').addEventListener('click', () => navigateHome());
  document.querySelector('.brand').style.cursor = 'pointer';

  // 설정 모달
  SettingsModal.init();

  // 새로고침 (현재 뷰 데이터를 캐시 우회하여 최신화)
  $('refresh-btn').addEventListener('click', (e) => refreshCurrentView(e.currentTarget));

  // 다크모드 토글
  $('theme-toggle').addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    // 차트 다시 그리기 (테마 적용)
    if (STATE.view === 'indicator') IndicatorView.renderChart();
    else if (STATE.view === 'stock' && STATE.stockSymbol) StockView.load(STATE.stockSymbol);
    else if (STATE.view === 'home') {
      HomeDashboard.reset();
      renderHomeDashboards();
    }
  });
}

// ---------- 내비게이션 화살표 ----------
function initNavArrows() {
  const nav     = $('main-nav');
  const wrapper = nav.closest('.nav-wrapper');
  const btnL    = $('nav-arrow-left');
  const btnR    = $('nav-arrow-right');
  const STEP    = 240;

  function updateArrows() {
    const sl    = nav.scrollLeft;
    const max   = nav.scrollWidth - nav.clientWidth;
    const atStart = sl <= 2;
    const atEnd   = max <= 0 || sl >= max - 2;
    btnL.classList.toggle('hidden', atStart);
    btnR.classList.toggle('hidden', atEnd);
    wrapper.classList.toggle('at-start', atStart);
    wrapper.classList.toggle('at-end', atEnd);
  }

  // setTimeout 기반 easing 애니메이션 (rAF 미지원 환경 호환)
  let animTimer = null;
  function animateScroll(delta) {
    if (animTimer) { clearTimeout(animTimer); animTimer = null; }
    const start     = nav.scrollLeft;
    const maxScroll = nav.scrollWidth - nav.clientWidth;
    const target    = Math.max(0, Math.min(maxScroll, start + delta));
    if (target === start) return;
    const diff   = target - start;
    const FRAMES = 20;           // ~320ms at 16ms/frame
    let frame = 0;

    function step() {
      frame++;
      const t    = Math.min(frame / FRAMES, 1);
      const ease = 1 - Math.pow(1 - t, 3); // ease-out cubic
      nav.scrollLeft = start + diff * ease;
      updateArrows();
      if (frame < FRAMES) animTimer = setTimeout(step, 16);
      else animTimer = null;
    }
    animTimer = setTimeout(step, 16);
  }

  btnL.addEventListener('click', () => animateScroll(-STEP));
  btnR.addEventListener('click', () => animateScroll( STEP));

  // scroll 이벤트도 보조로 유지 (마우스 휠·터치 스크롤 대응)
  nav.addEventListener('scroll', updateArrows, { passive: true });

  // ResizeObserver: 창 크기 변경 시 재계산
  new ResizeObserver(updateArrows).observe(nav);

  // 초기 상태: 레이아웃 확정 후 여러 시점에 실행
  updateArrows();
  setTimeout(updateArrows, 50);
  setTimeout(updateArrows, 200);
}

// ---------- 초기화 ----------
function init() {
  // 테마 복원
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) document.documentElement.dataset.theme = savedTheme;

  // 홈 대시보드 데이터 fetch 선시작 (네비·라우팅과 병렬)
  const r = parseHash();
  if (r.type === 'home' && typeof HomeDashboard !== 'undefined') {
    HomeDashboard.load();
  }

  buildNav();
  bindEvents();
  initNavArrows();
  handleRoute();
}

document.addEventListener('DOMContentLoaded', init);
