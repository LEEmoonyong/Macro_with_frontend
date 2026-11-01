// ============================================
//  경제 지표 발표 캘린더 (FRED 발표 일정 — 주요 미국 지표)
// ============================================

const ECON_CAL_CACHE = new Map(); // 'YYYY-MM' → events[]
const ECON_CAL_TTL = 30 * 60 * 1000;

const IMPACT_KO = { high: '높음', medium: '중간', low: '낮음' };
const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

let _viewYear;
let _viewMonth; // 0-based
let _tooltipEl = null;
let _loaded = false;
let _hideTooltipTimer = null;
let _tooltipHovering = false;
let _tooltipBound = false;
let _activeTip = null; // {anchor, dateKey, events} — 현재 표시 중인 툴팁 (보강 후 재렌더용)
const TOOLTIP_HIDE_DELAY = 280;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function monthKey(y, m) {
  return `${y}-${pad2(m + 1)}`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function parseEventTime(timeStr) {
  if (!timeStr) return null;
  const d = new Date(timeStr.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtTimeET(d) {
  return d.toLocaleString('ko-KR', {
    timeZone: 'America/New_York',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtTimeKST(d) {
  return d.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' KST';
}

function fmtVal(v, unit) {
  if (v == null || v === '') return '—';
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return unit ? `${s}${unit}` : s;
}

function normalizeEvent(raw) {
  const dt = parseEventTime(raw.time);
  const dateKey = dt
    ? `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
    : (raw.time || '').slice(0, 10);

  return {
    event: raw.event || '—',
    country: raw.country || '',
    impact: (raw.impact || 'low').toLowerCase(),
    actual: raw.actual,
    estimate: raw.estimate,
    prev: raw.prev,
    unit: raw.unit || '',
    time: dt,
    dateKey,
  };
}

// 주요 미국 경제지표만 선별 (FRED release_name → 한글명 + 영향도)
// FRED releases/dates는 538건이 넘게 와서, 시장이 주목하는 핵심만 필터링.
const MAJOR_RELEASES = [
  [/employment situation/i,                            '고용보고서 (NFP·실업률)',   'high'],
  [/consumer price index/i,                            '소비자물가지수 (CPI)',      'high'],
  [/producer price index/i,                            '생산자물가지수 (PPI)',      'high'],
  [/gross domestic product/i,                          'GDP',                       'high'],
  [/personal income (and|&) outlays|personal consumption expenditures/i, '개인소득·지출 (PCE)', 'high'],
  [/retail (and|&) food services|advance monthly sales/i, '소매판매',               'high'],
  // FOMC는 FRED가 확정일정 없이 매일 placeholder로 반환 → 제외 (아래 과다출현 필터로도 차단)
  [/unemployment insurance weekly claims/i,            '주간 실업수당 청구',        'medium'],
  [/job openings (and|&) labor turnover/i,             '구인·이직 (JOLTS)',         'medium'],
  [/industrial production/i,                           '산업생산',                  'medium'],
  [/new residential construction/i,                    '주택 착공·허가',            'medium'],
  [/new residential sales|new (one|1)-family|new home sales/i, '신규주택 판매',     'medium'],
  [/durable goods/i,                                   '내구재 주문',               'medium'],
  [/surveys of consumers|consumer sentiment/i,         '소비자심리 (미시간대)',     'medium'],
  [/international trade/i,                              '무역수지',                  'medium'],
  [/case-shiller/i,                                    '주택가격 (케이스-실러)',    'low'],
  [/consumer credit/i,                                 '소비자 신용',               'low'],
];

function classifyRelease(name) {
  for (const [re, ko, impact] of MAJOR_RELEASES) {
    if (re.test(name)) return { ko, impact };
  }
  return null;
}

// FOMC 회의 일정 — FRED releases/dates는 FOMC를 확정일 없는 매일 placeholder로 반환해
// 위에서 이미 제외됨. 연준이 공식 발표하는 확정 일정(federalreserve.gov)을 직접 등록.
// 결정 발표일(둘째날) 기준으로 한 건씩 표시. (2025년 8/22 비정기 notation vote는 제외)
const FOMC_MEETINGS = [
  { start: '2025-01-28', end: '2025-01-29' },
  { start: '2025-03-18', end: '2025-03-19' },
  { start: '2025-05-06', end: '2025-05-07' },
  { start: '2025-06-17', end: '2025-06-18' },
  { start: '2025-07-29', end: '2025-07-30' },
  { start: '2025-09-16', end: '2025-09-17' },
  { start: '2025-10-28', end: '2025-10-29' },
  { start: '2025-12-09', end: '2025-12-10' },
  { start: '2026-01-27', end: '2026-01-28' },
  { start: '2026-03-17', end: '2026-03-18' },
  { start: '2026-04-28', end: '2026-04-29' },
  { start: '2026-06-16', end: '2026-06-17' },
  { start: '2026-07-28', end: '2026-07-29' },
  { start: '2026-09-15', end: '2026-09-16' },
  { start: '2026-10-27', end: '2026-10-28' },
  { start: '2026-12-08', end: '2026-12-09' },
];
const FOMC_EVENT_NAME = 'FOMC 회의 결과 (기준금리)';

function fomcEventsInMonth(year, month) {
  const from = `${year}-${pad2(month + 1)}-01`;
  const to = `${year}-${pad2(month + 1)}-${pad2(new Date(year, month + 1, 0).getDate())}`;
  return FOMC_MEETINGS
    .filter(m => m.end >= from && m.end <= to)
    .map(m => ({
      event: FOMC_EVENT_NAME,
      releaseName: `Federal Open Market Committee Meeting (${m.start} ~ ${m.end})`,
      country: 'US',
      impact: 'high',
      actual: null, estimate: null, prev: null, unit: '',
      time: null,
      dateKey: m.end,
    }));
}

// ── 발표 상세 복원 ──
// Finnhub 경제 캘린더(실제/예상/이전 값 + 시각)는 프리미엄 전용(403)이라 사용 불가.
// 대신 같은 지표의 FRED 데이터 시리즈에서 실제값·이전값을 직접 계산해 붙여 상세도 복원.
// (consensus 예상치는 무료 소스가 없어 제외) · time: 통상 발표시각(ET)
//   t: level(원값) | mom(전월대비%) | yoy(전년대비%) | mom_diff(전월대비 차) · scale: 배율 · fmt:'int'
const REL_META = {
  '고용보고서 (NFP·실업률)': { time: '08:30', metrics: [
    { id: 'PAYEMS', label: '비농업고용 전월대비', t: 'mom_diff', unit: 'K', fmt: 'int', sign: true },
    { id: 'UNRATE', label: '실업률', t: 'level', unit: '%' },
  ] },
  '소비자물가지수 (CPI)': { time: '08:30', metrics: [
    { id: 'CPIAUCSL', label: 'CPI 전년대비', t: 'yoy', unit: '%' },
    { id: 'CPILFESL', label: '근원 CPI 전년대비', t: 'yoy', unit: '%' },
  ] },
  '생산자물가지수 (PPI)': { time: '08:30', metrics: [
    { id: 'PPIFIS', label: 'PPI 전년대비', t: 'yoy', unit: '%' },
  ] },
  'GDP': { time: '08:30', metrics: [
    { id: 'A191RL1Q225SBEA', label: '실질 GDP 성장률(연율)', t: 'level', unit: '%', sign: true },
  ] },
  '개인소득·지출 (PCE)': { time: '08:30', metrics: [
    { id: 'PCEPI', label: 'PCE 물가 전년대비', t: 'yoy', unit: '%' },
    { id: 'PCEPILFE', label: '근원 PCE 전년대비', t: 'yoy', unit: '%' },
  ] },
  '소매판매': { time: '08:30', metrics: [
    { id: 'RSAFS', label: '소매판매 전월대비', t: 'mom', unit: '%', sign: true },
  ] },
  '주간 실업수당 청구': { time: '08:30', metrics: [
    { id: 'ICSA', label: '신규 청구 건수', t: 'level', unit: '건', fmt: 'int' },
  ] },
  '구인·이직 (JOLTS)': { time: '10:00', metrics: [
    { id: 'JTSJOL', label: '구인 건수', t: 'level', unit: '천건', fmt: 'int' },
  ] },
  '산업생산': { time: '09:15', metrics: [
    { id: 'INDPRO', label: '산업생산 전월대비', t: 'mom', unit: '%', sign: true },
  ] },
  '주택 착공·허가': { time: '08:30', metrics: [
    { id: 'HOUST', label: '주택착공(연율)', t: 'level', unit: 'K', fmt: 'int' },
  ] },
  '신규주택 판매': { time: '10:00', metrics: [
    { id: 'HSN1F', label: '신규주택 판매(연율)', t: 'level', unit: 'K', fmt: 'int' },
  ] },
  '내구재 주문': { time: '08:30', metrics: [
    { id: 'DGORDER', label: '내구재 주문 전월대비', t: 'mom', unit: '%', sign: true },
  ] },
  '소비자심리 (미시간대)': { time: '10:00', metrics: [
    { id: 'UMCSENT', label: '소비자심리지수', t: 'level', unit: '' },
  ] },
  '무역수지': { time: '08:30', metrics: [
    { id: 'BOPGSTB', label: '무역수지', t: 'level', unit: 'B$', scale: 0.001 },
  ] },
  '주택가격 (케이스-실러)': { time: '09:00', metrics: [
    { id: 'CSUSHPISA', label: '주택가격 전년대비', t: 'yoy', unit: '%' },
  ] },
  '소비자 신용': { time: '15:00', metrics: [
    { id: 'TOTALSL', label: '소비자신용 전년대비', t: 'yoy', unit: '%' },
  ] },
  [FOMC_EVENT_NAME]: { time: '14:00', metrics: [
    { id: 'DFEDTARU', label: '기준금리 상단', t: 'level', unit: '%' },
    { id: 'DFEDTARL', label: '기준금리 하단', t: 'level', unit: '%' },
  ] },
};

function todayKeyStr() {
  return new Date().toISOString().slice(0, 10);
}

// 미국 서머타임(EDT) 여부: 3월 둘째 일요일 ~ 11월 첫째 일요일
function nthSundayDate(y, mo, n) {
  const firstDow = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
  const firstSun = ((7 - firstDow) % 7) + 1;
  return firstSun + (n - 1) * 7;
}
function isEDT(y, mo, d) {
  if (mo < 3 || mo > 11) return false;
  if (mo > 3 && mo < 11) return true;
  if (mo === 3) return d >= nthSundayDate(y, 3, 2);
  return d < nthSundayDate(y, 11, 1);
}
// dateKey('YYYY-MM-DD') + ET 'HH:MM' → KST 'HH:MM'
function etToKst(dateKey, hhmm) {
  const [H, M] = hhmm.split(':').map(Number);
  const [y, mo, d] = dateKey.split('-').map(Number);
  const utcMs = Date.UTC(y, mo - 1, d, H + (isEDT(y, mo, d) ? 4 : 5), M);
  const kst = new Date(utcMs + 9 * 3600 * 1000);
  return pad2(kst.getUTCHours()) + ':' + pad2(kst.getUTCMinutes());
}

function fmtMetricVal(value, m) {
  if (value == null || Number.isNaN(value)) return '—';
  let s;
  if (m.fmt === 'int') s = Math.round(value).toLocaleString('en-US');
  else s = String(Math.round(value * 100) / 100);
  if (m.sign && value > 0) s = '+' + s;
  return s + (m.unit || '');
}

// 발표일(relDateKey) 기준 시리즈에서 실제값/이전값 계산. obs는 날짜 오름차순.
function computeMetric(def, obs, relDateKey) {
  if (!obs || obs.length < 2) return null;
  let i = -1;
  for (let k = 0; k < obs.length; k++) {
    if (obs[k].date <= relDateKey) i = k; else break;
  }
  if (i < 1) return null;
  const scale = def.scale || 1;
  const at = (idx) => {
    if (idx < 1 || idx >= obs.length) return null;
    if (def.t === 'level') return obs[idx].value * scale;
    if (def.t === 'mom') return obs[idx - 1].value === 0 ? null
      : ((obs[idx].value - obs[idx - 1].value) / obs[idx - 1].value) * 100;
    if (def.t === 'mom_diff') return (obs[idx].value - obs[idx - 1].value) * scale;
    if (def.t === 'yoy') return (idx < 12 || obs[idx - 12].value === 0) ? null
      : ((obs[idx].value - obs[idx - 12].value) / obs[idx - 12].value) * 100;
    return null;
  };
  return { value: at(i), prev: at(i - 1) };
}

// 동시 요청 수 제한 (FRED 프록시 429 방지)
async function mapLimit(arr, limit, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, arr.length) }, async () => {
    while (i < arr.length) { const idx = i++; await fn(arr[idx]); }
  });
  await Promise.all(workers);
}

// 한 달치 이벤트(과거분)에 실제/이전 값 + 발표시각 부착 (백그라운드)
async function enrichEvents(events) {
  if (!window.FREDApi?.observations) return;
  const today = todayKeyStr();
  const need = new Set();
  for (const ev of events) {
    ev.relMeta = REL_META[ev.event] || null;
    if (ev.relMeta) ev.relTime = ev.relMeta.time;
    if (ev.dateKey > today || !ev.relMeta) continue;
    ev.relMeta.metrics.forEach(m => need.add(m.id));
  }
  if (!need.size) return;

  const start = window.FREDApi.recentStartDate
    ? window.FREDApi.recentStartDate(4) : '2015-01-01';
  const obsMap = {};
  await mapLimit([...need], 3, async (id) => {
    try { obsMap[id] = await window.FREDApi.observations(id, { start }); }
    catch { obsMap[id] = null; }
  });

  for (const ev of events) {
    if (ev.dateKey > today || !ev.relMeta) continue;
    ev.metrics = ev.relMeta.metrics
      .map(def => {
        const r = computeMetric(def, obsMap[def.id], ev.dateKey);
        return r ? { def, value: r.value, prev: r.prev } : null;
      })
      .filter(m => m && m.value != null);
  }
}

async function fetchMonthEvents(year, month) {
  const key = monthKey(year, month);
  const hit = ECON_CAL_CACHE.get(key);
  if (hit && Date.now() - hit.t < ECON_CAL_TTL) return hit.events;

  const lastDay = new Date(year, month + 1, 0).getDate();
  const from = `${year}-${pad2(month + 1)}-01`;
  const to = `${year}-${pad2(month + 1)}-${pad2(lastDay)}`;

  // /calendar/economic 은 Finnhub 프리미엄 전용(403) → 무료인 FRED 발표 일정 사용
  let dates;
  try {
    if (!window.FREDApi?.releaseDates) throw new Error('FRED 없음');
    dates = await FREDApi.releaseDates(from, to);
  } catch (e) {
    console.warn('[EconCalendar]', e);
    throw e;
  }

  // 하위/지역별 세부 리포트 제외 (예: GDP by State, State Unemployment...) — 노이즈 감소
  const SKIP_RE = /by state|by industry|by area|by region|by metropolitan|^state /i;

  const seen = new Set();
  let list = [];
  for (const r of (dates || [])) {
    const name = r.release_name || '';
    if (SKIP_RE.test(name)) continue;
    const cls = classifyRelease(name);
    if (!cls) continue;
    const k = r.date + '|' + cls.ko;
    if (seen.has(k)) continue;           // 같은 날 같은 지표 중복 제거
    seen.add(k);
    list.push({
      event: cls.ko,
      releaseName: name,
      country: 'US',
      impact: cls.impact,
      actual: null, estimate: null, prev: null, unit: '',
      time: null,
      dateKey: r.date,
    });
  }

  // 과다출현 필터: 특정 지표가 한 달에 12일 넘게 잡히면 FRED의 일자 placeholder 노이즈로 간주해 제거
  const dayCount = {};
  list.forEach(e => { (dayCount[e.event] ||= new Set()).add(e.dateKey); });
  list = list.filter(e => dayCount[e.event].size <= 12);

  // FOMC 회의 일정(연준 공식, 하드코딩) 추가
  list.push(...fomcEventsInMonth(year, month));

  list.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  ECON_CAL_CACHE.set(key, { t: Date.now(), events: list });
  return list;
}

function groupByDate(events) {
  const map = new Map();
  for (const ev of events) {
    if (!map.has(ev.dateKey)) map.set(ev.dateKey, []);
    map.get(ev.dateKey).push(ev);
  }
  return map;
}

function getTooltipEl() {
  if (!_tooltipEl) {
    _tooltipEl = document.createElement('div');
    _tooltipEl.id = 'econ-cal-tooltip';
    _tooltipEl.className = 'econ-cal-tooltip hidden';
    document.body.appendChild(_tooltipEl);
  }
  return _tooltipEl;
}

function cancelHideTooltip() {
  if (_hideTooltipTimer) {
    clearTimeout(_hideTooltipTimer);
    _hideTooltipTimer = null;
  }
}

function hideTooltip() {
  cancelHideTooltip();
  _tooltipHovering = false;
  _activeTip = null;
  getTooltipEl().classList.add('hidden');
}

function scheduleHideTooltip() {
  cancelHideTooltip();
  _hideTooltipTimer = setTimeout(() => {
    if (!_tooltipHovering) hideTooltip();
  }, TOOLTIP_HIDE_DELAY);
}

function bindTooltipHover() {
  if (_tooltipBound) return;
  _tooltipBound = true;
  const tip = getTooltipEl();
  tip.addEventListener('mouseenter', () => {
    _tooltipHovering = true;
    cancelHideTooltip();
  });
  tip.addEventListener('mouseleave', () => {
    _tooltipHovering = false;
    hideTooltip();
  });
}

function showTooltip(anchor, dateKey, events) {
  const tip = getTooltipEl();
  _activeTip = { anchor, dateKey, events };
  const d = new Date(dateKey + 'T12:00:00');
  const title = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS_KO[d.getDay()]})`;
  const isFuture = dateKey > todayKeyStr();

  const rows = events.map(ev => {
    const impact = IMPACT_KO[ev.impact] || ev.impact;
    // 통상 발표시각 (ET + KST). FRED는 정확한 시각 미제공 → '통상' 표기
    const timeLine = ev.relTime
      ? `<div class="econ-tip-time">통상 ${ev.relTime} ET · ${etToKst(dateKey, ev.relTime)} KST</div>`
      : '';
    // FRED 시리즈에서 계산한 실제/이전 값 (예상치는 무료 소스 없음)
    let valuesLine = '';
    if (ev.metrics && ev.metrics.length) {
      valuesLine = `<div class="econ-tip-metrics">` + ev.metrics.map(m => `
          <div class="econ-tip-metric">
            <span class="m-label">${escapeHtml(m.def.label)}</span>
            <span class="m-prev">이전 ${fmtMetricVal(m.prev, m.def)}</span>
            <span class="m-act">실제 ${fmtMetricVal(m.value, m.def)}</span>
          </div>`).join('') + `</div>`;
    } else if (isFuture) {
      valuesLine = `<div class="econ-tip-note">발표 예정 — 발표 후 실제 수치 표시</div>`;
    }
    const sub = ev.releaseName ? `<div class="econ-tip-rel">${escapeHtml(ev.releaseName)}</div>` : '';
    return `
      <div class="econ-tip-event impact-${ev.impact}">
        <div class="econ-tip-head">
          <span class="econ-tip-impact">${impact}</span>
          <strong>${escapeHtml(ev.event)}</strong>
        </div>
        ${timeLine}${sub}${valuesLine}
      </div>
    `;
  }).join('');

  tip.innerHTML = `
    <div class="econ-tip-title">${title} · ${events.length}건</div>
    <div class="econ-tip-list">${rows}</div>
  `;
  tip.classList.remove('hidden');

  const rect = anchor.getBoundingClientRect();
  const tipW = 400;
  let left = rect.left + rect.width / 2 - tipW / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - tipW - 8));
  const gap = 4;
  let top = rect.bottom + gap;
  const flipAbove = top + 320 > window.innerHeight;
  if (flipAbove) top = rect.top - gap;

  tip.style.width = `${tipW}px`;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
  tip.style.transform = flipAbove ? 'translateY(-100%)' : 'none';
  tip.dataset.flip = flipAbove ? 'above' : 'below';
}

function bindDayHover(wrap, byDate) {
  bindTooltipHover();

  wrap.querySelectorAll('.econ-cal-day[data-date]').forEach(cell => {
    const dateKey = cell.dataset.date;
    const events = byDate.get(dateKey);
    if (!events?.length) return;

    cell.addEventListener('mouseenter', () => {
      cancelHideTooltip();
      showTooltip(cell, dateKey, events);
    });
    cell.addEventListener('mouseleave', scheduleHideTooltip);
    cell.addEventListener('focus', () => {
      cancelHideTooltip();
      showTooltip(cell, dateKey, events);
    });
    cell.addEventListener('blur', scheduleHideTooltip);
  });
}

function renderCalendarShell(wrap, year, month) {
  const monthLabel = `${year}년 ${month + 1}월`;
  wrap.innerHTML = `
    <div class="econ-cal-panel">
      <div class="econ-cal-toolbar">
        <button type="button" class="econ-cal-nav" data-dir="prev" aria-label="이전 달">‹</button>
        <h4 class="econ-cal-month">${monthLabel}</h4>
        <button type="button" class="econ-cal-nav" data-dir="next" aria-label="다음 달">›</button>
        <button type="button" class="econ-cal-nav today" data-dir="today">오늘</button>
      </div>
      <div class="econ-cal-legend">
        <span><i class="dot high"></i> 영향 높음</span>
        <span><i class="dot medium"></i> 중간</span>
        <span><i class="dot low"></i> 낮음</span>
      </div>
      <div class="econ-cal-weekdays">
        ${WEEKDAYS_KO.map(w => `<span>${w}</span>`).join('')}
      </div>
      <div class="econ-cal-grid" id="econ-cal-grid"></div>
      <p class="dash-note">Data: FRED 경제지표 발표 일정 (미국 주요 지표) · 대부분 동부(ET) 오전 발표</p>
    </div>
  `;

  wrap.querySelector('[data-dir="prev"]').addEventListener('click', () => shiftMonth(-1));
  wrap.querySelector('[data-dir="next"]').addEventListener('click', () => shiftMonth(1));
  wrap.querySelector('[data-dir="today"]').addEventListener('click', () => {
    const now = new Date();
    _viewYear = now.getFullYear();
    _viewMonth = now.getMonth();
    renderMonth();
  });
}

function renderMonthGrid(grid, year, month, byDate) {
  const todayKey = monthKey(new Date().getFullYear(), new Date().getMonth()) === monthKey(year, month)
    ? `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}-${pad2(new Date().getDate())}`
    : null;

  const first = new Date(year, month, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let html = '';
  for (let i = 0; i < startPad; i++) {
    html += '<div class="econ-cal-day empty"></div>';
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${pad2(month + 1)}-${pad2(d)}`;
    const events = byDate.get(dateKey) || [];
    const isToday = dateKey === todayKey;
    const impacts = events.map(e => e.impact);
    const hasHigh = impacts.includes('high');
    const hasMed = impacts.includes('medium');

    // 영향도별 개수 집계 → "색 원 × 개수"로 표시 (개별 점 나열 대신)
    const counts = { high: 0, medium: 0, low: 0 };
    events.forEach(e => { counts[e.impact] = (counts[e.impact] || 0) + 1; });
    const IMPACT_LABEL = { high: '영향 높음', medium: '중간', low: '낮음' };
    const dots = ['high', 'medium', 'low']
      .filter(lvl => counts[lvl] > 0)
      .map(lvl => `<span class="econ-cal-imp" title="${IMPACT_LABEL[lvl]} ${counts[lvl]}건">` +
        `<span class="econ-cal-dot ${lvl}"></span>` +
        `<span class="econ-cal-impn">${counts[lvl]}</span></span>`)
      .join('');

    html += `
      <div class="econ-cal-day${events.length ? ' has-events' : ''}${isToday ? ' today' : ''}${hasHigh ? ' has-high' : ''}"
           data-date="${dateKey}" tabindex="${events.length ? '0' : '-1'}">
        <span class="econ-cal-num">${d}</span>
        ${events.length ? `<div class="econ-cal-dots">${dots}</div>` : ''}
        ${events.length ? `<span class="econ-cal-count">${events.length}</span>` : ''}
      </div>
    `;
  }

  grid.innerHTML = html;
}

async function renderMonth() {
  const wrap = document.getElementById('econ-calendar-wrap');
  const grid = document.getElementById('econ-cal-grid');
  if (!wrap || !grid) return;

  grid.innerHTML = '<p class="econ-cal-loading">불러오는 중…</p>';

  try {
    const events = await fetchMonthEvents(_viewYear, _viewMonth);
    const byDate = groupByDate(events);
    wrap.querySelector('.econ-cal-month').textContent = `${_viewYear}년 ${_viewMonth + 1}월`;
    renderMonthGrid(grid, _viewYear, _viewMonth, byDate);
    bindDayHover(wrap, byDate);

    // 실제/이전 값 보강 (백그라운드) → 완료 후 열려있는 툴팁 재렌더
    const reqMonth = monthKey(_viewYear, _viewMonth);
    enrichEvents(events).then(() => {
      if (_activeTip && monthKey(_viewYear, _viewMonth) === reqMonth) {
        showTooltip(_activeTip.anchor, _activeTip.dateKey, _activeTip.events);
      }
    });
  } catch (e) {
    grid.innerHTML = `<p class="dash-error">캘린더 로드 실패 — 네트워크 또는 데이터 소스(FRED) 연결을 확인하세요.</p>`;
  }
}

function shiftMonth(delta) {
  _viewMonth += delta;
  if (_viewMonth > 11) { _viewMonth = 0; _viewYear++; }
  if (_viewMonth < 0) { _viewMonth = 11; _viewYear--; }
  renderMonth();
}

async function loadEconCalendar() {
  const wrap = document.getElementById('econ-calendar-wrap');
  if (!wrap || wrap.dataset.loaded === '1') return;

  const now = new Date();
  _viewYear = now.getFullYear();
  _viewMonth = now.getMonth();

  renderCalendarShell(wrap, _viewYear, _viewMonth);
  wrap.dataset.loaded = '1';
  _loaded = true;

  document.addEventListener('scroll', scheduleHideTooltip, { passive: true });
  window.addEventListener('resize', hideTooltip);

  await renderMonth();
}

function resetEconCalendar() {
  const wrap = document.getElementById('econ-calendar-wrap');
  if (wrap) delete wrap.dataset.loaded;
  _loaded = false;
  hideTooltip();
}

window.EconCalendar = {
  load: loadEconCalendar,
  reset: resetEconCalendar,
};
