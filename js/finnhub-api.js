// ============================================
//  Finnhub API 클라이언트 (펀더멘털 데이터)
//  https://finnhub.io/docs/api
// ============================================

const FH_BASE = 'https://finnhub.io/api/v1';
const FH_CACHE = new Map();    // path → { t, data }
const FH_INFLIGHT = new Map(); // path → Promise (동시 중복 요청 합침)
const FH_CACHE_TTL = 10 * 60 * 1000; // 10분

// ── API 키 관리 ─────────────────────────────────────────────
function getFinnhubKey() {
  return localStorage.getItem('finnhub_key') || '';
}
function setFinnhubKey(key) {
  if (key) localStorage.setItem('finnhub_key', key.trim());
  else     localStorage.removeItem('finnhub_key');
  FH_CACHE.clear(); // 키 변경 시 캐시 무효화
}
function hasFinnhubKey() {
  return !!getFinnhubKey();
}
// localStorage에 사용자 키가 별도로 저장되어 있는지
function hasUserFinnhubKey() {
  return !!localStorage.getItem('finnhub_key');
}

// ── 기본 fetch (CORS 직접 호출, 프록시 불필요) ───────────────
async function fhFetch(path, params = {}) {
  const key = getFinnhubKey();
  if (!key) throw new Error('NO_KEY');

  const cacheKey = `${path}?${JSON.stringify(params)}`;
  const hit = FH_CACHE.get(cacheKey);
  if (hit && Date.now() - hit.t < FH_CACHE_TTL) return hit.data;

  // 동일 요청이 이미 진행 중이면 같은 Promise 재사용 (선행 prewarm + 렌더 호출이 1요청으로 합쳐짐)
  if (FH_INFLIGHT.has(cacheKey)) return FH_INFLIGHT.get(cacheKey);

  const promise = (async () => {
    const qs = new URLSearchParams({ ...params, token: key }).toString();
    const res = await fetch(`${FH_BASE}${path}?${qs}`);

    if (res.status === 401) {
      console.warn(`[Finnhub] 401 Unauthorized for ${path} — 키가 유효하지 않습니다`);
      throw new Error('INVALID_KEY');
    }
    if (res.status === 403) {
      // 403은 보통 "premium 전용 엔드포인트" — 키는 유효
      console.warn(`[Finnhub] 403 ${path} — 무료 티어에서 접근 불가 (premium 전용)`);
      throw new Error('PREMIUM_ONLY');
    }
    if (res.status === 429) throw new Error('RATE_LIMIT');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    FH_CACHE.set(cacheKey, { t: Date.now(), data });
    return data;
  })();

  FH_INFLIGHT.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    FH_INFLIGHT.delete(cacheKey);
  }
}

// ── 개별 엔드포인트 ──────────────────────────────────────────
const fhProfile        = (symbol) => fhFetch('/stock/profile2',      { symbol });
const fhMetrics        = (symbol) => fhFetch('/stock/metric',        { symbol, metric: 'all' });
const fhQuote          = (symbol) => fhFetch('/quote',               { symbol });
const fhEarnings       = (symbol) => fhFetch('/stock/earnings',      { symbol });
const fhPriceTarget    = (symbol) => fhFetch('/stock/price-target',  { symbol });
const fhRecommendation = (symbol) => fhFetch('/stock/recommendation',{ symbol });
const fhEconomicCalendar = (from, to) => fhFetch('/calendar/economic', { from, to });
const fhCompanyNews      = (symbol, from, to) => fhFetch('/company-news', { symbol, from, to }); // 무료
const fhEarningsCalendar = (from, to) => fhFetch('/calendar/earnings', { from, to });            // 무료

const _safeCore = (p) => p.catch((e) => {
  if (e.message === 'NO_KEY' || e.message === 'INVALID_KEY' || e.message === 'RATE_LIMIT') throw e;
  return null;
});
const _safeOpt = (p) => p.catch(() => null);

// ── Phase 1: 핵심 데이터 (3개 엔드포인트) — 즉시 렌더 가능 ─────
async function fhCoreData(symbol) {
  const [profile, metric, quote] = await Promise.all([
    _safeCore(fhProfile(symbol)),
    _safeCore(fhMetrics(symbol)),
    _safeCore(fhQuote(symbol)),
  ]);
  return { profile, metric, quote, _source: 'finnhub' };
}

// ── Phase 2: 부가 데이터 (실적·타겟·추천) — 백그라운드 ────────
async function fhExtraData(symbol) {
  // price-target / recommendation 은 premium 전용 → 무료(기본) 키에서는 항상 403.
  // 사용자 키가 있을 때만 시도해 불필요한 실패 요청 2개와 콘솔 스팸 제거.
  const premium = hasUserFinnhubKey();
  const [earnings, priceTarget, recommendation] = await Promise.all([
    _safeCore(fhEarnings(symbol)),                                      // 무료
    premium ? _safeOpt(fhPriceTarget(symbol))   : Promise.resolve(null),
    premium ? _safeOpt(fhRecommendation(symbol)) : Promise.resolve(null),
  ]);
  return { earnings, priceTarget, recommendation };
}

// ── 통합 (호환성 유지) ───────────────────────────────────────
async function fhFullData(symbol) {
  const [core, extra] = await Promise.all([
    fhCoreData(symbol),
    fhExtraData(symbol),
  ]);
  return { ...core, ...extra };
}

window.Finnhub = {
  getKey:       getFinnhubKey,
  setKey:       setFinnhubKey,
  hasKey:       hasFinnhubKey,
  profile:      fhProfile,
  metrics:      fhMetrics,
  quote:        fhQuote,
  earnings:     fhEarnings,
  priceTarget:  fhPriceTarget,
  recommendation: fhRecommendation,
  economicCalendar: fhEconomicCalendar,
  companyNews:      fhCompanyNews,
  earningsCalendar: fhEarningsCalendar,
  fullData:     fhFullData,
  coreData:     fhCoreData,
  extraData:    fhExtraData,
};
