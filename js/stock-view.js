// ============================================
//  종목 상세 뷰 (#/s/<symbol>)
//  사용: StockView.load(symbol), StockView.invalidateFundamentals()
// ============================================

// 현재 종목 차트 데이터 보관 (기술적 지표 토글 시 재요청 없이 재렌더)
let _stkSeries = null;
let _stkMeta = null;
let _stkSymbol = null;

// 가격 차트 렌더 — SMA/거래량 토글 상태를 읽어 반영
function renderStockPriceChart() {
  if (!_stkSeries) return;
  const smas = [];
  if ($('opt-sma20')?.checked)  smas.push({ period: 20,  color: '#f59e0b' });
  if ($('opt-sma50')?.checked)  smas.push({ period: 50,  color: '#7c3aed' });
  if ($('opt-sma200')?.checked) smas.push({ period: 200, color: '#16a34a' });
  ChartRenderer.priceChart('stock-chart', {
    series: _stkSeries,
    label: _stkMeta?.symbol || _stkSymbol,
    unit: _stkMeta?.currency || '',
    timeUnit: pickTimeUnit(STATE.stockRange),
    smas,
    showVolume: !!$('opt-volume')?.checked,
  });
}

async function loadStock(symbol) {
  STATE.view = 'stock';
  STATE.stockSymbol = symbol;
  clearNavActive();
  show('stock-view');
  $('stk-title').textContent = symbol;
  $('stk-desc').textContent = '데이터 로딩 중…';
  $('stk-stats').innerHTML = '';
  $('stk-meta').innerHTML = '';
  $('stk-table').querySelector('tbody').innerHTML = '';
  if (window.Watchlist) Watchlist.renderStar(symbol);

  showLoading(true);

  // 펀더멘털 fetch를 차트와 '동시에' 선행 — Finnhub in-flight dedup으로 중복 방지.
  // 차트가 렌더될 즈음 coreData가 이미 도착해 펀더멘털 그리드가 곧바로 채워짐.
  if (Finnhub.hasKey()) { void Finnhub.coreData(symbol).catch(() => {}); }

  try {
    // 차트용 데이터(선택 범위) + 테이블용 일별 데이터(항상 1y/1d) 병렬 요청
    const isDaily = ['1mo', '3mo', '6mo', '1y'].includes(STATE.stockRange);
    const [{ meta, series }, dailyResult] = await Promise.all([
      StockSearch.chart(symbol, STATE.stockRange),
      // 이미 일별 범위면 재요청 생략, 아니면 1y 일별 별도 요청
      isDaily ? Promise.resolve(null) : StockSearch.chart(symbol, '1y'),
    ]);
    if (!series.length) throw new Error('가격 데이터가 없습니다');

    // 테이블에 쓸 일별 시리즈: 선택 범위가 일별이면 그대로, 아니면 별도 1y 호출 결과
    const dailySeries = isDaily ? series : (dailyResult?.series ?? series);

    const nm = meta.longName || meta.shortName || symbol;
    $('stk-title').textContent = `${nm} (${meta.symbol || symbol})`;
    $('stk-desc').textContent = `${meta.fullExchangeName || meta.exchangeName || ''} · ${meta.instrumentType || ''} · ${meta.currency || ''}`;

    // 통계 카드 — 항상 최신 일별 데이터 기준
    const last = dailySeries[dailySeries.length - 1];
    const prev = dailySeries[dailySeries.length - 2];
    const chg    = prev ? last.value - prev.value : 0;
    const chgPct = prev ? (chg / prev.value) * 100 : 0;
    const yearAgoDate = new Date(last.date);
    yearAgoDate.setFullYear(yearAgoDate.getFullYear() - 1);
    const yearAgo = dailySeries.find(s => new Date(s.date) >= yearAgoDate) || dailySeries[0];
    const yoyPct  = yearAgo ? ((last.value - yearAgo.value) / yearAgo.value) * 100 : null;

    const stat = (label, value, sub, dir) => `
      <div class="stat-card">
        <div class="stat-label">${label}</div>
        <div class="stat-value">${value}</div>
        ${sub ? `<div class="stat-sub ${dir || ''}">${sub}</div>` : ''}
      </div>`;
    const dir = (v) => v >= 0 ? 'up' : 'down';
    $('stk-stats').innerHTML = [
      stat('현재가',   last.value.toFixed(2), last.date),
      stat('전일 대비', `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}`,
           `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`, dir(chg)),
      stat('1년 대비', yoyPct != null ? `${yoyPct >= 0 ? '+' : ''}${yoyPct.toFixed(2)}%` : '—', '', dir(yoyPct || 0)),
      stat('52주 고가', (meta.fiftyTwoWeekHigh || Math.max(...dailySeries.map(s => s.value))).toFixed(2), ''),
      stat('52주 저가', (meta.fiftyTwoWeekLow  || Math.min(...dailySeries.map(s => s.value))).toFixed(2), ''),
    ].join('');

    // 차트 — 선택한 범위 데이터 사용 (SMA/거래량 토글 반영)
    _stkSeries = series; _stkMeta = meta; _stkSymbol = symbol;
    renderStockPriceChart();

    // 메타 정보
    $('stk-meta').innerHTML = [
      ['심볼',    meta.symbol || symbol],
      ['종류',    meta.instrumentType || '—'],
      ['거래소',  meta.fullExchangeName || meta.exchangeName || '—'],
      ['통화',    meta.currency || '—'],
      ['시간대',  meta.exchangeTimezoneName || '—'],
      ['일중 고가', meta.regularMarketDayHigh?.toFixed(2) || '—'],
      ['일중 저가', meta.regularMarketDayLow?.toFixed(2)  || '—'],
      ['거래량',  meta.regularMarketVolume ? meta.regularMarketVolume.toLocaleString() : '—'],
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

    // 최근 가격 테이블 — 항상 일별(1y) 데이터의 마지막 10거래일
    // 11개를 가져와서 10개만 표시, 11번째(가장 오래된)는 첫 행의 변동% 기준값으로만 사용
    const tbody = $('stk-table').querySelector('tbody');
    const last11 = dailySeries.slice(-11);          // 11개: [ref, d1, d2, ..., d10]
    const refPoint = last11[0];                     // 변동% 기준용 (표시 안 함)
    const displayRows = last11.slice(1).reverse();  // 10개를 최신순으로

    tbody.innerHTML = displayRows.map((s, i) => {
      // 다음(더 오래된) 행: 테이블 내에 있으면 그것, 없으면 refPoint
      const p = displayRows[i + 1] ?? refPoint;
      const c = p ? ((s.value - p.value) / p.value) * 100 : null;
      return `<tr>
        <td>${s.date}</td>
        <td>${s.value.toFixed(2)}</td>
        <td class="${c == null ? '' : (c >= 0 ? 'up' : 'down')}">${c == null ? '—' : `${c >= 0 ? '+' : ''}${c.toFixed(2)}%`}</td>
        <td>${s.volume ? s.volume.toLocaleString() : '—'}</td>
      </tr>`;
    }).join('');

    // ── 펀더멘털 / 실적 데이터 (best-effort, 실패해도 차트는 정상) ──
    loadStockFundamentals(symbol, meta);
    // ── 종목 뉴스 (best-effort) ──
    loadStockNews(symbol);
  } catch (e) {
    console.error(e);
    toast('종목 로드 실패: ' + e.message, 'error');
    $('stk-desc').textContent = '오류 발생';
  } finally {
    showLoading(false);
  }
}

// ── 종목 뉴스 (Finnhub /company-news) ─────────────────────────
function fmtNewsDate(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const diffH = (Date.now() - d.getTime()) / 3600000;
  if (diffH < 24) return `${Math.max(1, Math.round(diffH))}시간 전`;
  return d.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

async function loadStockNews(symbol) {
  const card = $('stk-news-card');
  const list = $('stk-news-list');
  if (!card || !list) return;
  if (!Finnhub.hasKey()) { card.style.display = 'none'; return; }

  card.style.display = 'block';
  list.innerHTML = '<p class="dash-loading">뉴스 로딩 중…</p>';
  try {
    const to = new Date();
    const from = new Date(); from.setDate(to.getDate() - 14);
    const iso = (d) => d.toISOString().slice(0, 10);
    const news = await Finnhub.companyNews(symbol, iso(from), iso(to));
    const items = (news || []).filter(n => n.headline && n.url).slice(0, 8);
    if (!items.length) { card.style.display = 'none'; return; }
    list.innerHTML = items.map(n => `
      <a class="news-item" href="${n.url}" target="_blank" rel="noopener">
        ${n.image ? `<img class="news-thumb" src="${n.image}" loading="lazy" alt="" onerror="this.remove()">` : ''}
        <div class="news-body">
          <div class="news-headline">${escapeHtml(n.headline)}</div>
          <div class="news-meta">${escapeHtml(n.source || '')} · ${fmtNewsDate(n.datetime)}</div>
        </div>
      </a>
    `).join('');
  } catch (e) {
    console.warn('[StockNews]', e);
    card.style.display = 'none';
  }
}

// ── Wikipedia 기업 소개 ───────────────────────────────────────
const _wikiCache = new Map(); // query → result

// 단일 query에 대해 위키 검색 + 요약 조회
async function _attemptWiki(q) {
  const searchUrl =
    `https://en.wikipedia.org/w/api.php?action=opensearch` +
    `&search=${encodeURIComponent(q)}&limit=3&namespace=0&format=json&origin=*`;
  const search = await fetch(searchUrl).then(r => r.json());
  const titles = search?.[1] || [];
  if (!titles.length) throw new Error('no titles');

  // 후보 제목들의 summary를 모두 병렬 조회
  const sumPromises = titles.map(title =>
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`)
      .then(r => r.json())
      .then(s => {
        if (s.type === 'disambiguation' || !s.extract) throw new Error('invalid');
        return {
          title:   s.title,
          extract: s.extract,
          url:     s.content_urls?.desktop?.page,
        };
      })
  );
  return Promise.any(sumPromises);
}

async function fetchCompanyWiki(query) {
  if (!query) return null;
  const key = query.toLowerCase();
  if (_wikiCache.has(key)) return _wikiCache.get(key);

  // 다양한 회사명 변형으로 시도 (Inc., Corp., Ltd. 제거 등)
  const variations = [
    query,
    query.replace(/,?\s*(Inc|Incorporated)\.?$/i, '').trim(),
    query.replace(/,?\s*Corp(oration)?\.?$/i, '').trim(),
    query.replace(/,?\s*Co\.?$/i, '').trim(),
    query.replace(/,?\s*Ltd\.?$/i, '').trim(),
    query.replace(/,?\s*Holdings?$/i, '').trim(),
    query.replace(/\s*\([^)]*\)$/, '').trim(),
  ];
  const unique = [...new Set(variations)].filter(Boolean);

  // 모든 변형을 병렬 레이스 — 가장 먼저 매칭되는 것 사용
  try {
    const result = await Promise.any(unique.map(q => _attemptWiki(q)));
    _wikiCache.set(key, result);
    return result;
  } catch {
    _wikiCache.set(key, null); // 실패도 캐시 (재요청 방지)
    return null;
  }
}

async function renderCompanyAbout(name) {
  const about = $('stk-about');
  if (!about) return;
  const textEl = about.querySelector('.stk-about-text');
  const linkEl = about.querySelector('.stk-about-link');

  // 로딩 상태
  about.style.display = 'block';
  textEl.textContent = '기업 정보 로딩 중...';
  textEl.classList.add('is-loading');
  linkEl.style.display = 'none';

  const wiki = await fetchCompanyWiki(name);
  textEl.classList.remove('is-loading');

  if (!wiki) {
    about.style.display = 'none';
    return;
  }

  textEl.textContent = wiki.extract;
  if (wiki.url) {
    linkEl.href = wiki.url;
    linkEl.textContent = `Wikipedia에서 더 보기 — ${wiki.title} ↗`;
    linkEl.style.display = 'inline-block';
  }
}

// ── Finviz-스타일 펀더멘털 로딩 ───────────────────────────────
let _lastFundSymbol = null;
let _lastFundData = null;

function invalidateFundamentals() {
  _lastFundSymbol = null;
  _lastFundData = null;
}

async function loadStockFundamentals(symbol, chartMeta) {
  // 같은 심볼 재호출 시 캐시 데이터 사용 (range 변경에도 재요청 안 함)
  if (_lastFundSymbol === symbol && _lastFundData) {
    renderStockMetrics(_lastFundData, chartMeta);
    renderStockFinancials(_lastFundData, 'annual');
    bindFinTimeframe(_lastFundData);
    renderStockSummary(_lastFundData);
    const cachedName =
      _lastFundData.profile?.name ||
      _lastFundData.price?.longName ||
      chartMeta?.longName ||
      chartMeta?.shortName ||
      symbol;
    renderCompanyAbout(cachedName);
    return;
  }

  // 카드 일단 숨김 (이전 종목 데이터 잔상 방지)
  $('stk-metrics-card').style.display = 'none';
  $('stk-fin-card').style.display = 'none';
  $('stk-summary-card').style.display = 'none';

  let data = {};

  // ===== Phase 1: 핵심 데이터 (3개 엔드포인트) 먼저 가져와 즉시 렌더 =====
  if (Finnhub.hasKey()) {
    try {
      data = await Finnhub.coreData(symbol);
    } catch (e) {
      if (e.message === 'INVALID_KEY')   toast('Finnhub API 키가 올바르지 않습니다.', 'error');
      else if (e.message === 'RATE_LIMIT') toast('Finnhub 호출 한도 초과 (60req/분)', 'error');
      else console.warn('Finnhub 실패:', e);
    }
  }

  // Finnhub 핵심도 실패하면 Yahoo 폴백
  if (!data.profile && !data.metric) {
    const yahooData = (await StockSearch.quoteSummary(symbol)) || {};
    data = { ...data, ...yahooData };
  }

  _lastFundSymbol = symbol;
  _lastFundData = data;

  // 즉시 렌더 (지표 + 회사소개)
  renderStockMetrics(data, chartMeta);
  renderStockSummary(data);

  const companyName =
    data.profile?.name ||
    data.price?.longName ||
    data.assetProfile?.name ||
    chartMeta?.longName ||
    chartMeta?.shortName ||
    symbol;
  renderCompanyAbout(companyName);

  // ===== Phase 2: 부가 데이터 (실적·타겟·추천) — 백그라운드 =====
  if (Finnhub.hasKey() && data._source === 'finnhub') {
    Finnhub.extraData(symbol).then((extras) => {
      // 심볼이 그 사이 바뀌었으면 무시
      if (_lastFundSymbol !== symbol) return;
      Object.assign(data, extras);
      _lastFundData = data;
      // 실적 차트 + 타겟가 등 보강된 지표 다시 렌더
      renderStockFinancials(data, 'annual');
      bindFinTimeframe(data);
      renderStockMetrics(data, chartMeta);
    }).catch(() => {});
  } else {
    // Yahoo 모드는 실적 데이터가 이미 있음 (있다면)
    renderStockFinancials(data, 'annual');
    bindFinTimeframe(data);
  }
}

// ── 헬퍼: 안전 raw 값 추출 + 포맷 ─────────────────────────────
function _raw(obj, key) {
  const v = obj?.[key];
  if (v == null) return null;
  if (typeof v === 'object' && 'raw' in v) return v.raw;
  if (typeof v === 'number') return v;
  return null;
}
function _fmtBig(v) {
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  const abs = Math.abs(v);
  if (abs >= 1e12) return (v / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9)  return (v / 1e9).toFixed(2)  + 'B';
  if (abs >= 1e6)  return (v / 1e6).toFixed(2)  + 'M';
  if (abs >= 1e3)  return (v / 1e3).toFixed(2)  + 'K';
  return v.toFixed(2);
}
function _fmtNum2(v) {
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  return v.toFixed(2);
}
function _fmtPct(v) {
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  const pct = v * 100;
  const cls = pct >= 0 ? 'fv-up' : 'fv-down';
  return `<span class="${cls}">${pct.toFixed(2)}%</span>`;
}
function _fmtPctNoColor(v) {
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  return (v * 100).toFixed(2) + '%';
}
function _fmtDate(ts) {
  if (!ts) return '<span class="fv-na">—</span>';
  const d = new Date(ts * 1000);
  return d.toISOString().slice(0, 10);
}
function _fmtRecom(v) {
  // 1=Strong Buy, 2=Buy, 3=Hold, 4=Sell, 5=Strong Sell
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  const label = v < 1.5 ? 'Strong Buy' :
                v < 2.5 ? 'Buy' :
                v < 3.5 ? 'Hold' :
                v < 4.5 ? 'Sell' : 'Strong Sell';
  const cls = v < 2.5 ? 'fv-up' : (v < 3.5 ? '' : 'fv-down');
  return `<span class="${cls}">${v.toFixed(2)} (${label})</span>`;
}

// ── 주요 지표 그리드 렌더링 ───────────────────────────────────
function renderStockMetrics(data, chartMeta) {
  // Finnhub 데이터가 있으면 그쪽으로 분기
  if (data._source === 'finnhub' && (data.metric || data.profile)) {
    renderFinnhubMetrics(data, chartMeta);
    return;
  }

  const sd = data.summaryDetail || {};
  const ks = data.defaultKeyStatistics || {};
  const fd = data.financialData || {};
  const ap = data.assetProfile || data.summaryProfile || {};
  const v7 = data._v7 || {};

  // v10 우선, 없으면 v7 / chartMeta 폴백
  const get = (...candidates) => {
    for (const c of candidates) if (c != null && !isNaN(c)) return c;
    return null;
  };

  // 펀더멘털 데이터 존재 여부 확인
  const hasFund = !!(
    Object.keys(sd).length ||
    Object.keys(ks).length ||
    Object.keys(fd).length ||
    Object.keys(v7).length
  );

  // 프로필 영역
  const profile = $('stk-profile');
  const profileBits = [];
  if (ap.sector)              profileBits.push(`<span><strong>섹터:</strong> ${ap.sector}</span>`);
  if (ap.industry)            profileBits.push(`<span><strong>산업:</strong> ${ap.industry}</span>`);
  if (ap.country)             profileBits.push(`<span><strong>국가:</strong> ${ap.country}</span>`);
  if (ap.fullTimeEmployees)   profileBits.push(`<span><strong>직원수:</strong> ${ap.fullTimeEmployees.toLocaleString()}</span>`);
  if (ap.website)             profileBits.push(`<a href="${ap.website}" target="_blank" rel="noopener">${ap.website} ↗</a>`);
  if (!hasFund) {
    profileBits.push('<span style="color: var(--warn); font-weight: 600">⚠️ 펀더멘털 데이터 미제공 (지수·환율이거나 Yahoo API 인증 제한)</span>');
  }
  profile.innerHTML = profileBits.join(' · ') || '';

  // 펀더멘털이 없으면 차트 meta 기반의 간소 그리드만 표시
  if (!hasFund) {
    const cm = chartMeta || {};
    const minimalCells = [
      ['Price',          _fmtNum2(cm.regularMarketPrice)],
      ['Prev Close',     _fmtNum2(cm.chartPreviousClose ?? cm.previousClose)],
      ['Day High',       _fmtNum2(cm.regularMarketDayHigh)],
      ['Day Low',        _fmtNum2(cm.regularMarketDayLow)],
      ['52W High',       _fmtNum2(cm.fiftyTwoWeekHigh)],
      ['52W Low',        _fmtNum2(cm.fiftyTwoWeekLow)],
      ['Volume',         _fmtBig(cm.regularMarketVolume)],
      ['Currency',       cm.currency || '<span class="fv-na">—</span>'],
      ['Exchange',       cm.exchangeName || cm.fullExchangeName || '<span class="fv-na">—</span>'],
      ['Instrument',     cm.instrumentType || '<span class="fv-na">—</span>'],
      ['Timezone',       cm.exchangeTimezoneName || '<span class="fv-na">—</span>'],
      ['First Trade',    cm.firstTradeDate ? _fmtDate(cm.firstTradeDate) : '<span class="fv-na">—</span>'],
    ];
    $('stk-metrics-grid').innerHTML = minimalCells.map(([label, value]) => `
      <div class="fv-cell">
        <span class="fv-label">${label}</span>
        <span class="fv-value">${value}</span>
      </div>
    `).join('');
    $('stk-metrics-card').style.display = 'block';
    return;
  }

  // 6×N 그리드 셀
  const cells = [
    ['Market Cap',     _fmtBig(get(_raw(sd, 'marketCap'), v7.marketCap))],
    ['Enterprise Val', _fmtBig(_raw(ks, 'enterpriseValue'))],
    ['Revenue (TTM)',  _fmtBig(_raw(fd, 'totalRevenue'))],
    ['EBITDA',         _fmtBig(_raw(fd, 'ebitda'))],
    ['Free Cash Flow', _fmtBig(_raw(fd, 'freeCashflow'))],
    ['Cash',           _fmtBig(_raw(fd, 'totalCash'))],

    ['P/E (TTM)',      _fmtNum2(get(_raw(sd, 'trailingPE'), v7.trailingPE))],
    ['Forward P/E',    _fmtNum2(get(_raw(sd, 'forwardPE'), v7.forwardPE))],
    ['PEG',            _fmtNum2(_raw(ks, 'pegRatio'))],
    ['P/S',            _fmtNum2(get(_raw(sd, 'priceToSalesTrailing12Months'), v7.priceToSales))],
    ['P/B',            _fmtNum2(get(_raw(ks, 'priceToBook'), v7.priceToBook))],
    ['EV/EBITDA',      _fmtNum2(_raw(ks, 'enterpriseToEbitda'))],

    ['EPS (TTM)',      _fmtNum2(get(_raw(ks, 'trailingEps'), v7.epsTrailingTwelveMonths))],
    ['EPS Forward',    _fmtNum2(get(_raw(ks, 'forwardEps'), v7.epsForward))],
    ['EPS Growth Q/Q', _fmtPct(_raw(ks, 'earningsQuarterlyGrowth'))],
    ['Rev Growth Y/Y', _fmtPct(_raw(fd, 'revenueGrowth'))],
    ['Profit Margin',  _fmtPct(_raw(fd, 'profitMargins'))],
    ['Op. Margin',     _fmtPct(_raw(fd, 'operatingMargins'))],

    ['Gross Margin',   _fmtPct(_raw(fd, 'grossMargins'))],
    ['ROE',            _fmtPct(_raw(fd, 'returnOnEquity'))],
    ['ROA',            _fmtPct(_raw(fd, 'returnOnAssets'))],
    ['Debt/Equity',    _fmtNum2(_raw(fd, 'debtToEquity'))],
    ['Current Ratio',  _fmtNum2(_raw(fd, 'currentRatio'))],
    ['Quick Ratio',    _fmtNum2(_raw(fd, 'quickRatio'))],

    ['Dividend Yield', _fmtPctNoColor(_raw(sd, 'dividendYield'))],
    ['Dividend Rate',  _fmtNum2(_raw(sd, 'dividendRate'))],
    ['Payout Ratio',   _fmtPctNoColor(_raw(sd, 'payoutRatio'))],
    ['Ex-Dividend',    _fmtDate(_raw(sd, 'exDividendDate'))],
    ['Beta',           _fmtNum2(get(_raw(sd, 'beta'), _raw(ks, 'beta')))],
    ['52W Change',     _fmtPct(_raw(ks, '52WeekChange'))],

    ['52W High',       _fmtNum2(get(_raw(sd, 'fiftyTwoWeekHigh'), v7.fiftyTwoWeekHigh, chartMeta?.fiftyTwoWeekHigh))],
    ['52W Low',        _fmtNum2(get(_raw(sd, 'fiftyTwoWeekLow'),  v7.fiftyTwoWeekLow,  chartMeta?.fiftyTwoWeekLow))],
    ['50D Avg',        _fmtNum2(get(_raw(sd, 'fiftyDayAverage'), v7.fiftyDayAverage))],
    ['200D Avg',       _fmtNum2(get(_raw(sd, 'twoHundredDayAverage'), v7.twoHundredDayAverage))],
    ['Day Range',      _formatRange(chartMeta?.regularMarketDayLow, chartMeta?.regularMarketDayHigh)],
    ['Avg Volume',     _fmtBig(get(_raw(sd, 'averageVolume'), v7.averageDailyVolume3Month))],

    ['Shs Outstand',   _fmtBig(get(_raw(ks, 'sharesOutstanding'), v7.sharesOutstanding))],
    ['Float',          _fmtBig(_raw(ks, 'floatShares'))],
    ['Insider %',      _fmtPctNoColor(_raw(ks, 'heldPercentInsiders'))],
    ['Inst %',         _fmtPctNoColor(_raw(ks, 'heldPercentInstitutions'))],
    ['Short Float %',  _fmtPctNoColor(_raw(ks, 'shortPercentOfFloat'))],
    ['Short Ratio',    _fmtNum2(_raw(ks, 'shortRatio'))],

    ['Target Price',   _fmtNum2(_raw(fd, 'targetMeanPrice'))],
    ['Target High',    _fmtNum2(_raw(fd, 'targetHighPrice'))],
    ['Target Low',     _fmtNum2(_raw(fd, 'targetLowPrice'))],
    ['Analysts',       _fmtNum2(_raw(fd, 'numberOfAnalystOpinions'))],
    ['Recom',          _fmtRecom(_raw(fd, 'recommendationMean'))],
    ['Earnings Date',  _formatEarningsDate(data.calendarEvents)],
  ];

  $('stk-metrics-grid').innerHTML = cells.map(([label, value]) => `
    <div class="fv-cell">
      <span class="fv-label">${label}</span>
      <span class="fv-value">${value}</span>
    </div>
  `).join('');

  $('stk-metrics-card').style.display = 'block';
}

function _formatRange(lo, hi) {
  if (lo == null || hi == null) return '<span class="fv-na">—</span>';
  return `${lo.toFixed(2)}–${hi.toFixed(2)}`;
}
function _formatEarningsDate(ce) {
  const eDates = ce?.earnings?.earningsDate;
  if (!eDates || !eDates.length) return '<span class="fv-na">—</span>';
  return _fmtDate(eDates[0]?.raw);
}

// ── 실적 막대 차트 (Annual / Quarterly) ───────────────────────
function renderStockFinancials(data, timeframe) {
  // Finnhub 데이터 분기
  if (data._source === 'finnhub') {
    renderFinnhubFinancials(data, timeframe);
    return;
  }

  const earnings = data.earnings;
  if (!earnings || !earnings.financialsChart && !earnings.earningsChart) {
    $('stk-fin-card').style.display = 'none';
    return;
  }
  // 아래는 Yahoo 형식
  if (!earnings) {
    $('stk-fin-card').style.display = 'none';
    return;
  }

  const fc = earnings.financialsChart || {};
  const ec = earnings.earningsChart || {};
  const periods = timeframe === 'annual'
    ? (fc.yearly || [])
    : (fc.quarterly || []);

  if (!periods.length && !ec.quarterly?.length) {
    $('stk-fin-card').style.display = 'none';
    return;
  }
  $('stk-fin-card').style.display = 'block';

  const labels   = periods.map(p => String(p.date));
  const revenues = periods.map(p => p.revenue?.raw ?? 0);
  const niVals   = periods.map(p => p.earnings?.raw ?? 0);

  ChartRenderer.bar('stk-rev-chart', labels, revenues, {
    color: '#7c3aed',
    format: (v) => '$' + ChartRenderer.fmtNum(v),
  });
  ChartRenderer.bar('stk-ni-chart', labels, niVals, {
    color: '#2563eb',
    format: (v) => '$' + ChartRenderer.fmtNum(v),
  });

  // EPS 차트
  if (timeframe === 'quarterly' && ec.quarterly?.length) {
    const epsLabels = ec.quarterly.map(q => q.date);
    const epsVals   = ec.quarterly.map(q => q.actual?.raw ?? 0);
    ChartRenderer.bar('stk-eps-chart', epsLabels, epsVals, {
      color: '#0891b2',
      format: (v) => '$' + v.toFixed(2),
    });
  } else if (timeframe === 'annual') {
    // 연간 EPS: incomeStatementHistory에서 추출
    const stmts = data.incomeStatementHistory?.incomeStatementHistory || [];
    if (stmts.length) {
      const arr = stmts.slice().reverse(); // 오래된 → 최신
      const epsLabels = arr.map(s => s.endDate?.fmt?.slice(0, 4) || '—');
      // dilutedEPS 직접 없으면 netIncome / sharesOutstanding 으로 근사
      const sharesOut = _raw(data.defaultKeyStatistics, 'sharesOutstanding') || 1;
      const epsVals = arr.map(s => {
        const direct = s.dilutedEPS?.raw;
        if (direct != null) return direct;
        const ni = s.netIncome?.raw;
        return ni != null ? ni / sharesOut : 0;
      });
      ChartRenderer.bar('stk-eps-chart', epsLabels, epsVals, {
        color: '#0891b2',
        format: (v) => '$' + v.toFixed(2),
      });
    } else {
      ChartRenderer.destroy('stk-eps-chart');
    }
  }
}

// ── Annual/Quarterly 토글 이벤트 ──────────────────────────────
let _finTfBound = false;
function bindFinTimeframe(data) {
  const tf = $('stk-fin-tf');
  if (!tf || _finTfBound) {
    // 이미 바인딩됨 — 데이터만 갱신
    return;
  }
  _finTfBound = true;
  tf.addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    tf.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    if (_lastFundData) renderStockFinancials(_lastFundData, e.target.dataset.tf);
  });
}

// ── 사업 개요 ──────────────────────────────────────────────────
function renderStockSummary(data) {
  // Finnhub은 longBusinessSummary 없음 — profile만 사용
  if (data._source === 'finnhub') {
    $('stk-summary-card').style.display = 'none';
    return;
  }
  const ap = data.assetProfile || data.summaryProfile || {};
  const txt = ap.longBusinessSummary;
  if (!txt) { $('stk-summary-card').style.display = 'none'; return; }
  $('stk-summary-text').textContent = txt;
  $('stk-summary-card').style.display = 'block';
}

// ──────────────────────────────────────────────────────────────
//  Finnhub 전용 렌더링
// ──────────────────────────────────────────────────────────────
function _fmtPctRaw(v) {
  // Finnhub은 이미 % 단위 (예: 160.09 = 160.09%)
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  const cls = v >= 0 ? 'fv-up' : 'fv-down';
  return `<span class="${cls}">${v.toFixed(2)}%</span>`;
}
function _fmtPctRawNoColor(v) {
  if (v == null || isNaN(v)) return '<span class="fv-na">—</span>';
  return v.toFixed(2) + '%';
}

function renderFinnhubMetrics(data, chartMeta) {
  const m  = data.metric?.metric || {};
  const p  = data.profile || {};
  const q  = data.quote || {};
  const pt = data.priceTarget || {};
  const rec = (data.recommendation && data.recommendation[0]) || null;

  // 프로필 영역
  const profile = $('stk-profile');
  const bits = [];
  if (p.finnhubIndustry) bits.push(`<span><strong>산업:</strong> ${p.finnhubIndustry}</span>`);
  if (p.country)         bits.push(`<span><strong>국가:</strong> ${p.country}</span>`);
  if (p.exchange)        bits.push(`<span><strong>거래소:</strong> ${p.exchange}</span>`);
  if (p.ipo)             bits.push(`<span><strong>IPO:</strong> ${p.ipo}</span>`);
  if (p.weburl)          bits.push(`<a href="${p.weburl}" target="_blank" rel="noopener">${p.weburl} ↗</a>`);
  profile.innerHTML = bits.join(' · ') || '';

  // Finnhub은 marketCapitalization / enterpriseValue 등을 백만 단위로 반환
  const mcap = m.marketCapitalization != null ? m.marketCapitalization * 1e6 : null;
  const ev   = m.enterpriseValue       != null ? m.enterpriseValue       * 1e6 : null;
  const shs  = p.shareOutstanding      != null ? p.shareOutstanding      * 1e6 : null;
  const vol  = m['10DayAverageTradingVolume'] != null ? m['10DayAverageTradingVolume'] * 1e6 : null;

  // 추천 평점 (Finnhub: strongBuy, buy, hold, sell, strongSell)
  const recStr = rec
    ? `B:${rec.strongBuy + rec.buy} H:${rec.hold} S:${rec.sell + rec.strongSell}`
    : '<span class="fv-na">—</span>';

  const cells = [
    // ===== 시가총액 / 규모 =====
    ['Market Cap',     _fmtBig(mcap)],
    ['Enterprise Val', _fmtBig(ev)],
    ['Shs Outstand',   _fmtBig(shs)],
    ['Avg Vol (10D)',  _fmtBig(vol)],
    ['Beta',           _fmtNum2(m.beta)],
    ['Recom (B/H/S)',  recStr],

    // ===== 밸류에이션 =====
    ['P/E (TTM)',      _fmtNum2(m.peTTM)],
    ['P/E Annual',     _fmtNum2(m.peNormalizedAnnual)],
    ['P/B',            _fmtNum2(m.pbAnnual ?? m.pbQuarterly)],
    ['P/S (TTM)',      _fmtNum2(m.psTTM)],
    ['EV/EBITDA',      _fmtNum2(m['currentEv/freeCashFlowTTM'])],
    ['P/FCF',          _fmtNum2(m.pfcfShareTTM)],

    // ===== EPS / 성장 =====
    ['EPS (TTM)',      _fmtNum2(m.epsTTM)],
    ['EPS Annual',     _fmtNum2(m.epsNormalizedAnnual)],
    ['EPS Growth Q/Q', _fmtPctRaw(m.epsGrowthQuarterlyYoy)],
    ['EPS Growth 3Y',  _fmtPctRaw(m.epsGrowth3Y)],
    ['EPS Growth 5Y',  _fmtPctRaw(m.epsGrowth5Y)],
    ['Rev Growth (5Y)',_fmtPctRaw(m.revenueGrowth5Y)],

    // ===== 마진 / 수익성 =====
    ['Gross Margin',   _fmtPctRawNoColor(m.grossMarginTTM)],
    ['Op. Margin',     _fmtPctRawNoColor(m.operatingMarginTTM)],
    ['Profit Margin',  _fmtPctRawNoColor(m.netProfitMarginTTM)],
    ['Pretax Margin',  _fmtPctRawNoColor(m.pretaxMarginTTM)],
    ['ROE (TTM)',      _fmtPctRaw(m.roeTTM)],
    ['ROA (TTM)',      _fmtPctRaw(m.roaTTM)],

    // ===== 재무 건전성 =====
    ['ROI (TTM)',      _fmtPctRaw(m.roiTTM)],
    ['Current Ratio',  _fmtNum2(m.currentRatioQuarterly)],
    ['Quick Ratio',    _fmtNum2(m.quickRatioAnnual)],
    ['Debt/Eq',        _fmtNum2(m['totalDebt/totalEquityQuarterly'])],
    ['LT Debt/Eq',     _fmtNum2(m['longTermDebt/equityQuarterly'])],
    ['Int. Coverage',  _fmtNum2(m.netInterestCoverageTTM)],

    // ===== 주당 데이터 =====
    ['Book/Share',     _fmtNum2(m.bookValuePerShareQuarterly ?? m.bookValuePerShareAnnual)],
    ['Cash/Share',     _fmtNum2(m.cashPerSharePerShareQuarterly ?? m.cashPerSharePerShareAnnual)],
    ['CashFlow/Share', _fmtNum2(m.cashFlowPerShareTTM)],
    ['Rev/Share',      _fmtNum2(m.revenuePerShareTTM)],
    ['EBITDA/Share',   _fmtNum2(m.ebitdPerShareTTM)],
    ['Tang.Book/Sh',   _fmtNum2(m.tangibleBookValuePerShareQuarterly)],

    // ===== 배당 =====
    ['Div Yield',      _fmtPctRawNoColor(m.currentDividendYieldTTM)],
    ['Div/Share',      _fmtNum2(m.dividendPerShareTTM)],
    ['Payout Ratio',   _fmtPctRawNoColor(m.payoutRatioTTM)],
    ['Div Growth 5Y',  _fmtPctRaw(m.dividendGrowthRate5Y)],
    ['Div Yield (Ann)',_fmtPctRawNoColor(m.dividendYieldIndicatedAnnual)],
    ['Div/Share (Ann)',_fmtNum2(m.dividendPerShareAnnual)],

    // ===== 52주 / 수익률 =====
    ['52W High',       _fmtNum2(m['52WeekHigh'])],
    ['52W Low',        _fmtNum2(m['52WeekLow'])],
    ['52W Return',     _fmtPctRaw(m['52WeekPriceReturnDaily'])],
    ['YTD Return',     _fmtPctRaw(m['yearToDatePriceReturnDaily'])],
    ['13W Return',     _fmtPctRaw(m['13WeekPriceReturnDaily'])],
    ['26W Return',     _fmtPctRaw(m['26WeekPriceReturnDaily'])],

    // ===== 현재 시세 + 시장 대비 =====
    ['Price',          _fmtNum2(q.c)],
    ['Open / PrevCl',  q.o != null && q.pc != null ? `${q.o.toFixed(2)} / ${q.pc.toFixed(2)}` : '<span class="fv-na">—</span>'],
    ['Day Range',      _formatRange(q.l, q.h)],
    ['Change',         q.dp != null ? `<span class="${q.dp >= 0 ? 'fv-up' : 'fv-down'}">${q.dp >= 0 ? '+' : ''}${q.dp.toFixed(2)}%</span>` : '<span class="fv-na">—</span>'],
    ['vs S&P500 (52W)',_fmtPctRaw(m['priceRelativeToS&P50052Week'])],
    ['5D Return',      _fmtPctRaw(m['5DayPriceReturnDaily'])],
  ];

  $('stk-metrics-grid').innerHTML = cells.map(([label, value]) => `
    <div class="fv-cell">
      <span class="fv-label">${label}</span>
      <span class="fv-value">${value}</span>
    </div>
  `).join('');

  $('stk-metrics-card').style.display = 'block';
}

// ── Finnhub 실적 막대 차트 ────────────────────────────────────
function renderFinnhubFinancials(data, timeframe) {
  const series   = data.metric?.series;
  const earnings = data.earnings; // 분기별 actual/estimate EPS
  if (!series && !earnings?.length) {
    $('stk-fin-card').style.display = 'none';
    return;
  }
  $('stk-fin-card').style.display = 'block';

  const periods = (timeframe === 'annual' ? series?.annual : series?.quarterly) || {};

  // ── EPS 차트 (분기는 /stock/earnings의 actual 우선 사용) ──
  if (timeframe === 'quarterly' && earnings && earnings.length) {
    const recent = earnings.slice(0, 8).reverse(); // 오래된 → 최신
    const labels = recent.map(e => `${e.year}Q${e.quarter}`);
    const values = recent.map(e => e.actual ?? 0);
    ChartRenderer.bar('stk-eps-chart', labels, values, {
      color: '#0891b2',
      format: (v) => '$' + v.toFixed(2),
    });
  } else if (periods.eps?.length) {
    const arr = periods.eps.slice(0, 8).reverse();
    const labels = arr.map(d => d.period.slice(0, timeframe === 'annual' ? 4 : 7));
    const values = arr.map(d => d.v);
    ChartRenderer.bar('stk-eps-chart', labels, values, {
      color: '#0891b2',
      format: (v) => '$' + v.toFixed(2),
    });
  } else {
    ChartRenderer.destroy('stk-eps-chart');
  }

  // ── Sales/Share 차트 ─────────────────────────────
  if (periods.salesPerShare?.length) {
    const arr = periods.salesPerShare.slice(0, 8).reverse();
    const labels = arr.map(d => d.period.slice(0, timeframe === 'annual' ? 4 : 7));
    const values = arr.map(d => d.v);
    ChartRenderer.bar('stk-rev-chart', labels, values, {
      color: '#7c3aed',
      format: (v) => '$' + v.toFixed(2) + '/주',
    });
    const titleEl = $('stk-rev-chart').closest('.fin-chart')?.querySelector('.fin-chart-title');
    if (titleEl) titleEl.textContent = '주당 매출 (Sales/Share)';
  } else {
    ChartRenderer.destroy('stk-rev-chart');
  }

  // ── 순마진 % 차트 ─────────────────────────────────
  if (periods.netMargin?.length) {
    const arr = periods.netMargin.slice(0, 8).reverse();
    const labels = arr.map(d => d.period.slice(0, timeframe === 'annual' ? 4 : 7));
    const values = arr.map(d => d.v);
    ChartRenderer.bar('stk-ni-chart', labels, values, {
      color: '#2563eb',
      format: (v) => v.toFixed(2) + '%',
    });
    const titleEl = $('stk-ni-chart').closest('.fin-chart')?.querySelector('.fin-chart-title');
    if (titleEl) titleEl.textContent = '순마진 (Net Margin %)';
  } else {
    ChartRenderer.destroy('stk-ni-chart');
  }
}

function pickTimeUnit(range) {
  if (['1mo', '3mo', '6mo'].includes(range)) return 'month';
  if (['1y', '2y'].includes(range)) return 'month';
  return 'year';
}

window.StockView = {
  load: loadStock,
  renderChart: renderStockPriceChart,
  invalidateFundamentals,
};
