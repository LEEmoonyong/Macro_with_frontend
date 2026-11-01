// 거시경제 지표 설명 — 의미, 출처, 산출 기반
// 카테고리 기본 설명 + 시리즈별 상세 설명 (있으면 우선 적용)

const MACRO_CATEGORY_GUIDES = {
  gdp: {
    meaning: 'GDP(국내총생산)는 일정 기간 동안 국내에서 생산된 최종 재화·서비스의 시장가치를 합산한 지표입니다. 경기 수준과 성장 속도를 가장 널리 쓰는 대표 지표입니다.',
    source: '미국 경제분석국(BEA) · National Income and Product Accounts(NIPA)',
    basis: '기업·가계·정부 조사, 세금 기록, 무역 통계 등을 종합해 분기별로 추정·개정합니다. 명목 GDP는 현재 가격, 실질 GDP는 물가를 제거한 생산량 변화를 반영합니다.',
    tip: '실질 GDP 성장률이 양(+)이면 경기 확장, 음(-)이면 수축 신호로 봅니다. 잠재 GDP 대비 GDP 갭은 경기 과열·침체 여부를 판단하는 데 쓰입니다.',
  },
  money: {
    meaning: '통화·유동성 지표는 경제 내 사용 가능한 화폐와 예금 규모, 그리고 중앙은행이 창출한 기초 통화 수준을 보여줍니다. 금융 여건과 유동성 환경을 파악하는 데 사용됩니다.',
    source: '연방준비제도(FRB) · H.6 Money Stock Measures, H.4.1 Factors Affecting Reserve Balances',
    basis: '예금취급기관 보고서와 연준 대차대조표를 바탕으로 M1·M2·본원통화·준비금 등을 집계합니다.',
    tip: 'M2 증가는 유동성 확대, 감소는 긴축을 시사할 수 있습니다. 본원통화와 준비금은 QE·QT(양적완화·긴축) 정책의 직접적 결과를 반영합니다.',
  },
  fx: {
    meaning: '환율·달러지수는 미국 달러의 대외 구매력과 주요 통화 대비 강세·약세를 나타냅니다. 수출입 가격, 수입 물가, 글로벌 자금 흐름에 영향을 줍니다.',
    source: '연방준비은행 · Board of Governors / H.10 Foreign Exchange Rates',
    basis: '뉴욕·런던 등 주요 외환 시장의 일별 시장 환율을 수집·평균해 지수와 개별 통화 환율을 산출합니다.',
    tip: '달러 강세는 수입 물가를 낮추지만 수출 경쟁력을 약화시킬 수 있습니다. 무역·물가·연준 정책 기대와 함께 해석하는 것이 좋습니다.',
  },
  treasury: {
    meaning: '국채 수익률은 미국 재무부 채권의 만기별 시장 금리입니다. 차입 비용, 할인율, 자산 가격 평가의 기준 금리로 널리 쓰입니다.',
    source: '미국 재무부 · Daily Treasury Par Yield Curve Rates (Constant Maturity)',
    basis: '시장에서 거래되는 국채 가격을 바탕으로 보간·모형을 통해 표준 만기(1M~30Y)별 일별 수익률을 산출합니다.',
    tip: '장기 금리 상승은 성장·인플레 기대 또는 재정 확대를, 하락은 경기 둔화·안전자산 선호를 반영할 수 있습니다.',
  },
  spread: {
    meaning: '금리 스프레드는 두 수익률·신용 지표 간 차이입니다. 수익률곡선 기울기, 신용 리스크 프리미엄, 인플레이션 기대를 한눈에 보여줍니다.',
    source: '연방준비은행(FRED), ICE BofA Indices 등 · 각 기초 시리즈의 차이 또는 OAS 산출',
    basis: '국채 만기별 수익률 차(예: 10Y−2Y), TIPS 기반 BEI, 회사채 OAS 등은 시장 가격·스프레드 모형에서 유도됩니다.',
    tip: '10Y−2Y 역전(장기<단기)은 과거 침체 전조로 자주 언급됩니다. 하이일드 OAS 확대는 신용 경색·리스크 회피 신호입니다.',
  },
  ffr: {
    meaning: '기준·단기 금리 지표는 연준이 설정·유도하는 정책 금리와 시장 단기 금리 수준을 보여줍니다. 전체 금리 체계의 기준점입니다.',
    source: '연방준비제도 · FOMC, Federal Reserve Bank of New York',
    basis: '연방기금 실효금리(DFF)는 은행 간 초단기 대출 거래에서 산출됩니다. 목표금리 구간·SOFR·IORB·역레포 금리는 FOMC 결정과 시장 운영에서 나옵니다.',
    tip: '목표금리 인상은 긴축, 인하는 완화입니다. SOFR·IORB는 단기 시장 금리가 정책 의도에 얼마나 부합하는지 확인할 때 봅니다.',
  },
  'fed-account': {
    meaning: '연준 계정 항목은 연준 대차대조표와 유동성 흡수·공급 메커니즘을 보여줍니다. QE·QT, 재무부 자금, 은행 준비금 변화를 추적합니다.',
    source: '연방준비제도 · H.4.1 Factors Affecting Reserve Balances (주간)',
    basis: '연준 12개 지역 연방은행의 자산·부채 장부를 매주 목요일 기준(수요일 마감)으로 집계·공표합니다.',
    tip: '총자산 감소는 QT, TGA 증가는 재무부 자금 흡수(유동성 축소), 역레포 증가는 시장 유동성 흡수로 해석됩니다.',
  },
  'fed-holdings': {
    meaning: '연준 보유 채권은 양적완화(QE)·양적긴축(QT)을 통해 연준이 직접 매입·보유하는 국채·MBS·기타 증권 규모입니다. 장기 금리와 유동성에 직접 영향을 줍니다.',
    source: '연방준비제도 · H.4.1 Factors Affecting Reserve Balances',
    basis: '연준이 시장에서 직접 매입(Securities Held Outright)한 증권 잔액을 만기·종류별(국채, MBS, TIPS 등)로 분류해 매주 수요일 기준으로 공표합니다.',
    tip: '보유액 증가는 QE(유동성 공급·장기금리 하방 압력), 감소는 QT(유동성 흡수)를 의미합니다. 국채와 MBS 비중 변화로 정책 초점을 파악할 수 있습니다.',
  },
  prices: {
    meaning: '물가 지표는 소비자·생산자·개인소비 관련 물가 수준과 변화를 측정합니다. 인플레이션 추세와 연준 2% 목표 달성 여부를 판단하는 핵심 지표입니다.',
    source: 'BLS(노동통계국) · CPI/PPI, BEA · PCE Price Index',
    basis: 'CPI·PPI는 표본 가격 조사, PCE는 소비 지출 가중치를 반영한 BEA 국민계정 기반 물가 지수입니다. YoY 항목은 FRED에서 전년동월 대비로 계산됩니다.',
    tip: '연준은 코어 PCE를 선호합니다. 헤드라인과 코어 차이는 에너지·식품 변동성을 보여줍니다.',
  },
  'inflation-exp': {
    meaning: '물가 심리·기대 인플레이션은 가계 설문, 시장 TIPS 스프레드, 연준 연구 모형 등으로 측정한 미래 물가 기대입니다.',
    source: 'University of Michigan Survey, Cleveland Fed, Atlanta Fed, Treasury/TIPS 시장',
    basis: '설문(미시간대), TIPS BEI(명목−실질 국채), Cleveland Fed·Atlanta Fed 모형 추정치 등 방법마다 산출 방식이 다릅니다.',
    tip: '기대 인플레이션이 고착되면 연준의 긴축 지속 가능성이 커집니다. 시장 BEI와 설문 지표를 함께 보는 것이 좋습니다.',
  },
  employment: {
    meaning: '고용 지표는 일자리 창출, 실업, 경제활동참가 등 노동시장의 전반적 건강을 보여줍니다. 연준의 이중 임무(고용·물가) 중 고용 측면의 핵심입니다.',
    source: 'BLS · Current Employment Statistics, Current Population Survey, Unemployment Insurance',
    basis: 'NFP·실업률은 기업 조사(CES)와 가구 조사(CPS)에서, 실업수당 청구는 주 정부 UI 기록에서 매월·매주 집계됩니다.',
    tip: 'NFP 증가·실업률 하락은 경기 강세, U-6·참가율은 잠재 노동력과 광의 실업을 보완합니다. 청구 건수는 고용의 선행 지표로 자주 봅니다.',
  },
  'labor-market': {
    meaning: '노동시장 세부 지표는 구인·이직·임금 등 노동 수요·공급의 질적 측면을 보여줍니다. 고용의 양뿐 아니라 타이트함을 파악합니다.',
    source: 'BLS · Job Openings and Labor Turnover Survey(JOLTS), Employment Cost Index',
    basis: 'JOLTS는 사업체 표본 조사, ECI·평균 시급은 BLS 임금·고용비용 조사에서 분기·월별로 산출됩니다.',
    tip: '구인/실업 비율, Quits Rate 상승은 노동시장 강세·임금 압력 신호로 해석됩니다.',
  },
  industrial: {
    meaning: '산업·경기 지표는 공장 생산, 설비 가동, 제조·소비 심리 등 실물 경기의 현재 상태를 반영합니다.',
    source: 'Federal Reserve Board · Industrial Production, G.17; Chicago Fed · CFNAI; University of Michigan',
    basis: '산업생산지수는 물량 기준 생산 조사, 가동률은 설비 대비 생산, CFNAI는 85개 경제 지표의 가중 종합입니다.',
    tip: '산업생산·가동률 하락은 제조업 둔화, CFNAI 0 이하는 평균 이하 성장을 시사합니다.',
  },
  'real-economy': {
    meaning: '실물 경제 지표는 소비·투자·재고·소득 등 가계·기업의 실제 지출·수요를 보여줍니다. GDP 구성 요소와 밀접합니다.',
    source: 'BEA · Personal Income and Outlays, Census Bureau · Retail Sales/Manufacturers',
    basis: '소매판매·주문·재고는 Census 조사, PCE·개인소득은 BEA 국민계정, 자동차 판매는 업계·조사 기반 추정입니다.',
    tip: '소매·PCE 강세는 내수 회복, 재고/판매 비율 상승은 수요 둔화·재고 축적 신호일 수 있습니다.',
  },
  productivity: {
    meaning: '노동 생산성·단위노동비용은 시간당 산출과 임금 대비 비용 효율을 측정합니다. 인플레이션 압력과 기업 마진에 영향을 줍니다.',
    source: 'BLS · Productivity and Costs',
    basis: '비농업 부문 시간당 산출(실질 GDP/근로시간), 단위노동비용(시간당 보상/생산성)을 분기별로 산출합니다.',
    tip: '생산성 상승은 임금 인상을 흡수해 인플레를 완화할 수 있고, 단위노동비용 급등은 마진·물가 압력을 키울 수 있습니다.',
  },
  housing: {
    meaning: '주택 지표는 주택 가격, 착공·허가·판매, 모기지 금리 등 주거 시장과 주택 관련 경기를 보여줍니다.',
    source: 'S&P Dow Jones · Case-Shiller; Census Bureau · New Residential Construction/Sales; Freddie Mac',
    basis: 'Case-Shiller는 repeat-sales 방법, 착공·허가는 건축 허가·착공 보고, 모기지 금리는 Freddie Mac Primary Mortgage Market Survey입니다.',
    tip: '금리 상승→주택 수요 둔화→가격·착공 감소로 이어지는 순환을 함께 봅니다.',
  },
  'commercial-bank': {
    meaning: '상업은행 지표는 은행 대출·예금·신용 공급 규모를 보여줍니다. 실물 경제로의 자금 공급과 금융 여건을 반영합니다.',
    source: 'FRB · H.8 Assets and Liabilities of Commercial Banks (주간)',
    basis: '국내 상업은행·저축기관의 대차대조표 항목을 매주 금요일 기준(전주 수요일 마감)으로 집계합니다.',
    tip: 'C&I 대출 증가는 기업 투자·운전자금 수요, CRE·소비자 대출 추이는 부문별 신용 경기를 보여줍니다.',
  },
  delinquency: {
    meaning: '연체·대손 지표는 가계·기업 대출의 상환 지연·손실 비율입니다. 금융 시스템 스트레스와 경기 하방 리스크를 조기에 포착합니다.',
    source: 'FRB · Charge-Off and Delinquency Rates on Loans and Leases at Commercial Banks',
    basis: '연방·주 규제를 받는 상업은행의 대출 포트폴리오에서 30일+ 연체·대손상각 잔액 비율을 분기별로 보고·집계합니다.',
    tip: '모기지·카드·CRE 연체율 동반 상승은 가계·부동산·기업 부문의 동시 부담을 시사할 수 있습니다.',
  },
  debt: {
    meaning: '부채 지표는 연방정부·가계·기업의 부채 수준과 GDP 대비 부담, 채무 상환 능력(DSR) 등을 보여줍니다.',
    source: 'Treasury · Fiscal Data; FRB · Z.1 Financial Accounts; BEA',
    basis: '연방 부채는 재무부 발행 통계, 가계·기업 부채는 Z.1 금융계정, DSR은 소득 대비 원리금 상환 비율 추정입니다.',
    tip: '부채/GDP 상승은 레버리지 확대, DSR 상승은 가계 지출 여력 축소를 의미할 수 있습니다.',
  },
  'fed-budget': {
    meaning: '연방 재정 지표는 정부 수입·지출·적자와 무역·경상수지 등 대외·대내 재정 흐름을 보여줍니다.',
    source: 'Treasury · Monthly Treasury Statement; BEA · NIPA; Census · Trade',
    basis: '월간 재정수지는 재무부 수입·지출 장부, BEA 항목은 국민계정, 무역수지는 Customs·BOP 통계에서 산출됩니다.',
    tip: '적자 확대는 재정 부양·국채 발행 증가로 이어질 수 있고, TGA 변동과 함께 유동성에 영향을 줍니다.',
  },
  'real-gdp-detail': {
    meaning: '실질 GDP 세부 항목은 소비·투자·수출입·정부지출 등 GDP 구성 요소의 실질(물가 제거) 규모를 보여줍니다.',
    source: 'BEA · National Income and Product Accounts (NIPA)',
    basis: 'GDP 회계 항등식(소비+투자+정부+순수출)에 따라 BEA가 분기별 실질 연쇄달러 기준으로 추정·개정합니다.',
    tip: 'PCE·민간투자·재고 변동 중 어느 항목이 성장을 견인했는지 보면 경기의 질을 파악할 수 있습니다.',
  },
  'cpi-sa': {
    meaning: 'CPI 세부(계절조정)는 소비자물가를 품목·서비스별로 분해한 지수입니다. 인플레이션의 구조와 주요 드라이버를 분석합니다.',
    source: 'BLS · Consumer Price Index (Seasonally Adjusted)',
    basis: 'Urban Consumer 표본 가격 조사(약 8만 품목)에 BLS 계절조정 모형을 적용해 월별 지수를 산출합니다.',
    tip: 'Shelter(주거)·OER는 CPI에서 비중이 크므로 임대·자가소유 등가임대료 추이가 헤드라인에 큰 영향을 줍니다.',
  },
  'cpi-nsa': {
    meaning: 'CPI 세부(원계열)는 계절조정을 하지 않은 소비자물가 지수입니다. 연간 YoY 비교·COLA(연금·급여 연동) 등에 사용됩니다.',
    source: 'BLS · Consumer Price Index (Not Seasonally Adjusted)',
    basis: '동일 CPI 조사에서 계절조정 없이 월별 원시 가격을 지수화합니다. 헤드라인 CPI YoY 공표에 쓰이는 계열입니다.',
    tip: '에너지·식품 등 계절·일회성 변동이 크므로 단기 변동 해석 시 SA와 NSA를 함께 보는 것이 좋습니다.',
  },
};

// 시리즈별 상세 설명 (카테고리 기본보다 우선)
const MACRO_SERIES_GUIDES = {
  WSHOSHO: {
    meaning: '연준이 시장에서 직접 매입해 보유 중인 미국 국채(U.S. Treasury Securities) 총액입니다. QE·QT의 핵심 척도로, 연준 대차대조표 자산의 대부분을 차지합니다.',
    source: '연방준비제도 · H.4.1 "Factors Affecting Reserve Balances" (주간, 수요일 마감)',
    basis: '연준 Open Market Desk의 국채·MBS 매입·만기·상환 거래를 장부에 반영합니다. 본 시리즈(WSHOSHO)는 국채 전체(T-Bills, Notes, Bonds, TIPS 포함) 합계입니다.',
    tip: '2008년 금융위기 이후 QE로 급증, 2022년 이후 QT로 감소 추세를 보였습니다. WALCL(총자산)과 함께 보면 전체 대차대조표 변화를 파악하기 쉽습니다.',
  },
  WALCL: {
    meaning: '연방준비제도 전체의 총자산 규모입니다. 보유 증권, 대출, 외환 등 모든 자산 합계로 QE·QT 규모를 한눈에 보여줍니다.',
    source: '연방준비제도 · H.4.1 Factors Affecting Reserve Balances',
    basis: '12개 연방준비은행 통합 대차대조표의 자산 총계를 매주 수요일 기준으로 집계합니다.',
    tip: '총자산 변화 = 유동성 공급/흡수의 방향. 국채·MBS 보유(WALCL 구성)와 역레포·TGA를 함께 분석합니다.',
  },
  TREAST: {
    meaning: '연준이 직접 보유한 미국 국채(U.S. Treasury Securities) 잔액입니다.',
    source: 'FRB · H.4.1',
    basis: 'Open Market Operations를 통해 매입한 국채를 만기별·종류별로 분류 집계합니다.',
    tip: 'WSHOSHO·MBST와 합쳐 연준 증권 포트폴리오 구성을 파악합니다.',
  },
  MBST: {
    meaning: '연준이 보유한 주택담보부증권(MBS) 잔액입니다. 주택 시장 유동성과 QE 정책의 주요 대상이었습니다.',
    source: 'FRB · H.4.1',
    basis: 'Ginnie Mae, Fannie Mae, Freddie Mac 등이 발행·보증한 MBS를 시장에서 매입한 잔액입니다.',
    tip: '2022년 QT 시 MBS 상환 속도가 국채보다 느린 경우가 있어, 포트폴리오 축소 속도 분석에 중요합니다.',
  },
  DFF: {
    meaning: '은행들이 연방기금 시장에서 서로 초단기 자금을 빌릴 때 실제로 형성된 가중평균 금리입니다. 미국 사실상의 기준 금리입니다.',
    source: 'FRB · Federal Reserve Bank of New York',
    basis: '전 영업일 연방기금 거래의 거래량 가중 평균 금리를 일별 산출합니다.',
    tip: 'FOMC 목표 구간(DFEDTARU/L)과 비교해 정책 전달 효과를 확인합니다.',
  },
  T10Y2Y: {
    meaning: '10년 국채 수익률에서 2년 국채 수익률을 뺀 값입니다. 수익률곡선의 기울기(장단기 스프레드)를 나타냅니다.',
    source: 'FRED · DGS10 − DGS2 (Treasury Constant Maturity)',
    basis: '재무부 Constant Maturity 수익률에서 일별 차분으로 계산됩니다.',
    tip: '음수(역전)는 단기 금리가 장기보다 높음을 뜻하며, 과거 경기침체 전에 자주 관측되었습니다. 단, 인과 관계는 논쟁의 여지가 있습니다.',
  },
  T10Y3M: {
    meaning: '10년−3개월 국채 스프레드입니다. 연준이 수익률곡선 역전 판단에 참고한다고 밝힌 지표 중 하나입니다.',
    source: 'FRED · DGS10 − DGS3MO',
    basis: 'Constant Maturity 일별 수익률 차이.',
    tip: '정책 금리(Fed Funds)와 3M 금리가 밀접해, 긴축 사이클 후반 역전 신호로 주목받습니다.',
  },
  CPIAUCSL: {
    meaning: '모든 품목을 포함한 소비자물가지수(CPI) 헤드라인입니다. 가계가 느끼는 생활비 수준의 대표 지표입니다.',
    source: 'BLS · Consumer Price Index for All Urban Consumers (CPI-U)',
    basis: '도시 소비자 표본 가격 조사, Laspeyres형 지수. 월별 공표, 계절조정(SA) 적용.',
    tip: '연준의 공식 목표는 PCE이지만 CPI가 언론·시장에서 가장 널리 인용됩니다.',
  },
  PCEPILFE: {
    meaning: '식품·에너지를 제외한 개인소비지출(PCE) 물가지수입니다. 연준이 2% 인플레 목표 판단에 가장 중시하는 지표입니다.',
    source: 'BEA · Personal Consumption Expenditures',
    basis: 'PCE 지출 구조를 반영한 BEA 국민계정 물가. Fed 선호 지표로 FOMC 성명·점도표에서 핵심 참조.',
    tip: 'CPI 코어보다 Shelter·의료 가중·측정 방식이 달라 같은 시기에도 수치 차이가 날 수 있습니다.',
  },
  UNRATE: {
    meaning: 'U-3 공식 실업률. 경제활동 가능 인구 중 실업 상태이면서 적극 구직 중인 비율입니다.',
    source: 'BLS · Current Population Survey (CPS, 가계 조사)',
    basis: '약 6만 가구 표본 조사에서 매월 노동력 상태를 분류·추정합니다.',
    tip: '참가율(CIVPART) 변화와 함께 봐야 실업률 하락이 고용 증가인지 이탈인지 구분할 수 있습니다.',
  },
  PAYEMS: {
    meaning: '비농업 부문 총 고용(NFP, Nonfarm Payrolls). 월간 고용 보고서의 핵심 숫자로 시장 변동성이 큽니다.',
    source: 'BLS · Current Employment Statistics (CES, 기업 조사)',
    basis: '약 40만 사업체 표본의 급여 명부에서 월별 고용·임금을 집계. 초치·개정이 수반됩니다.',
    tip: '3개월 이동평균과 함께 보면 일회성 노이즈를 줄일 수 있습니다.',
  },
  GDPC1: {
    meaning: '물가 변동을 제거한 실질 GDP입니다. 실제 생산·소비량의 변화를 측정합니다.',
    source: 'BEA · NIPA Table 1.1.6',
    basis: '연쇄 2017달러 기준, 분기별 SAAR(계절조정 연율). 명목 GDP를 GDP 디플레이터로 디플레이트.',
    tip: '성장률(A191RL1Q225SBEA)과 함께 보면 경기 국면 판단에 유용합니다.',
  },
  GDP: {
    meaning: '명목 GDP. 현재 시장 가격으로 측정한 국내총생산 총액입니다.',
    source: 'BEA · NIPA',
    basis: '지출법·소득법·생산법 추정치를 종합한 분기 국민계정.',
    tip: '물가·명목 성장 분석, 부채/GDP 비율 계산에 사용됩니다.',
  },
  M2SL: {
    meaning: 'M2 통화량. 통화(M1)+저축예금·MMDA·소액 정기예금·MMF 등 준화폐를 포함합니다.',
    source: 'FRB · H.6 Money Stock Measures',
    basis: '예금취급기관 보고서 기반 월별 집계, 계절조정.',
    tip: '2020년 이후 급증·2022년 이후 감소 등 QE·QT·예금 이동과 연동해 해석합니다.',
  },
  DTWEXBGS: {
    meaning: '광역 달러지수. 미국 주요 교역국 통화 바스켓 대비 달러의 무역가중 평균 변화를 지수화합니다.',
    source: 'FRB · H.10 / Board of Governors',
    basis: '26개 통화의 무역 가중치와 대미 환율 변화를 결합, 2006=100 기준.',
    tip: '수입 물가·기업 실적·신흥국 자금 흐름에 영향. 실질·명목 지수 구분에 유의.',
  },
  BAMLH0A0HYM2: {
    meaning: 'ICE BofA US High Yield Index Option-Adjusted Spread. 정크(하이일드) 채권의 신용 리스크 프리미엄입니다.',
    source: 'ICE BofA · Merrill Lynch High Yield Master II OAS',
    basis: '하이일드 채권 포트폴리오의 OAS(옵션조정 스프레드)를 일별 산출.',
    tip: 'OAS 급등은 신용 경색·리스크 오프, 축소는 위험 선호 회복 신호로 봅니다.',
  },
  ICSA: {
    meaning: '신규 실업수당 청구 건수(Initial Jobless Claims). 최근 실직 후 처음 UI를 신청한 주 수입니다.',
    source: 'DOL · Employment and Training Administration',
    basis: '주 정부 UI 프로그램 신규 신청 주별 집계. 계절조정·개정 포함.',
    tip: '고주파(주간) 지표로 NFP 선행·경기 둔화 조기 신호로 활용됩니다.',
  },
  CSUSHPISA: {
    meaning: 'S&P/Case-Shiller 20개 대도시 주택가격지수. 동일 주택 재매매 가격 변화를 반복거래법으로 측정합니다.',
    source: 'S&P Dow Jones Indices · Case-Shiller',
    basis: 'County Recorder 매매 기록, repeat-sales 회귀·Laspeyres 결합. 2개월 지연 공표.',
    tip: '모기지 금리(MORTGAGE30US)와 함께 주택 사이클을 분석합니다.',
  },
  GFDEBTN: {
    meaning: '연방정부 총 공공부채(국채 발행 잔액). 재무부가 발행·상환하는 국채의 누적 규모입니다.',
    source: 'Treasury · Fiscal Data / Monthly Statement of the Public Debt',
    basis: '재무부 Debt to the Penny 데이터, 분기·월별 집계.',
    tip: '금리 상승 시 이자비용(FYONET)과 함께 재정 지속가능성 논의에 쓰입니다.',
  },
};

function getMacroGuide(item) {
  const seriesId = item.compute === 'yoy' ? item.base : item.id;
  const seriesGuide = MACRO_SERIES_GUIDES[seriesId] || MACRO_SERIES_GUIDES[item.id];
  const categoryGuide = MACRO_CATEGORY_GUIDES[item.category];

  if (seriesGuide) {
    return {
      ...categoryGuide,
      ...seriesGuide,
      hasSeriesSpecific: true,
    };
  }
  if (categoryGuide) {
    return { ...categoryGuide, hasSeriesSpecific: false };
  }
  return {
    meaning: item.desc || '미국 거시경제 시계열 지표입니다.',
    source: 'Federal Reserve Economic Data (FRED)',
    basis: 'FRED에 등록된 공식 통계·연구 기관 발표 자료를 기반으로 합니다.',
    tip: '차트 추세와 최근 변동, 동일 카테고리 다른 지표와의 비교를 통해 해석하세요.',
    hasSeriesSpecific: false,
  };
}

window.getMacroGuide = getMacroGuide;
window.MACRO_CATEGORY_GUIDES = MACRO_CATEGORY_GUIDES;
window.MACRO_SERIES_GUIDES = MACRO_SERIES_GUIDES;
