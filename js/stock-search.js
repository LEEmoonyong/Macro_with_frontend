// ============================================
//  Yahoo Finance 종목 검색/차트
// ============================================

const YF_CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart';
const YF_SEARCH_BASE = 'https://query2.finance.yahoo.com/v1/finance/search';
const YF_Q_BASE = 'https://query1.finance.yahoo.com/v7/finance/quote';

// 앞쪽 3개는 Origin 검사가 없어 file://(null origin)에서도 동작.
// 뒤쪽 2개(corsproxy.io/.org)는 Origin을 요구 → file://일 땐 제외.
// (proxy.cors.sh는 API 키 요구로 항상 실패하여 제거)
const STK_FILE_MODE = (typeof location !== 'undefined' && location.protocol === 'file:');
const _ALL_STK_PROXIES = [
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://api.cors.lol/?url=${encodeURIComponent(url)}`,
  (url) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.org/?${encodeURIComponent(url)}`,
];
const STK_PROXIES = STK_FILE_MODE ? _ALL_STK_PROXIES.slice(0, 3) : _ALL_STK_PROXIES;

// 성공한 프록시 재사용 + 요청 직렬화 (동시 4종목 레이스 시 rate-limit 방지)
let _proxyWinnerIdx = -1;
let _proxyWinnerUntil = 0;
let _fetchChain = Promise.resolve();
let _winnerWaiters = []; // winner 확보를 기다리는 resolver들

function setProxyWinner(idx) {
  _proxyWinnerIdx = idx;
  _proxyWinnerUntil = Date.now() + 120000;
  // winner를 기다리던 호출자들을 즉시 깨움 (NASDAQ 완료 전에 나머지 지수 병렬 발사용)
  if (_winnerWaiters.length) {
    const waiters = _winnerWaiters;
    _winnerWaiters = [];
    waiters.forEach(fn => fn(true));
  }
}

// winner가 확보되면 resolve(true), timeout이면 resolve(false).
// 첫 성공 프록시가 정해지는 즉시(차트 파싱·렌더 전) 나머지 요청을 병렬로 띄우는 데 사용.
function whenProxyWinner(timeoutMs = 8000) {
  if (hasProxyWinner()) return Promise.resolve(true);
  return new Promise(resolve => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); };
    const to = setTimeout(() => finish(false), timeoutMs);
    _winnerWaiters.push((v) => { clearTimeout(to); finish(v); });
  });
}

async function fetchViaProxyIdx(url, idx) {
  const res = await fetch(STK_PROXIES[idx](url), { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  try { return JSON.parse(text); }
  catch { throw new Error('JSON parse'); }
}

async function stkFetchQueued(url) {
  const task = _fetchChain.then(async () => {
    if (_proxyWinnerIdx >= 0 && Date.now() < _proxyWinnerUntil) {
      try { return await fetchViaProxyIdx(url, _proxyWinnerIdx); }
      catch { /* winner 실패 → 레이스 */ }
    }
    try {
      return await stkFetchRace(url);
    } catch (e) {
      if (e.status === 404) throw e;
      return await stkFetchProxied(url);
    }
  });
  _fetchChain = task.catch(() => {});
  return task;
}

function hasProxyWinner() {
  return _proxyWinnerIdx >= 0 && Date.now() < _proxyWinnerUntil;
}

function fetchWithTimeout(promise, ms = 12000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

// winner 확보 후 병렬 fetch용 (큐 대기 없음)
async function stkFetchWinnerOnly(url) {
  if (!hasProxyWinner()) return stkFetchQueued(url);
  try {
    return await fetchWithTimeout(fetchViaProxyIdx(url, _proxyWinnerIdx));
  } catch {
    return stkFetchQueued(url);
  }
}

const YF_CHART_HOSTS = [
  'https://query1.finance.yahoo.com/v8/finance/chart',
  'https://query2.finance.yahoo.com/v8/finance/chart',
];

// range=1d는 휴장일/장 초반에 '직전 완료 세션'만 반환하는 경우가 있어(예: Juneteenth 다음
// 거래일 개장 직후) 당일 데이터가 안 나옴. range=2d면 직전 세션 + 당일 세션을 함께 반환 →
// 아래에서 마지막 거래일만 필터링해 당일 시세를 안정적으로 표시.
const INTRADAY_PRESETS = {
  '^IXIC': [['2d', '5m'], ['2d', '15m'], ['5d', '15m']],
};
const DEFAULT_INTRADAY_PRESETS = [['2d', '5m'], ['5d', '15m']];

async function fetchChartJson(sym, range, interval, fetchFn) {
  let lastErr;
  for (const base of YF_CHART_HOSTS) {
    const url = `${base}/${encodeURIComponent(sym)}?range=${range}&interval=${interval}&includePrePost=false`;
    try {
      return await fetchWithTimeout(fetchFn(url));
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('chart fetch fail');
}

async function tryIntradayPresets(sym, fetchFn) {
  const presets = INTRADAY_PRESETS[sym] || DEFAULT_INTRADAY_PRESETS;
  let lastMeta = null;

  for (const [range, interval] of presets) {
    try {
      const json = await fetchChartJson(sym, range, interval, fetchFn);
      const result = json?.chart?.result?.[0];
      if (!result) continue;
      lastMeta = result.meta || lastMeta;
      const parsed = parseIntradayResult(result);
      if (parsed.bars.length) return parsed;
    } catch { /* next preset */ }
  }

  if (lastMeta?.regularMarketPrice != null) {
    return parseIntradayResult({ meta: lastMeta, timestamp: [], indicators: { quote: [{}] } });
  }
  throw new Error('no intraday data');
}

// ── 차트용: 순차 폴백 (안정성 우선) ──────────────────────────────
async function stkFetchProxied(url) {
  let lastErr;
  for (let i = 0; i < STK_PROXIES.length; i++) {
    try {
      const res = await fetch(STK_PROXIES[i](url), { mode: 'cors' });
      if (!res.ok) { lastErr = new Error(`HTTP ${res.status}`); continue; }
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { lastErr = new Error('JSON parse'); continue; }
      // 성공한 프록시를 winner로 기록 → race 실패 후 폴백으로 성공한 경우에도
      // 대기 중인 다른 지수들이 즉시 이 프록시로 병렬 진행
      setProxyWinner(i);
      return json;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('proxy fail');
}

// ── 검색용: 프록시 전체 병렬 레이스 (속도 우선) ───────────────
async function stkFetchRace(url) {
  const ctrls = STK_PROXIES.map(() => new AbortController());

  function makeReq(fetchUrl, idx) {
    return fetch(fetchUrl, { mode: 'cors', signal: ctrls[idx].signal })
      .then(r => {
        if (!r.ok) {
          const err = new Error(`HTTP ${r.status}`);
          err.status = r.status;
          throw err;
        }
        return r.text();
      })
      .then(t => {
        let d;
        try { d = JSON.parse(t); }
        catch { throw new Error('Invalid JSON (프록시 응답 오류)'); }
        // 성공 → 나머지 요청 취소 + winner 기록
        ctrls.forEach((c, i) => i !== idx && c.abort());
        setProxyWinner(idx);
        return d;
      });
  }

  try {
    return await Promise.any(STK_PROXIES.map((wrap, i) => makeReq(wrap(url), i)));
  } catch (e) {
    // AggregateError에서 실제 원인 분석
    const errors = e?.errors || [e];
    const statuses = errors.map(err => err.status).filter(Boolean);
    if (statuses.includes(404)) { const err = new Error('NOT_FOUND'); err.status = 404; throw err; }
    if (statuses.includes(429)) throw new Error('RATE_LIMIT');
    if (statuses.some(s => s >= 500)) throw new Error('SERVER_ERROR');
    throw new Error('NETWORK_ERROR');
  }
}

// ── 통합 fetch: 레이스 → 실패 시 짧은 대기 후 순차 폴백 ────────
async function stkFetchSmart(url) {
  try {
    return await stkFetchRace(url);
  } catch (e) {
    // 404는 재시도 무의미 (잘못된 심볼)
    if (e.status === 404) throw e;
    // 잠시 대기 → rate-limit 해소 시간 + 순차 폴백 (각 프록시 충분히 대기)
    await new Promise(r => setTimeout(r, 600));
    try {
      return await stkFetchProxied(url);
    } catch {
      // 최종 실패 — race 단계의 분석된 에러를 그대로 던짐
      throw e;
    }
  }
}

// 차트 캐시 (range별 TTL — 짧은 기간은 짧게)
const _chartCache    = new Map(); // key=`${symbol}:${range}` → { t, data }
const _chartInflight = new Map();
function _chartTTL(range) {
  if (['1mo', '3mo'].includes(range))       return 2  * 60 * 1000;  // 2분
  if (['6mo', '1y', '2y'].includes(range))  return 10 * 60 * 1000;  // 10분
  return 30 * 60 * 1000;                                              // 5y/10y/max: 30분
}

// 차트 가져오기. range: 1mo|3mo|6mo|1y|2y|5y|10y|max
async function fetchStockChart(symbol, range = '1y') {
  const cacheKey = `${symbol.toUpperCase()}:${range}`;

  // 1) 메모리 캐시 히트
  const hit = _chartCache.get(cacheKey);
  if (hit && Date.now() - hit.t < _chartTTL(range)) return hit.data;

  // 2) 동일 요청 in-flight 시 같은 Promise 반환
  if (_chartInflight.has(cacheKey)) return _chartInflight.get(cacheKey);

  const promise = (async () => {
    try {
      const interval = pickInterval(range);
      const url = `${YF_CHART_BASE}/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
      // ── 레이스 + 순차 폴백 (가장 빠르면서 견고) ──
      let json;
      try {
        json = await stkFetchSmart(url);
      } catch (e) {
        if (e.status === 404 || e.message === 'NOT_FOUND') {
          throw new Error(`'${symbol}' 종목을 찾을 수 없습니다. 티커가 정확한지 확인해주세요.`);
        }
        if (e.message === 'RATE_LIMIT') {
          throw new Error(`CORS 프록시 호출 한도 초과. 30초 후 다시 시도해주세요.`);
        }
        if (e.message === 'SERVER_ERROR') {
          throw new Error(`Yahoo Finance 일시 오류. 잠시 후 다시 시도해주세요.`);
        }
        throw new Error(`데이터 소스 연결 실패. 새로고침하거나 잠시 후 다시 시도해주세요.`);
      }
      const result = json?.chart?.result?.[0];
      if (!result) throw new Error(`'${symbol}' 종목 데이터가 비어있습니다.`);

      const meta = result.meta || {};
      const ts   = result.timestamp || [];
      const q    = result.indicators?.quote?.[0] || {};
      const adjClose = result.indicators?.adjclose?.[0]?.adjclose || q.close || [];

      const series = [];
      for (let i = 0; i < ts.length; i++) {
        const close = adjClose[i] ?? q.close?.[i];
        if (close == null) continue;
        series.push({
          date: new Date(ts[i] * 1000).toISOString().slice(0, 10),
          value: close,
          open: q.open?.[i],
          high: q.high?.[i],
          low:  q.low?.[i],
          close: q.close?.[i],
          volume: q.volume?.[i],
        });
      }

      const data = { meta, series };
      _chartCache.set(cacheKey, { t: Date.now(), data });
      return data;
    } finally {
      _chartInflight.delete(cacheKey);
    }
  })();

  _chartInflight.set(cacheKey, promise);
  return promise;
}

function pickInterval(range) {
  switch (range) {
    case '1mo': return '1d';
    case '3mo': return '1d';
    case '6mo': return '1d';
    case '1y':  return '1d';
    case '2y':  return '1d';
    case '5y':  return '1wk';
    case '10y': return '1wk';
    case 'max': return '1mo';
    default:    return '1d';
  }
}

// 당일·최근 세션 intraday (5분봉, 약 15분 지연)
const _intradayCache = new Map();
const _intradayInflight = new Map();
const INTRADAY_TTL = 2 * 60 * 1000;
const INTRADAY_LS_TTL = 5 * 60 * 1000;

function _intradayLsGet(sym) {
  try {
    const raw = localStorage.getItem(`stk:intraday:${sym}`);
    if (!raw) return null;
    const { t, data } = JSON.parse(raw);
    if (Date.now() - t > INTRADAY_LS_TTL) return null;
    return data;
  } catch { return null; }
}

function _intradayLsSet(sym, data) {
  try {
    localStorage.setItem(`stk:intraday:${sym}`, JSON.stringify({ t: Date.now(), data }));
  } catch { /* ignore quota */ }
}

async function fetchIntradayChart(symbol, opts = {}) {
  const sym = symbol.toUpperCase();
  const cacheKey = `intraday:${sym}`;

  const hit = _intradayCache.get(cacheKey);
  if (hit && Date.now() - hit.t < INTRADAY_TTL) return hit.data;

  if (_intradayInflight.has(cacheKey)) return _intradayInflight.get(cacheKey);

  const promise = (async () => {
    const useParallel = opts.parallel && hasProxyWinner() && !opts.priority;
    const fetchFn = useParallel ? stkFetchWinnerOnly : stkFetchQueued;

    let parsed;
    try {
      parsed = await tryIntradayPresets(sym, fetchFn);
    } catch (e) {
      if (fetchFn === stkFetchQueued) throw e;
      parsed = await tryIntradayPresets(sym, stkFetchQueued);
    }

    // 마지막 거래일(최근 세션)만 남김 — 직전 세션/휴장일 데이터 혼입 방지.
    // 2일치를 받으므로 직전 세션 종가를 기준선(prevClose)으로 재계산
    // (range=2d의 meta.chartPreviousClose는 2세션 전 종가라 부정확).
    if (parsed.bars.length) {
      const lastDay = parsed.bars[parsed.bars.length - 1].datetime.slice(0, 10);
      const prevDayBars = parsed.bars.filter(b => b.datetime.slice(0, 10) !== lastDay);
      const dayBars = parsed.bars.filter(b => b.datetime.slice(0, 10) === lastDay);
      if (prevDayBars.length) {
        parsed.prevClose = prevDayBars[prevDayBars.length - 1].close;
      }
      parsed.bars = dayBars;
      parsed.last = dayBars[dayBars.length - 1];
      parsed.change = parsed.prevClose != null && parsed.last
        ? parsed.last.close - parsed.prevClose : null;
      parsed.changePct = parsed.prevClose && parsed.change != null
        ? (parsed.change / parsed.prevClose) * 100 : null;
    }

    _intradayCache.set(cacheKey, { t: Date.now(), data: parsed });
    _intradayLsSet(sym, parsed);
    return parsed;
  })();

  _intradayInflight.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    _intradayInflight.delete(cacheKey);
  }
}

function getIntradayCached(symbol) {
  const sym = symbol.toUpperCase();
  const hit = _intradayCache.get(`intraday:${sym}`);
  if (hit && Date.now() - hit.t < INTRADAY_TTL) return hit.data;
  return _intradayLsGet(sym);
}

// 강제 새로고침용: intraday 캐시(메모리 + LS) 무효화.
// symbols 미지정 시 전체 intraday 캐시 제거.
function clearIntradayCache(symbols) {
  const syms = symbols ? symbols.map(s => s.toUpperCase()) : null;
  for (const key of [..._intradayCache.keys()]) {
    if (!syms || syms.some(s => key === `intraday:${s}`)) _intradayCache.delete(key);
  }
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('stk:intraday:'))
      .filter(k => !syms || syms.some(s => k === `stk:intraday:${s}`))
      .forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// 강제 새로고침용: 차트(일/주/월봉) 캐시 무효화.
function clearChartCache(symbols) {
  const syms = symbols ? symbols.map(s => s.toUpperCase()) : null;
  for (const key of [..._chartCache.keys()]) {
    // key = `${SYMBOL}:${range}`
    const sym = key.split(':')[0];
    if (!syms || syms.includes(sym)) _chartCache.delete(key);
  }
}

// 시세 API 응답만으로 간이 intraday 차트 생성 (NASDAQ 즉시 표시용)
function buildIntradayFromQuote(q) {
  const price = q.price;
  if (price == null) return null;
  const change = q.change ?? 0;
  const prev = change !== 0 ? price - change : price;
  const meta = {
    regularMarketPrice: price,
    chartPreviousClose: prev,
    previousClose: prev,
  };
  return parseIntradayResult({
    meta,
    timestamp: [],
    indicators: { quote: [{}] },
  });
}

// winner 확보 후 4종목 intraday 병렬 fetch
async function fetchIntradayParallel(symbols) {
  const entries = await Promise.all(
    symbols.map(async (symbol) => {
      const sym = symbol.toUpperCase();
      try {
        return [sym, await fetchIntradayChart(symbol, { parallel: true })];
      } catch (e) {
        return [sym, { error: e }];
      }
    })
  );
  return Object.fromEntries(entries);
}

async function warmProxyViaQuote(symbols) {
  if (hasProxyWinner()) return;
  const sym = encodeURIComponent(symbols[0].toUpperCase());
  await stkFetchQueued(`${YF_Q_BASE}?symbols=${sym}`);
}

// 4종목 시세 1회 요청 (가격·등락 즉시 표시 + 프록시 warm-up)
async function fetchIndexQuotes(symbols) {
  const list = symbols.map(s => encodeURIComponent(s.toUpperCase())).join(',');
  const url = `${YF_Q_BASE}?symbols=${list}`;
  const json = await stkFetchQueued(url);
  return (json?.quoteResponse?.result || []).map(q => ({
    symbol: q.symbol,
    price: q.regularMarketPrice,
    change: q.regularMarketChange,
    changePct: q.regularMarketChangePercent,
    marketTime: q.regularMarketTime,
  }));
}

function syntheticBarsFromMeta(meta) {
  const price = meta.regularMarketPrice;
  const prev = meta.chartPreviousClose ?? meta.previousClose;
  if (price == null) return [];

  const start = prev ?? price;
  const now = Date.now();
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const t = new Date(now - (7 - i) * 3600000).toISOString();
    const v = start + (price - start) * (i / 7);
    pts.push({ datetime: t, open: v, high: v, low: v, close: v, volume: 0 });
  }
  return pts;
}

function parseIntradayResult(result) {
  const meta = result.meta || {};
  const ts = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const bars = [];

  for (let i = 0; i < ts.length; i++) {
    const close = q.close?.[i];
    if (close == null) continue;
    bars.push({
      datetime: new Date(ts[i] * 1000).toISOString(),
      open: q.open?.[i] ?? close,
      high: q.high?.[i] ?? close,
      low: q.low?.[i] ?? close,
      close,
      volume: q.volume?.[i] ?? 0,
    });
  }

  if (!bars.length) {
    bars.push(...syntheticBarsFromMeta(meta));
  }

  const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? bars[0]?.open ?? null;
  const last = bars[bars.length - 1];
  const change = prevClose != null && last ? last.close - prevClose : null;
  const changePct = prevClose && change != null ? (change / prevClose) * 100 : null;

  return {
    meta,
    bars,
    prevClose,
    last,
    change,
    changePct,
    delayed: true,
    marketState: meta.marketState || meta.currentTradingPeriod?.regular?.state || '',
  };
}

// ── 검색 캐시 (5분 TTL) + in-flight 중복 제거 ────────────────────
const _searchCache   = new Map(); // key → { t: timestamp, r: results }
const _searchInflight = new Map(); // key → Promise
const SEARCH_TTL = 5 * 60 * 1000;

// 종목 검색 (티커 자동완성)
async function searchSymbol(query) {
  if (!query) return [];
  const key = query.trim().toUpperCase();

  // 1) 캐시 히트
  const hit = _searchCache.get(key);
  if (hit && Date.now() - hit.t < SEARCH_TTL) return hit.r;

  // 2) 동일 쿼리 이미 요청 중이면 같은 Promise 재사용
  if (_searchInflight.has(key)) return _searchInflight.get(key);

  const promise = (async () => {
    const url = `${YF_SEARCH_BASE}?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`;
    try {
      const json = await stkFetchSmart(url);
      const results = (json.quotes || []).map(q => ({
        symbol: q.symbol,
        shortname: q.shortname,
        longname: q.longname,
        exchange: q.exchange,
        type: q.quoteType,
      }));
      _searchCache.set(key, { t: Date.now(), r: results });
      return results;
    } catch {
      return [];
    } finally {
      _searchInflight.delete(key);
    }
  })();

  _searchInflight.set(key, promise);
  return promise;
}

// ── 로컬 DB 즉시 검색 (0ms — 네트워크 없음) ──────────────────────
// 이름 매칭은 '단어 시작' 기준 (예: "de"가 "Index/Grade/FedEx" 중간에 매칭되는 노이즈 방지)
function _wordStartMatch(text, q) {
  if (!text) return false;
  if (text.startsWith(q)) return true;
  for (let i = 1; i < text.length; i++) {
    // 비영숫자(공백·구두점) 다음에서 시작하는 단어만 검사
    if (!/[a-z0-9]/.test(text[i - 1]) && text.startsWith(q, i)) return true;
  }
  return false;
}

function searchLocal(query, limit = 8) {
  if (!query || !window.SYMBOL_DB_LC) return [];
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const exact = [], prefix = [], word = [];

  for (const r of window.SYMBOL_DB_LC) {
    // 우선순위 1: 심볼 완전 일치
    if (r.symbolLC === q) {
      exact.push(r);
    }
    // 우선순위 2: 심볼 prefix 일치
    else if (r.symbolLC.startsWith(q)) {
      prefix.push(r);
    }
    // 우선순위 3: 이름의 단어 시작 일치 또는 한글 키워드 포함
    else if (_wordStartMatch(r.nameLC, q) || r.keywords.includes(q)) {
      word.push(r);
    }
  }

  // 짧은 심볼 우선 정렬
  const byLen = (a, b) => a.symbol.length - b.symbol.length;
  prefix.sort(byLen);
  word.sort(byLen);

  return [...exact, ...prefix, ...word].slice(0, limit).map(r => ({
    symbol:    r.symbol,
    shortname: r.name,
    longname:  r.name,
    exchange:  r.exchange,
    type:      r.type,
  }));
}

// 캐시 조회 (UI에서 즉시 사용 가능 여부 확인용)
function getCachedSearch(query) {
  if (!query) return null;
  const key = query.trim().toUpperCase();
  const hit = _searchCache.get(key);
  return hit && Date.now() - hit.t < SEARCH_TTL ? hit.r : null;
}

// ── 종목 펀더멘털 / 실적 (Finviz-style 데이터) ──────────────────
const YF_QS_BASE  = 'https://query2.finance.yahoo.com/v10/finance/quoteSummary';

const _qsCache = new Map(); // symbol → { t, data }
const QS_TTL = 10 * 60 * 1000;

async function fetchQuoteSummary(symbol) {
  const key = symbol.toUpperCase();
  const hit = _qsCache.get(key);
  if (hit && Date.now() - hit.t < QS_TTL) return hit.data;

  const modules = [
    'summaryDetail',
    'defaultKeyStatistics',
    'financialData',
    'assetProfile',
    'price',
    'earnings',
    'incomeStatementHistory',
    'incomeStatementHistoryQuarterly',
    'calendarEvents',
    'summaryProfile',
  ].join(',');

  // 항상 객체 반환 (실패해도 빈 객체) — 호출자가 if (!data) early-return 하지 않도록
  let data = {};

  // 전체 시간 예산(budget) 가드 — Yahoo가 막히면 각 시도가 길게 hang하므로
  // 누적 시간을 ~6초로 제한. 각 시도 타임아웃 = min(4s, 남은 예산).
  const TOTAL_BUDGET = 6000;
  const startedAt = Date.now();
  const remaining = () => TOTAL_BUDGET - (Date.now() - startedAt);
  const qsRace = (url) => fetchWithTimeout(stkFetchRace(url), Math.min(4000, Math.max(600, remaining())));
  const hasBudget = () => remaining() > 800;
  let yahooDead = false; // v10이 죽었다는 신호 (예외 또는 빈 응답)

  // 시도 1: v10 quoteSummary (query2)
  try {
    const url = `${YF_QS_BASE}/${encodeURIComponent(symbol)}?modules=${modules}`;
    const json = await qsRace(url);
    const r = json?.quoteSummary?.result?.[0];
    if (r) Object.assign(data, r);
    else yahooDead = true; // 200이지만 result 없음 → v10 잠김
  } catch (e) {
    console.warn('[QS] v10 failed:', e.message);
    yahooDead = true;
  }

  // 시도 2: v10 (query1 도메인) — 시도1이 '부분적으로라도' 작동했을 때만 재시도
  // (v10이 죽었으면 같은 엔드포인트 재시도는 시간 낭비 → 스킵)
  if (!yahooDead && !data.summaryDetail && hasBudget()) {
    try {
      const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}`;
      const json = await qsRace(url);
      const r = json?.quoteSummary?.result?.[0];
      if (r) Object.assign(data, r);
    } catch (e) { /* */ }
  }

  // 시도 3: v7 quote (가벼운 핵심 지표 — 다른 엔드포인트라 v10이 죽어도 종종 동작)
  if (hasBudget()) {
    try {
      const url7 = `${YF_Q_BASE}?symbols=${encodeURIComponent(symbol)}`;
      const j7   = await qsRace(url7);
      const q7   = j7?.quoteResponse?.result?.[0];
      if (q7) data._v7 = { ...(data._v7 || {}), ...q7 };
    } catch (e) { /* */ }
  }

  // 시도 4: options 엔드포인트 (응답 안에 quote 객체 포함 — 우회 백업)
  if (!data._v7 && hasBudget()) {
    try {
      const urlOpt = `https://query2.finance.yahoo.com/v7/finance/options/${encodeURIComponent(symbol)}`;
      const jOpt   = await qsRace(urlOpt);
      const qOpt   = jOpt?.optionChain?.result?.[0]?.quote;
      if (qOpt) data._v7 = qOpt;
    } catch (e) { /* */ }
  }

  _qsCache.set(key, { t: Date.now(), data });
  return data;
}

window.StockSearch = {
  chart: fetchStockChart,
  intraday: fetchIntradayChart,
  intradayParallel: fetchIntradayParallel,
  intradayFromQuote: buildIntradayFromQuote,
  indexQuotes: fetchIndexQuotes,
  warmProxyViaQuote,
  hasProxyWinner,
  whenProxyWinner,
  intradayCached: getIntradayCached,
  clearIntradayCache,
  clearChartCache,
  fetchJson: stkFetchSmart,
  search: searchSymbol,
  searchLocal,
  getCached: getCachedSearch,
  quoteSummary: fetchQuoteSummary,
};
