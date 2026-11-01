// ============================================
//  종목 티커 자동완성 (검색 입력)
//  사용: SearchAutoComplete.init(doSearchFn)
// ============================================

function initSearchAutoComplete(doSearch) {
  const input = document.getElementById('stock-input');
  if (!input) return;
  let portal = null;
  let debounceTimer = null;
  let acItems = [];
  let acActive = -1;
  let reqSeq = 0; // 비동기 검색 race 방지 (최신 입력만 반영)

  function getPortal() {
    if (!portal) {
      portal = document.createElement('div');
      portal.id = 'search-ac';
      document.body.appendChild(portal);
      // mousedown 시 input blur 방지
      portal.addEventListener('mousedown', e => e.preventDefault());
    }
    return portal;
  }

  function reposition() {
    const p = getPortal();
    const rect = input.getBoundingClientRect();
    p.style.left    = rect.left + 'px';
    p.style.top     = (rect.bottom + 4) + 'px';
    p.style.minWidth = rect.width + 'px';
  }

  function close() {
    getPortal().classList.remove('visible');
    acActive = -1;
  }

  function setActive(idx) {
    acActive = idx;
    getPortal().querySelectorAll('.search-ac-item')
      .forEach((el, i) => el.classList.toggle('kb-active', i === idx));
  }

  function render(results) {
    const p = getPortal();
    if (!results.length) { close(); return; }
    acItems = results;
    acActive = -1;
    p.innerHTML = '';

    results.forEach(r => {
      const div = document.createElement('div');
      div.className = 'search-ac-item';
      const name = r.shortname || r.longname || '';
      const type = (r.type || '').replace('EQUITY', '주식')
                                  .replace('ETF', 'ETF')
                                  .replace('INDEX', '지수')
                                  .replace('MUTUALFUND', '펀드')
                                  .replace('FUTURE', '선물')
                                  .replace('CURRENCY', '환율');
      div.innerHTML = `
        <span class="search-ac-sym">${r.symbol}</span>
        <span class="search-ac-name">${name}</span>
        ${r.exchange ? `<span class="search-ac-exch">${r.exchange}</span>` : ''}
        ${type        ? `<span class="search-ac-type">${type}</span>` : ''}
      `;
      div.addEventListener('mousedown', () => {
        input.value = r.symbol;
        close();
        navigateToStock(r.symbol);
      });
      p.appendChild(div);
    });

    reposition();
    p.classList.add('visible');
  }

  // 네트워크 대기 중 로딩 표시 (이전 stale 결과를 즉시 대체)
  function renderLoading() {
    const p = getPortal();
    p.innerHTML = '<div class="search-ac-loading">검색 중…</div>';
    reposition();
    p.classList.add('visible');
    acItems = [];
    acActive = -1;
  }

  // 로컬 + 네트워크 결과 머지 (심볼 기준 dedup) → 관련도 순 정렬
  const US_EXCH = new Set(['NMS', 'NYQ', 'NGM', 'NCM', 'PCX', 'ASE', 'BATS', 'NAS', 'NYSE', 'NASDAQ', 'NYSEARCA', 'AMEX']);
  function relevanceScore(r, ql) {
    const sym = (r.symbol || '').toLowerCase();
    let s = 0;
    if (sym === ql) s += 100;                    // 정확 일치
    else if (sym.startsWith(ql)) s += 60;        // 심볼 prefix
    else if (sym.includes(ql)) s += 20;          // 심볼 포함
    if (US_EXCH.has((r.exchange || '').toUpperCase())) s += 15; // 미국 주요 거래소
    if (!sym.includes('.')) s += 10;             // 외국 접미사(.F/.OL 등) 약화
    if (r.type === 'EQUITY') s += 5;
    else if (r.type === 'ETF') s += 4;
    return s;
  }
  function merge(local, remote, q) {
    const seen = new Set(local.map(r => r.symbol));
    const merged = [...local];
    for (const r of remote) {
      if (!seen.has(r.symbol)) merged.push(r);
    }
    const ql = (q || '').toLowerCase();
    return merged
      .map((r, i) => ({ r, i, s: relevanceScore(r, ql) }))
      .sort((a, b) => b.s - a.s || a.i - b.i) // 동점이면 원래 순서 유지
      .map(x => x.r)
      .slice(0, 10);
  }

  // input 이벤트: 로컬 즉시(0ms) + 캐시 즉시 + 네트워크 보강
  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const q = input.value.trim();
    if (!q) { close(); return; }
    const myseq = ++reqSeq; // 이 입력의 시퀀스

    const localResults = StockSearch.searchLocal(q);

    // ① 캐시된 네트워크 결과가 있으면 즉시 머지 후 종료
    const cached = StockSearch.getCached(q);
    if (cached) {
      render(merge(localResults, cached, q));
      return;
    }

    // ② 현재 쿼리 기준으로 즉시 갱신 — 로컬 결과가 있으면 표시,
    //    없으면 로딩 표시(이전 쿼리의 stale 결과를 즉시 제거)
    if (localResults.length) render(localResults);
    else renderLoading();

    // ③ 네트워크 검색 (디바운스 70ms)
    debounceTimer = setTimeout(async () => {
      let remote = [];
      try { remote = await StockSearch.search(q); } catch { /* 무시 */ }
      // 더 최신 입력이 있거나 입력값이 바뀌었으면 폐기 (race 방지)
      if (myseq !== reqSeq || input.value.trim() !== q) return;
      const finalResults = merge(localResults, remote, q);
      if (finalResults.length) render(finalResults);
      else close(); // 결과 없으면 닫기 — stale 잔존 방지
    }, 70);
  });

  // 키보드 탐색 + Enter 검색 통합
  input.addEventListener('keydown', e => {
    const p = getPortal();
    const open = p.classList.contains('visible');

    if (e.key === 'ArrowDown') {
      if (!open) return;
      e.preventDefault();
      setActive(Math.min(acActive + 1, acItems.length - 1));
    } else if (e.key === 'ArrowUp') {
      if (!open) return;
      e.preventDefault();
      setActive(Math.max(acActive - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && acActive >= 0) {
        e.preventDefault();
        const sym = acItems[acActive].symbol;
        input.value = sym;
        close();
        navigateToStock(sym);
      } else {
        close();
        doSearch();
      }
    } else if (e.key === 'Escape') {
      close();
    }
  });

  // blur 시 닫기 (click 처리 후)
  input.addEventListener('blur', () => setTimeout(close, 150));

  // 창 크기 변경 시 위치 재계산
  window.addEventListener('resize', () => {
    if (getPortal().classList.contains('visible')) reposition();
  });
}

window.SearchAutoComplete = { init: initSearchAutoComplete };
