// ============================================
//  FRED API client (CORS 프록시 경유)
// ============================================

// 키는 코드에 넣지 않는다 — 설정 모달에서 입력, localStorage에만 저장
function getFredKey() { return localStorage.getItem('fred_key') || ''; }
function setFredKey(key) {
  if (key) localStorage.setItem('fred_key', key.trim());
  else     localStorage.removeItem('fred_key');
}
function requireFredKey() {
  const key = getFredKey();
  if (!key) throw new Error('FRED API 키가 필요합니다 (우측 상단 ⚙️ 설정)');
  return key;
}
const FRED_BASE = 'https://api.stlouisfed.org/fred';

// 사용 가능한 CORS 프록시 후보.
// 앞쪽 3개(codetabs/allorigins/cors.lol)는 Origin 검사가 없어 file://(null origin)에서도 동작.
// 뒤쪽 2개(corsproxy.io/.org)는 Origin/Referer를 요구해 file://에서 거부됨 → file://일 땐 제외.
const FILE_MODE = (typeof location !== 'undefined' && location.protocol === 'file:');
// null origin 검증(샌드박스 테스트) 결과: allorigins·cors.lol 안정, codetabs 불안정,
// corsproxy.io(403)·corsproxy.org(CORS) 거부 → file://에선 앞 3개만 사용.
const _ALL_CORS_PROXIES = [
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://api.cors.lol/?url=${encodeURIComponent(url)}`,
  (url) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.org/?${encodeURIComponent(url)}`,
];
const CORS_PROXIES = FILE_MODE ? _ALL_CORS_PROXIES.slice(0, 3) : _ALL_CORS_PROXIES;

const CACHE_TTL_MS = 60 * 60 * 1000; // 1시간

// ── 성공한 프록시 재사용 (winner) — 요청마다 5개 race 대신 1개만 hit ──
let _fredWinnerIdx = -1;
let _fredWinnerUntil = 0;
function fredHasWinner() { return _fredWinnerIdx >= 0 && Date.now() < _fredWinnerUntil; }
function fredSetWinner(i) { _fredWinnerIdx = i; _fredWinnerUntil = Date.now() + 120000; }

function fredWithTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

async function fredFetchViaIdx(targetUrl, i) {
  const res = await fetch(CORS_PROXIES[i](targetUrl), { mode: 'cors' });
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('Invalid JSON'); }
}

function cacheGet(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL_MS) return null;
    return data;
  } catch { return null; }
}
function cacheSet(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch (e) {
    // 용량 초과 시 가장 오래된 캐시 제거
    try {
      const keys = Object.keys(localStorage).filter(k => k.startsWith('fred:'));
      keys.slice(0, Math.ceil(keys.length / 4)).forEach(k => localStorage.removeItem(k));
      localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
  }
}

// 순차 폴백 (안전성 우선 — 보존용)
async function fetchViaProxies(targetUrl) {
  let lastErr;
  for (const wrap of CORS_PROXIES) {
    try {
      const res = await fetch(wrap(targetUrl), { mode: 'cors' });
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status}`); continue; }
      const text = await res.text();
      try { return JSON.parse(text); }
      catch { lastErr = new Error('JSON 파싱 실패'); continue; }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('모든 프록시 실패');
}

// ── 병렬 레이스 (속도 우선) — 첫 성공 응답 사용, 나머지 abort ──
async function fetchViaProxiesRace(targetUrl) {
  const ctrls = CORS_PROXIES.map(() => new AbortController());
  const reqs = CORS_PROXIES.map((wrap, i) =>
    fetch(wrap(targetUrl), { mode: 'cors', signal: ctrls[i].signal })
      .then(r => {
        if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
        return r.text();
      })
      .then(t => {
        let d;
        try { d = JSON.parse(t); }
        catch { throw new Error('Invalid JSON'); }
        ctrls.forEach((c, j) => j !== i && c.abort());
        fredSetWinner(i); // 성공 프록시 기록 → 이후 요청은 이 프록시 직접 사용
        return d;
      })
  );
  try {
    return await Promise.any(reqs);
  } catch (e) {
    const errors = e?.errors || [e];
    const statuses = errors.map(err => err.status).filter(Boolean);
    if (statuses.includes(429)) throw new Error('RATE_LIMIT');
    if (statuses.includes(404)) throw new Error('NOT_FOUND');
    throw new Error('NETWORK_ERROR');
  }
}

// ── 통합 fetch: winner 우선 → 레이스 → 순차 폴백 ──
async function fetchViaProxiesSmart(targetUrl) {
  // winner가 있으면 먼저 단일 프록시로 시도 (5개 race 비용 회피)
  if (fredHasWinner()) {
    try { return await fredWithTimeout(fredFetchViaIdx(targetUrl, _fredWinnerIdx)); }
    catch { /* winner 실패 → race로 폴백 */ }
  }
  try {
    return await fetchViaProxiesRace(targetUrl);
  } catch (e) {
    if (e.message === 'NOT_FOUND') throw e;
    await new Promise(r => setTimeout(r, 600));
    try { return await fetchViaProxies(targetUrl); }
    catch { throw e; }
  }
}

// In-flight 중복 제거 (동시에 같은 시리즈 요청 시 1개로 합침)
const _fredInflight = new Map();

// 기본 시리즈 관측치 조회 (병렬 레이스 + in-flight 중복 제거)
// opts.freq + opts.agg: FRED 빈도 집계 (예: freq:'w' → 주간 평균). 일별 장기 시리즈를
// 통째로 받으면 응답이 1MB 가까이 돼 CORS 프록시가 타임아웃 → 주간 집계로 용량 축소.
async function fredObservations(seriesId, opts = {}) {
  const suffix = (opts.start ? `:from:${opts.start}` : '') + (opts.freq ? `:f:${opts.freq}` : '');
  const cacheKey = `fred:obs:${seriesId}${suffix}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // 동일 시리즈가 이미 요청 중이면 같은 Promise 반환
  const inflightKey = `obs:${seriesId}${suffix}`;
  if (_fredInflight.has(inflightKey)) return _fredInflight.get(inflightKey);

  const promise = (async () => {
    try {
      const params = new URLSearchParams({
        series_id: seriesId,
        api_key: requireFredKey(),
        file_type: 'json',
        observation_start: opts.start || '1950-01-01',
      });
      if (opts.freq) {
        params.set('frequency', opts.freq);
        params.set('aggregation_method', opts.agg || 'avg');
      }
      const url = `${FRED_BASE}/series/observations?${params.toString()}`;
      const json = await fetchViaProxiesSmart(url);
      if (!json.observations) throw new Error(`데이터 없음: ${seriesId}`);

      const cleaned = json.observations
        .filter(o => o.value !== '.' && o.value != null && !isNaN(parseFloat(o.value)))
        .map(o => ({ date: o.date, value: parseFloat(o.value) }));

      cacheSet(cacheKey, cleaned);
      return cleaned;
    } finally {
      _fredInflight.delete(inflightKey);
    }
  })();

  _fredInflight.set(inflightKey, promise);
  return promise;
}

// 시리즈 메타정보 (병렬 레이스 + in-flight 중복 제거)
async function fredSeriesMeta(seriesId) {
  const cacheKey = `fred:meta:${seriesId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const inflightKey = `meta:${seriesId}`;
  if (_fredInflight.has(inflightKey)) return _fredInflight.get(inflightKey);

  const promise = (async () => {
    try {
      const params = new URLSearchParams({
        series_id: seriesId,
        api_key: requireFredKey(),
        file_type: 'json',
      });
      const url = `${FRED_BASE}/series?${params.toString()}`;
      const json = await fetchViaProxiesSmart(url);
      const s = json.seriess && json.seriess[0];
      if (!s) return null;
      cacheSet(cacheKey, s);
      return s;
    } catch (e) {
      return null;
    } finally {
      _fredInflight.delete(inflightKey);
    }
  })();

  _fredInflight.set(inflightKey, promise);
  return promise;
}

// 침체기 (USREC) 음영용
async function fredRecessionPeriods() {
  const cacheKey = 'fred:recessions:v1';
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  let obs;
  try {
    obs = await fredObservations('USREC');
  } catch {
    return [];
  }
  const periods = [];
  let inRec = false;
  let start = null;
  for (const o of obs) {
    if (o.value > 0 && !inRec) { inRec = true; start = o.date; }
    else if (o.value === 0 && inRec) { inRec = false; periods.push({ start, end: o.date }); }
  }
  if (inRec) periods.push({ start, end: obs[obs.length - 1].date });
  cacheSet(cacheKey, periods);
  return periods;
}

// 계산 시리즈 처리 (YoY 등)
function transformYoY(obs) {
  const out = [];
  for (let i = 0; i < obs.length; i++) {
    const cur = obs[i];
    const target = new Date(cur.date);
    target.setFullYear(target.getFullYear() - 1);
    const targetStr = target.toISOString().slice(0, 10);
    // 같은 년-월의 1년 전 관측치 찾기
    const prev = obs.find(o => o.date.slice(0, 7) === targetStr.slice(0, 7));
    if (prev && prev.value !== 0) {
      out.push({ date: cur.date, value: ((cur.value - prev.value) / prev.value) * 100 });
    }
  }
  return out;
}

// 통합 함수: 일반 시리즈 + 계산 시리즈
async function getSeriesData(itemDef) {
  if (!itemDef.compute) {
    // 일별 시리즈는 장기 전체를 받으면 응답이 너무 커 프록시가 실패 → 주간 집계로 축소
    // (금리·수익률 등은 주간 해상도로도 차트 형태 동일).
    const freqOpt = itemDef.freq === 'D' ? { freq: 'w' } : {};
    return await fredObservations(itemDef.id, freqOpt);
  }
  if (itemDef.compute === 'yoy') {
    const base = await fredObservations(itemDef.base);
    return transformYoY(base);
  }
  if (itemDef.compute === 'gdpGap') {
    const [real, pot] = await Promise.all([
      fredObservations('GDPC1'),
      fredObservations('GDPPOT'),
    ]);
    const potMap = new Map(pot.map(p => [p.date, p.value]));
    return real
      .filter(r => potMap.has(r.date))
      .map(r => ({ date: r.date, value: (r.value / potMap.get(r.date) - 1) * 100 }));
  }
  return await fredObservations(itemDef.id);
}

// 최근 N년만 조회 (홈 대시보드 등 경량 fetch용)
function recentStartDate(years = 1) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
}

async function fredObservationsRecent(seriesId, years = 1) {
  return fredObservations(seriesId, { start: recentStartDate(years) });
}

// 경제지표 발표 일정 (FRED releases/dates) — 무료. from/to: 'YYYY-MM-DD'
async function fredReleaseDates(from, to) {
  const cacheKey = `fred:reldates:${from}:${to}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const params = new URLSearchParams({
    api_key: requireFredKey(),
    file_type: 'json',
    realtime_start: from,
    realtime_end: to,
    include_release_dates_with_no_data: 'true', // 미래 예정 발표일 포함
    sort_order: 'asc',
    limit: '1000',
  });
  const url = `${FRED_BASE}/releases/dates?${params.toString()}`;
  const json = await fetchViaProxiesSmart(url);
  const dates = json.release_dates || [];
  cacheSet(cacheKey, dates);
  return dates;
}

// 강제 새로고침용: 지정 시리즈의 관측치 캐시(LS) 제거.
// `fred:obs:ID` 와 `fred:obs:ID:from:DATE` 두 형태 모두 매칭.
function clearSeriesCache(seriesIds) {
  if (!seriesIds || !seriesIds.length) return;
  const ids = new Set(seriesIds);
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('fred:obs:'))
      .filter(k => ids.has(k.slice('fred:obs:'.length).split(':')[0]))
      .forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// 시간 범위 필터
function filterByRange(obs, range) {
  if (!obs.length || range === 'MAX') return obs;
  const years = parseInt(range, 10);
  if (isNaN(years)) return obs;
  const last = new Date(obs[obs.length - 1].date);
  const cutoff = new Date(last);
  cutoff.setFullYear(cutoff.getFullYear() - years);
  return obs.filter(o => new Date(o.date) >= cutoff);
}

window.FREDApi = {
  getKey: getFredKey,
  setKey: setFredKey,
  observations: fredObservations,
  observationsRecent: fredObservationsRecent,
  releaseDates: fredReleaseDates,
  clearSeriesCache,
  meta: fredSeriesMeta,
  recessions: fredRecessionPeriods,
  getSeries: getSeriesData,
  filterByRange,
  transformYoY,
  recentStartDate,
};
