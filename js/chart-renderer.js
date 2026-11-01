// ============================================
//  Chart.js 래퍼 - 단일/다중 시계열 차트
// ============================================

const COLORS = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706',
  '#7c3aed', '#0891b2', '#db2777', '#65a30d',
];

const charts = new Map(); // canvasId -> Chart instance

function destroyChart(canvasId) {
  const c = charts.get(canvasId);
  if (c) { c.destroy(); charts.delete(canvasId); }
}

function getThemeColors() {
  const dark = document.documentElement.dataset.theme === 'dark';
  return {
    text:    dark ? '#e6e9f0' : '#1c2030',
    muted:   dark ? '#9aa4b8' : '#5b6477',
    grid:    dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    border:  dark ? '#2a3242' : '#e3e6ec',
    bg:      dark ? '#161b22' : '#ffffff',
  };
}

function buildAnnotationConfig(recessions, minDate, maxDate) {
  if (!recessions || !recessions.length) return {};
  const annotations = {};
  let idx = 0;
  for (const p of recessions) {
    // 데이터 범위와 전혀 겹치지 않는 침체기는 제외
    if (maxDate && p.start > maxDate) continue;
    if (minDate && p.end   < minDate) continue;
    // 데이터 범위 안으로 클램프
    const xMin = minDate && p.start < minDate ? minDate : p.start;
    const xMax = maxDate && p.end   > maxDate ? maxDate : p.end;
    annotations[`rec${idx++}`] = {
      type: 'box',
      xMin,
      xMax,
      backgroundColor: 'rgba(120, 120, 130, 0.18)',
      borderWidth: 0,
      drawTime: 'beforeDatasetsDraw',
    };
  }
  return annotations;
}

// 데이터 점들로부터 x축 min/max 문자열을 구함
function getDataRange(datasets) {
  let minDate = null;
  let maxDate = null;
  for (const ds of datasets) {
    for (const d of ds.data) {
      const dt = d.date || d.x;
      if (!dt) continue;
      if (!minDate || dt < minDate) minDate = dt;
      if (!maxDate || dt > maxDate) maxDate = dt;
    }
  }
  return { minDate, maxDate };
}

// 데이터 점 수와 기간에 따라 적절한 time unit 자동 선택
function autoTimeUnit(minDate, maxDate) {
  if (!minDate || !maxDate) return 'year';
  const diffMs = new Date(maxDate) - new Date(minDate);
  const diffDays = diffMs / 86400000;
  if (diffDays <= 90)   return 'week';
  if (diffDays <= 730)  return 'month';
  if (diffDays <= 1825) return 'quarter';
  return 'year';
}

function renderTimeSeriesChart(canvasId, datasets, opts = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const colors = getThemeColors();

  // ── 실제 데이터 범위 계산 ──
  const { minDate, maxDate } = getDataRange(datasets);

  // x축을 데이터 범위에 맞게 clamp
  const timeUnit = opts.timeUnit || autoTimeUnit(minDate, maxDate);

  // Recession 박스: 데이터 범위 내에 걸치는 것만, 범위 밖으로 삐져나오지 않게 클램프
  const annotations = opts.recessions
    ? buildAnnotationConfig(opts.recessions, minDate, maxDate)
    : {};

  const chartDatasets = datasets.map((ds, idx) => ({
    label: ds.label,
    data: ds.data.map(d => ({ x: d.date, y: d.value })),
    borderColor: ds.color || COLORS[idx % COLORS.length],
    backgroundColor: (ds.color || COLORS[idx % COLORS.length]) + '22',
    borderWidth: 1.8,
    pointRadius: 0,
    pointHoverRadius: 4,
    tension: 0.15,
    fill: datasets.length === 1 ? 'origin' : false,
    yAxisID: ds.yAxisID || 'y',
  }));

  const chart = new Chart(canvas, {
    type: 'line',
    data: { datasets: chartDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: datasets.length > 1 || !!opts.showLegend,
          labels: { color: colors.text, boxWidth: 12, font: { size: 12 } },
          position: 'top',
        },
        tooltip: {
          backgroundColor: colors.bg,
          titleColor: colors.text,
          bodyColor: colors.text,
          borderColor: colors.border,
          borderWidth: 1,
          padding: 10,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              const unit = opts.unit || '';
              return ` ${ctx.dataset.label}: ${fmtNum(v)}${unit === '%' ? '%' : (unit ? ' ' + unit : '')}`;
            },
          },
        },
        annotation: { annotations },
      },
      scales: {
        x: {
          type: 'time',
          min: minDate,   // ← 데이터 시작점으로 고정
          max: maxDate,   // ← 데이터 끝점으로 고정
          time: { unit: timeUnit },
          grid: { color: colors.grid, display: true },
          ticks: {
            color: colors.muted,
            font: { size: 11 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 12,
          },
        },
        y: {
          type: opts.log ? 'logarithmic' : 'linear',
          grid: { color: colors.grid },
          ticks: {
            color: colors.muted,
            font: { size: 11 },
            callback: (v) => fmtNum(v),
          },
        },
      },
    },
  });

  charts.set(canvasId, chart);
  return chart;
}

function renderIntradayMini(canvasId, bars, opts = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas || !bars?.length) return null;
  const colors = getThemeColors();
  const prevClose = opts.prevClose;
  const up = opts.change != null ? opts.change >= 0 : (bars[bars.length - 1].close >= (prevClose ?? bars[0].close));
  const lineColor = up ? '#22c55e' : '#ef4444';
  const fillColor = up ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)';

  const annotations = {};
  if (prevClose != null) {
    annotations.prevClose = {
      type: 'line',
      yMin: prevClose,
      yMax: prevClose,
      borderColor: 'rgba(239,68,68,0.55)',
      borderWidth: 1,
      borderDash: [4, 3],
      drawTime: 'beforeDatasetsDraw',
    };
  }

  // X축은 항상 장 시작~마감 전체 구간 (opts.sessionStart/End 우선, 없으면 bars 범위)
  const minDate = opts.sessionStart || bars[0].datetime;
  const maxDate = opts.sessionEnd   || bars[bars.length - 1].datetime;

  const chart = new Chart(canvas, {
    type: 'line',
    data: {
      datasets: [{
        data: bars.map(b => ({ x: b.datetime, y: b.close })),
        borderColor: lineColor,
        backgroundColor: fillColor,
        borderWidth: 1.5,
        pointRadius: 0,
        tension: 0.1,
        fill: true,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: true,
          backgroundColor: colors.bg,
          titleColor: colors.text,
          bodyColor: colors.text,
          borderColor: colors.border,
          borderWidth: 1,
          callbacks: {
            title: (items) => {
              const d = new Date(items[0].parsed.x);
              return d.toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            },
            label: (ctx) => ` ${fmtNum(ctx.parsed.y)}`,
          },
        },
        annotation: { annotations },
      },
      scales: {
        x: {
          type: 'time',
          min: minDate,
          max: maxDate,
          time: { unit: 'hour', displayFormats: { hour: 'ha' } },
          grid: { display: false },
          ticks: { color: colors.muted, font: { size: 9 }, maxTicksLimit: 5, maxRotation: 0 },
          border: { display: false },
        },
        y: {
          display: false,
          grace: '2%',
        },
      },
    },
  });

  charts.set(canvasId, chart);
  return chart;
}

function renderMultiScaleChart(canvasId, datasets, opts = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const colors = getThemeColors();
  const { minDate, maxDate } = getDataRange(datasets);
  const timeUnit = opts.timeUnit || autoTimeUnit(minDate, maxDate);

  const axisConfig = opts.axes || [];
  const scales = {
    x: {
      type: 'time',
      min: minDate,
      max: maxDate,
      time: { unit: timeUnit },
      grid: { color: colors.grid },
      ticks: {
        color: colors.muted,
        font: { size: 11 },
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 10,
      },
    },
  };

  axisConfig.forEach((ax, idx) => {
    scales[ax.id] = {
      type: 'linear',
      position: ax.position || (idx === 0 ? 'left' : 'right'),
      offset: !!ax.offset,
      display: ax.display !== false,
      grid: {
        drawOnChartArea: idx === 0,
        color: colors.grid,
      },
      ticks: {
        color: ax.color || colors.muted,
        font: { size: 10 },
        maxTicksLimit: 6,
        callback: ax.format || ((v) => fmtNum(v)),
      },
    };
  });

  const chartDatasets = datasets.map((ds, idx) => ({
    label: ds.label,
    data: ds.data.map(d => ({ x: d.date, y: d.value })),
    borderColor: ds.color || COLORS[idx % COLORS.length],
    borderWidth: 1.8,
    pointRadius: 0,
    pointHoverRadius: 3,
    tension: 0.15,
    yAxisID: ds.yAxisID,
  }));

  const chart = new Chart(canvas, {
    type: 'line',
    data: { datasets: chartDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: { color: colors.text, boxWidth: 10, font: { size: 11 }, usePointStyle: true },
        },
        tooltip: {
          backgroundColor: colors.bg,
          titleColor: colors.text,
          bodyColor: colors.text,
          borderColor: colors.border,
          borderWidth: 1,
          padding: 10,
          callbacks: {
            label: (ctx) => {
              const ds = datasets[ctx.datasetIndex];
              const fmt = ds.format || ((v) => fmtNum(v));
              return ` ${ctx.dataset.label}: ${fmt(ctx.parsed.y)}`;
            },
          },
        },
      },
      scales,
    },
  });

  charts.set(canvasId, chart);
  return chart;
}

function fmtNum(v) {
  if (v == null || isNaN(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1e12) return (v / 1e12).toFixed(2) + 'T';
  if (abs >= 1e9)  return (v / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6)  return (v / 1e6).toFixed(2) + 'M';
  if (abs >= 1e3)  return (v / 1e3).toFixed(2) + 'K';
  if (abs >= 1)    return v.toFixed(2);
  return v.toFixed(4);
}

function fmtValue(v, unit) {
  if (v == null || isNaN(v)) return '—';
  if (unit === '%') return v.toFixed(2) + '%';
  if (unit === '$M' || unit === '$B') return fmtNum(v) + ' ' + unit;
  if (unit === '$') return '$' + fmtNum(v);
  if (unit === 'K') return fmtNum(v * 1000);
  if (unit === 'M') return fmtNum(v * 1e6);
  return fmtNum(v) + (unit ? ' ' + unit : '');
}

function computeStats(obs) {
  if (!obs || obs.length === 0) return {};
  const last = obs[obs.length - 1];
  const prev = obs[obs.length - 2];
  const yearAgo = findClosestYearAgo(obs, last.date);
  return {
    latest:   last,
    chgPrev:  prev ? last.value - prev.value : null,
    chgPrevPct: prev && prev.value !== 0 ? ((last.value - prev.value) / Math.abs(prev.value)) * 100 : null,
    yoy:      yearAgo ? last.value - yearAgo.value : null,
    yoyPct:   yearAgo && yearAgo.value !== 0 ? ((last.value - yearAgo.value) / Math.abs(yearAgo.value)) * 100 : null,
    min:      obs.reduce((m, o) => o.value < m ? o.value : m, Infinity),
    max:      obs.reduce((m, o) => o.value > m ? o.value : m, -Infinity),
  };
}

function findClosestYearAgo(obs, dateStr) {
  const target = new Date(dateStr);
  target.setFullYear(target.getFullYear() - 1);
  let best = null;
  let bestDiff = Infinity;
  for (const o of obs) {
    const diff = Math.abs(new Date(o.date) - target);
    if (diff < bestDiff) { bestDiff = diff; best = o; }
  }
  return best;
}

// ── 막대 차트 (실적용) ────────────────────────────────────────
function renderBarChart(canvasId, labels, values, opts = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const colors = getThemeColors();
  const baseColor = opts.color || '#2563eb';
  const formatTip = opts.format || ((v) => fmtNum(v));

  const chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: values.map(v => v >= 0 ? baseColor + 'cc' : '#dc2626cc'),
        borderColor: 'transparent',
        borderWidth: 0,
        borderRadius: 4,
        maxBarThickness: 48,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 250 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: colors.bg,
          titleColor: colors.text,
          bodyColor: colors.text,
          borderColor: colors.border,
          borderWidth: 1,
          padding: 8,
          displayColors: false,
          callbacks: { label: (ctx) => formatTip(ctx.parsed.y) },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: colors.muted, font: { size: 10 }, maxRotation: 0 },
          border: { color: colors.border },
        },
        y: {
          grid: { color: colors.grid },
          ticks: {
            color: colors.muted,
            font: { size: 10 },
            callback: (v) => fmtNum(v),
            maxTicksLimit: 5,
          },
          border: { display: false },
        },
      },
    },
  });
  charts.set(canvasId, chart);
  return chart;
}

// ── 종목 가격 차트 (가격 라인 + SMA 오버레이 + 거래량 막대) ────
function renderPriceChart(canvasId, opts = {}) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const colors = getThemeColors();
  const { series = [], label = '', unit = '', timeUnit, smas = [], showVolume = false } = opts;
  if (!series.length) return null;
  const minDate = series[0].date;
  const maxDate = series[series.length - 1].date;
  const tUnit = timeUnit || autoTimeUnit(minDate, maxDate);

  const datasets = [];
  datasets.push({
    type: 'line', label, yAxisID: 'y', order: 1,
    data: series.map(d => ({ x: d.date, y: d.value })),
    borderColor: '#2563eb', backgroundColor: '#2563eb22',
    borderWidth: 1.8, pointRadius: 0, pointHoverRadius: 4, tension: 0.15,
    fill: smas.length ? false : 'origin',
  });
  smas.forEach(s => {
    const sma = computeSMA(series, s.period);
    datasets.push({
      type: 'line', label: `SMA${s.period}`, yAxisID: 'y', order: 0,
      data: sma.map(d => ({ x: d.date, y: d.value })),
      borderColor: s.color, borderWidth: 1.3, pointRadius: 0, pointHoverRadius: 0,
      tension: 0.15, fill: false, spanGaps: true,
    });
  });
  if (showVolume) {
    const maxVol = Math.max(1, ...series.map(d => d.volume || 0));
    datasets.push({
      type: 'bar', label: '거래량', yAxisID: 'yVol', order: 2,
      data: series.map(d => ({ x: d.date, y: d.volume || 0 })),
      backgroundColor: 'rgba(120,130,150,0.28)', borderWidth: 0,
      _maxVol: maxVol,
    });
  }

  const scales = {
    x: {
      type: 'time', min: minDate, max: maxDate, time: { unit: tUnit },
      grid: { color: colors.grid }, ticks: { color: colors.muted, font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 },
    },
    y: {
      type: 'linear', position: 'left', grid: { color: colors.grid },
      ticks: { color: colors.muted, font: { size: 11 }, callback: (v) => fmtNum(v) },
    },
  };
  if (showVolume) {
    const maxVol = Math.max(1, ...series.map(d => d.volume || 0));
    scales.yVol = {
      type: 'linear', position: 'right', display: false,
      min: 0, max: maxVol * 4, // 막대를 하단 1/4 영역에 가둠
      grid: { drawOnChartArea: false },
    };
  }

  const chart = new Chart(canvas, {
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: smas.length > 0,
          position: 'top',
          labels: { color: colors.text, boxWidth: 10, font: { size: 11 }, usePointStyle: true,
            filter: (item) => item.text !== '거래량' },
        },
        tooltip: {
          backgroundColor: colors.bg, titleColor: colors.text, bodyColor: colors.text,
          borderColor: colors.border, borderWidth: 1, padding: 10,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              if (ctx.dataset.label === '거래량') return ` 거래량: ${fmtNum(v)}`;
              return ` ${ctx.dataset.label}: ${fmtNum(v)}${unit === '%' ? '%' : (unit ? ' ' + unit : '')}`;
            },
          },
        },
      },
      scales,
    },
  });
  charts.set(canvasId, chart);
  return chart;
}

// ── 단순이동평균 (기술적 지표용) ──────────────────────────────
// series: [{date, value/close}], period: N → [{date, value}] (앞쪽 N-1개는 null)
function computeSMA(series, period, key = 'value') {
  const out = [];
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    const v = series[i][key] ?? series[i].value ?? series[i].close;
    sum += v;
    if (i >= period) sum -= (series[i - period][key] ?? series[i - period].value ?? series[i - period].close);
    out.push({ date: series[i].date, value: i >= period - 1 ? sum / period : null });
  }
  return out;
}

window.ChartRenderer = {
  render: renderTimeSeriesChart,
  bar: renderBarChart,
  intradayMini: renderIntradayMini,
  multiScale: renderMultiScaleChart,
  priceChart: renderPriceChart,
  computeSMA,
  destroy: destroyChart,
  fmtNum,
  fmtValue,
  computeStats,
  COLORS,
};
