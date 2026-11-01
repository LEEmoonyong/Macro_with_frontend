// ============================================
//  거시지표 상세 뷰 (#/i/<id>)
//  사용: IndicatorView.load(item), IndicatorView.renderChart()
// ============================================

async function ensureRecessions() {
  if (STATE.recessions) return;
  STATE.recessions = await FREDApi.recessions();
}

// ── 비교 지표 오버레이 상태 ──
let _compareItem = null;
let _compareObs = null;

function buildCompareList() {
  const dl = document.getElementById('compare-list');
  if (!dl || dl.dataset.built === '1' || typeof ITEM_INDEX === 'undefined') return;
  const opts = [];
  ITEM_INDEX.forEach((item, id) => {
    opts.push(`<option value="${escapeHtml(item.name)} (${id})"></option>`);
  });
  dl.innerHTML = opts.join('');
  dl.dataset.built = '1';
}

function updateCompareUI() {
  const clearBtn = document.getElementById('compare-clear');
  const input = document.getElementById('compare-input');
  if (clearBtn) clearBtn.style.display = _compareItem ? '' : 'none';
  if (input && !_compareItem) input.value = '';
}

async function setCompareSeries(idOrLabel) {
  // "이름 (ID)" 형식 또는 순수 ID에서 ID 추출
  let id = idOrLabel;
  const m = String(idOrLabel).match(/\(([^)]+)\)\s*$/);
  if (m) id = m[1];
  id = id.trim();
  const cmp = ITEM_INDEX.get(id);
  if (!cmp) { toast('지표를 찾을 수 없습니다: ' + id, 'error'); return; }
  if (cmp.id === STATE.currentItem?.id) { toast('같은 지표는 비교할 수 없습니다'); return; }

  try {
    _compareItem = cmp;
    _compareObs = await FREDApi.getSeries(cmp);
    renderIndicatorChart();
    updateCompareUI();
  } catch (e) {
    toast('비교 지표 로드 실패: ' + e.message, 'error');
    _compareItem = null; _compareObs = null;
  }
}

function clearCompareSeries() {
  _compareItem = null;
  _compareObs = null;
  renderIndicatorChart();
  updateCompareUI();
}

async function loadIndicator(item) {
  STATE.view = 'indicator';
  STATE.currentItem = item;
  show('indicator-view');
  $('ind-breadcrumb').textContent = `거시지표 · ${item.categoryName}`;
  $('ind-title').textContent = item.name;
  $('ind-desc').textContent = item.desc || '';
  $('fred-link').href = `https://fred.stlouisfed.org/series/${item.compute === 'yoy' ? item.base : item.id}`;
  $('data-table').querySelector('tbody').innerHTML = '';
  $('ind-stats').innerHTML = '';
  $('meta-list').innerHTML = '';
  $('macro-guide-card').style.display = 'none';
  $('macro-guide-title').textContent = '';
  $('macro-guide-sections').innerHTML = '';
  // 이전 지표의 차트/데이터 제거 — 로드 실패 시 잘못된 차트가 남는 것 방지
  STATE.currentObs = null;
  ChartRenderer.destroy('main-chart');

  // 새 지표 진입 시 비교 상태 초기화
  _compareItem = null;
  _compareObs = null;
  updateCompareUI();

  // active 메뉴 표시
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.toggle('active', n.dataset.catId === item.category);
  });

  showLoading(true);
  try {
    await ensureRecessions();
    const [obs, meta] = await Promise.all([
      FREDApi.getSeries(item),
      item.compute
        ? FREDApi.meta(item.base || item.id)
        : FREDApi.meta(item.id),
    ]);
    STATE.currentObs = obs;
    renderIndicatorChart();
    renderIndicatorStats(obs, item);
    renderIndicatorTable(obs, item);
    renderIndicatorMeta(meta, item);
    renderIndicatorGuide(meta, item);
  } catch (e) {
    console.error(e);
    toast('데이터 로드 실패: ' + e.message, 'error');
  } finally {
    showLoading(false);
  }
}

function renderIndicatorChart() {
  const obs = STATE.currentObs;
  const item = STATE.currentItem;
  if (!obs) return;

  // ── 비교 모드: 2개 시리즈를 dual-axis로 ──
  if (_compareItem && _compareObs) {
    const d1 = FREDApi.filterByRange(obs, STATE.currentRange);
    const d2 = FREDApi.filterByRange(_compareObs, STATE.currentRange);
    ChartRenderer.multiScale('main-chart', [
      { label: item.name, data: d1, color: '#2563eb', yAxisID: 'yA',
        format: (v) => ChartRenderer.fmtValue(v, item.unit) },
      { label: _compareItem.name, data: d2, color: '#dc2626', yAxisID: 'yB',
        format: (v) => ChartRenderer.fmtValue(v, _compareItem.unit) },
    ], {
      axes: [
        { id: 'yA', position: 'left',  color: '#2563eb' },
        { id: 'yB', position: 'right', color: '#dc2626' },
      ],
    });
    return;
  }

  let data = FREDApi.filterByRange(obs, STATE.currentRange);
  const yoyOn = $('opt-yoy').checked && !item.compute;
  if (yoyOn) data = FREDApi.transformYoY(obs).filter(d => {
    if (STATE.currentRange === 'MAX') return true;
    const years = parseInt(STATE.currentRange, 10);
    if (isNaN(years)) return true;
    const cutoff = new Date(obs[obs.length-1].date);
    cutoff.setFullYear(cutoff.getFullYear() - years);
    return new Date(d.date) >= cutoff;
  });
  const recessions = $('opt-recession').checked ? STATE.recessions : [];
  const unit = yoyOn ? '%' : item.unit;
  ChartRenderer.render('main-chart', [
    { label: item.name + (yoyOn ? ' (YoY %)' : ''), data, color: '#2563eb' },
  ], { unit, recessions, log: $('opt-log').checked });
}

function renderIndicatorStats(obs, item) {
  const stats = ChartRenderer.computeStats(obs);
  const wrap = $('ind-stats');
  const stat = (label, value, sub, dir) => `
    <div class="stat-card">
      <div class="stat-label">${label}</div>
      <div class="stat-value">${value}</div>
      ${sub ? `<div class="stat-sub ${dir || ''}">${sub}</div>` : ''}
    </div>`;
  const fmt = (v) => ChartRenderer.fmtValue(v, item.unit);
  const arrow = (v) => v == null ? '' : (v >= 0 ? '+' : '');
  const dir = (v) => v == null ? '' : (v >= 0 ? 'up' : 'down');
  wrap.innerHTML = [
    stat('최신값', fmt(stats.latest.value), stats.latest.date),
    stat('전기 대비', stats.chgPrev != null ? `${arrow(stats.chgPrev)}${fmt(stats.chgPrev)}` : '—',
         stats.chgPrevPct != null ? `${arrow(stats.chgPrevPct)}${stats.chgPrevPct.toFixed(2)}%` : '', dir(stats.chgPrev)),
    stat('전년 대비', stats.yoy != null ? `${arrow(stats.yoy)}${fmt(stats.yoy)}` : '—',
         stats.yoyPct != null ? `${arrow(stats.yoyPct)}${stats.yoyPct.toFixed(2)}%` : '', dir(stats.yoy)),
    stat('역대 최대', fmt(stats.max), ''),
    stat('역대 최소', fmt(stats.min), ''),
  ].join('');
}

function renderIndicatorTable(obs, item) {
  const tbody = $('data-table').querySelector('tbody');
  const displayCount = 12;
  const startIdx = Math.max(0, obs.length - displayCount);
  const rows = obs.slice(startIdx).reverse();

  tbody.innerHTML = rows.map((o, i) => {
    const obsIdx = obs.length - 1 - i;
    const prev = obsIdx > 0 ? obs[obsIdx - 1] : null;
    const chg = prev ? o.value - prev.value : null;
    const chgPct = prev && prev.value !== 0 ? (chg / Math.abs(prev.value)) * 100 : null;
    const cls = chg == null ? '' : (chg >= 0 ? 'up' : 'down');
    return `<tr>
      <td>${o.date}</td>
      <td>${ChartRenderer.fmtValue(o.value, item.unit)}</td>
      <td class="${cls}">${chgPct == null ? '—' : `${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}%`}</td>
    </tr>`;
  }).join('');
}

function renderIndicatorMeta(meta, item) {
  const dl = $('meta-list');
  const freqMap = { D: '일별', W: '주별', M: '월별', Q: '분기별', A: '연간' };
  const entries = [
    ['시리즈 ID', item.compute === 'yoy' ? `${item.base} (YoY 계산)` : item.id],
    ['카테고리', item.categoryName],
    ['단위', item.unit || '—'],
    ['빈도', freqMap[item.freq] || item.freq || '—'],
  ];
  if (meta) {
    if (meta.title) entries.push(['공식 명칭', escapeHtml(meta.title)]);
    entries.push(['공식 단위', meta.units || '—']);
    entries.push(['계절조정', meta.seasonal_adjustment_short || meta.seasonal_adjustment || '—']);
    entries.push(['갱신일', meta.last_updated || '—']);
    entries.push(['관측 기간', `${meta.observation_start} ~ ${meta.observation_end}`]);
    if (meta.popularity != null) entries.push(['FRED 인기도', String(meta.popularity)]);
  }
  dl.innerHTML = entries.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

function renderIndicatorGuide(meta, item) {
  const guide = typeof getMacroGuide === 'function' ? getMacroGuide(item) : null;
  const card = $('macro-guide-card');
  const titleEl = $('macro-guide-title');
  const sectionsEl = $('macro-guide-sections');
  if (!guide) {
    card.style.display = 'none';
    return;
  }

  const officialTitle = meta?.title;
  titleEl.textContent = officialTitle || item.desc || '';
  titleEl.style.display = titleEl.textContent ? 'block' : 'none';

  const sections = [
    { label: '이 지표의 의미', text: guide.meaning },
    { label: '데이터 출처', text: guide.source },
    { label: '산출·조사 기반', text: guide.basis },
    { label: '해석 팁', text: guide.tip },
  ].filter(s => s.text);

  if (meta?.notes) {
    sections.push({
      label: 'FRED 공식 Notes',
      text: meta.notes,
      muted: true,
    });
  }

  sectionsEl.innerHTML = sections.map(s => `
    <div class="macro-guide-block${s.muted ? ' muted' : ''}">
      <h5>${escapeHtml(s.label)}</h5>
      <p>${linkifyText(s.text)}</p>
    </div>
  `).join('');

  card.style.display = 'block';
}

window.IndicatorView = {
  load: loadIndicator,
  renderChart: renderIndicatorChart,
  ensureRecessions,
  initCompare: buildCompareList,
  setCompare: setCompareSeries,
  clearCompare: clearCompareSeries,
};
