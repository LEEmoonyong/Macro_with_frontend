// ============================================
//  설정 모달 (FRED · Finnhub API 키 입력)
//  사용: SettingsModal.init()
// ============================================

function initSettingsModal() {
  const $id = (id) => document.getElementById(id);
  const modal = $id('settings-modal');
  if (!modal) return;

  const open = () => {
    $id('fred-key-input').value = FREDApi.getKey();
    $id('finnhub-key-input').value = Finnhub.getKey();
    modal.classList.remove('hidden');
  };
  const close = () => modal.classList.add('hidden');

  const settingsBtn = $id('settings-btn');
  if (settingsBtn) settingsBtn.addEventListener('click', open);
  $id('settings-close').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) close();
  });

  $id('fred-key-save').addEventListener('click', () => {
    const v = $id('fred-key-input').value.trim();
    if (!/^[a-z0-9]{32}$/.test(v)) { toast('FRED 키는 영문 소문자·숫자 32자입니다', 'error'); return; }
    FREDApi.setKey(v);
    location.reload(); // 홈·지표 전체가 FRED를 쓰므로 새로 로드
  });

  $id('fred-key-clear').addEventListener('click', () => {
    FREDApi.setKey('');
    $id('fred-key-input').value = '';
    toast('FRED 키 삭제됨');
  });

  $id('finnhub-key-save').addEventListener('click', () => {
    const v = $id('finnhub-key-input').value.trim();
    if (!v) { toast('키를 입력해주세요', 'error'); return; }
    Finnhub.setKey(v);
    toast('Finnhub 키 저장됨 — 종목 다시 검색하세요');
    close();
    // 현재 종목이 있으면 새로고침
    if (STATE.view === 'stock' && STATE.stockSymbol) {
      StockView.invalidateFundamentals();
      StockView.load(STATE.stockSymbol);
    }
  });

  $id('finnhub-key-clear').addEventListener('click', () => {
    Finnhub.setKey('');
    $id('finnhub-key-input').value = '';
    toast('Finnhub 키 삭제됨');
    StockView.invalidateFundamentals();
  });

  // FRED 키가 없으면 경제지표를 불러올 수 없으므로 바로 안내
  if (!FREDApi.getKey()) open();
}

window.SettingsModal = { init: initSettingsModal };
