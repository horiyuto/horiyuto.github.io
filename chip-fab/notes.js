// ナノ町工場: 業界ノート (glossary). Each entry says what happens in the real industry (with sources and
// years) and how the game simplifies it. Numbers are from public sources; estimates are marked as such.
(function (root) {
  'use strict';

  const NOTES = [
    {
      key: 'models', cat: '業界のしくみ', title: 'IDM・ファブレス・ファウンドリ',
      short: '設計も製造もする会社、設計だけの会社、製造を受ける会社。',
      real: [
        'IDM は設計から製造・販売まで自社（Intel、Samsung、ルネサスなど）。ファブレスは工場を持たず設計に集中（NVIDIA、AMD、Qualcomm）。ファウンドリは他社の設計どおりに作る（TSMC、UMC、GlobalFoundries など）。組立・検査は OSAT（ASE、Amkor）が受けることも多い。',
        'TSMC は1987年に製造専業のモデルを始め、2025年は534社の12,682製品を作った。',
      ],
      game: 'あなたの会社は IDM。自社チップの採用（デザインウィン）と、ファブレスからの製造受託の両方を受けられます。',
      src: [['TSMC 2026', 'https://www.tsmc.com/english/dedicatedFoundry']],
    },
    {
      key: 'node', cat: '技術', title: 'プロセス世代（ノード）',
      short: '「何nm」は製造技術の世代名。いまは実際の寸法そのものではない。',
      real: [
        'TSMC の量産開始は 180nm 1999年、130nm 2001年、65nm 2006年、28nm 2011年、16nm 2015年、7nm 2018年、3nm 2022年、2nm 2025年。350nm の Intel Pentium Pro は1995年発売。',
        'N7 は16nm比で速度30％向上・電力55％削減・密度3倍（それぞれ条件が違う比較）。',
        '世代が進むほど1枚のウェーハに多くのチップが載るが、工場も設計も高くなる。',
      ],
      game: '350nm から 3nm までの7世代。新しい世代ほど性能の高いチップを作れ、同じチップも小さく作れます（＝1枚から多く取れる）。',
      src: [['TSMC 各年の年報・技術ページ', 'https://www.tsmc.com/english/dedicatedFoundry/technology/logic/l_5nm'], ['IEEE Spectrum 2022', 'https://spectrum.ieee.org/a-better-way-to-measure-progress-in-semiconductors']],
    },
    {
      key: 'transistor', cat: '技術', title: 'プレーナ・FinFET・GAA',
      short: 'トランジスタの形。平面 → ひれ状の立体 → まわりを囲む形へ。',
      real: [
        '平面型（プレーナ）から、ひれ状のチャネルをゲートで挟む FinFET へ（Intel 22nm Tri-Gate を2011年に発表）。さらにチャネルを囲む GAA／ナノシートへ（Samsung 3nm 2022年、TSMC N2）。',
        'High-k／メタルゲートは Intel 45nm（2007年）から。銅配線は TSMC 130nm（2001年）で本格化。',
      ],
      game: '構造の違いは、世代ごとの性能・チップの大きさ・製造期間の差として表しています（28nm は High-k、16nm から FinFET、3nm は FinFET→GAA の境目）。各世代の一覧は「プロセス世代（ノード）」に。',
      src: [['Intel 2011', 'https://www.intc.com/news-events/press-releases/detail/655/intel-reinvents-transistors-using-new-3-d-structure'], ['Intel 2007', 'https://www.intel.com/pressroom/archive/releases/2007/20071025corp.htm']],
    },
    {
      key: 'euv', cat: '技術', title: '露光と EUV',
      short: '回路の模様を光で焼き付ける工程。最先端は波長13.5nm の EUV。',
      real: [
        '40nm で193nm の液浸露光、その後は模様を何回かに分けて焼く多重パターニング。TSMC は2019年の N7+ から EUV で量産。',
        'EUV 露光装置は1台約1.8億ドル、次世代の High-NA は約3.8億ドルと報道されている。',
      ],
      game: '7nm と 3nm は「先端棟（EUV 対応）」が必要です。',
      src: [['TSMC 2019 年報', 'https://investor.tsmc.com/sites/ir/annual-report/2019/e_all.pdf'], ['Yole（High-NA の価格）', 'https://www.yolegroup.com/industry-news/asmls-high-na-chipmaking-tool-will-cost-380-million-the-company-already-has-orders-for-10-to-20-machines-and-is-ramping-up-production/']],
    },
    {
      key: 'wafer', cat: '技術', title: 'ウェーハと口径（200mm・300mm）',
      short: 'チップをたくさん作る円い板。大きいほど一度に多く作れる。',
      real: [
        '200mm から 300mm で面積は2.25倍。ただし端の欠けや不良があるので、良品が2.25倍になるとは限らない。450mm は普及しなかった。',
        '200mm も現役。SEMI は2026年に200mm の能力が月770万枚を超えると予測し、多くは80〜350nm（パワー・アナログ・マイコン向け）。',
      ],
      game: '350nm と 130nm は200mm 工場、65〜16nm は300mm 新棟、7nm・3nm は先端棟。ダイ数は「円の面積÷チップ面積−端の欠け」の式で数えています。',
      src: [['TSMC 2001', 'https://pr.tsmc.com/english/news/2315'], ['SEMI 2023（予測）', 'https://www.prnewswire.com/news-releases/global-200mm-fabs-to-reach-record-high-capacity-by-2026-semi-reports-301929955.html']],
    },
    {
      key: 'masks', cat: '工場', title: 'マスク層と製造期間',
      short: '模様の数だけ露光をくり返す。層が多いほど作るのに日数がかかる。',
      real: [
        'マスク層は 28nm で40〜50、14/10nm で約60、7nm で80〜85。1層あたり1〜1.5日（よい工場は0.8日）。28nm の前工程は約40日、7nm は約80〜85日。',
        '成熟世代の例：研究用 350nm CMOS（配線1層）は露光14回、130nm の公開 PDK はマスク項目34、45〜65nm の平均は38枚（調査）。',
        '前工程は最大12週ほど、組立・テスト（後工程）はさらに4〜8週。',
      ],
      game: '製造期間＝マスク層数×1層の日数（はじめ1.35日）。装置エンジニアと天井搬送で短くなります。自社チップは後工程の21日が加わります。',
      src: [['Semiconductor Engineering 2017', 'https://semiengineering.com/battling-fab-cycle-times/'], ['ECIA 2026', 'https://edge.growthzonecms.com/sites/2395/2026/05/Understanding-Semiconductor-Lead-Times.pdf'], ['SkyWater PDK', 'https://skywater-pdk.readthedocs.io/en/main/rules/masks.html']],
    },
    {
      key: 'cycle', cat: '工場', title: '稼働率と待ち時間',
      short: '工場を詰め込みすぎると、ロットが装置の前で待ち、かえって遅くなる。',
      real: [
        'リトルの法則：仕掛品12,000ロット÷月4,000ロット≒3か月。仕掛品を増やすほど製造期間は延びる。',
        'UMC の稼働率は2023年1〜3月期に70％（前年は100％超）。不況では工場が空く。',
        'ウェーハは25枚ずつ FOUP という箱に入れて、天井の搬送レール（長さ約10km の例）で運ぶ。',
      ],
      game: '稼働率が90％を超えると製造期間が延びます。稼働率が低いと、償却費と運転費だけがかかります。',
      src: [['Semiconductor Engineering 2017', 'https://semiengineering.com/battling-fab-cycle-times/'], ['UMC 2023', 'https://www.businesswire.com/news/home/20230726375347/en/UMC-Reports-Second-Quarter-2023-Results'], ['SEMI E10（装置の可用性の定義）', 'https://store-us.semi.org/products/e01000-semi-e10-specification-for-definition-and-measurement-of-equipment-reliability-availability-and-maintainability-ram-and-utilization']],
    },
    {
      key: 'uptime', cat: '工場', title: '装置の可用率と保全',
      short: '装置は定期点検や故障で止まる。止まる時間を減らすのが装置エンジニアの腕。',
      real: [
        'ASML の High-NA EUV の可用率は2026年7月時点で84％（年末の目標は90％）と報道された。',
        '旧世代のエッチ・成膜装置のチャンバー洗浄は約1,500〜5,000枚ごと、シール交換は90〜180日ごとという保守会社の目安がある。',
      ],
      game: '装置エンジニアの力でラインの可用率（およそ78〜96％）が決まります。実際に作れる量＝ライン能力×可用率。',
      src: [['Bits&Chips 2026', 'https://bits-chips.com/article/asml-expects-high-na-euv-to-reach-production-grade-availability-by-year-end/'], ['ESCT 2026', 'https://esct-fab-support.com/preventive-maintenance-legacy-fab-tools/']],
    },
    {
      key: 'yield', cat: '工場', title: '歩留まりと欠陥密度',
      short: '作ったチップのうち良品の割合。大きいチップほど不良に当たりやすい。',
      real: [
        '簡易ポアソンモデル：歩留まり＝exp(−チップ面積×欠陥密度D0)。D0 が0.1個/cm²なら、1cm²のチップで90.5％、4cm²で67％。',
        '新しい世代は欠陥が多く、量産しながら下げていく。TSMC N7 は量産開始3四半期後に D0 約0.09（二次報道）。',
      ],
      game: '同じ式で計算。D0 は世代を立ち上げた直後が高く、生産量・プロセス／品質担当・欠陥検査装置で毎月下がります。AI 用の大きなチップは特に歩留まりが効きます。',
      src: [['特許 US6311139（モデルの例）', 'https://patents.google.com/patent/US6311139'], ['CloudsPress 2026（N7 の D0）', 'https://www.cloudspress.com/better-yield-on-5nm-than-7nm-tsmcs-update-on-n5-defect-rates/']],
    },
    {
      key: 'ramp', cat: '工場', title: '新世代の立ち上げ',
      short: '試験生産→量産→改善。量産が始まっても歩留まりはまだ上がっていく。',
      real: [
        'TSMC N3 は2021年12月に試験生産の報道、2022年12月29日に量産入りを発表。N5 は2019年4月にリスク生産中、2020年7月には量産中だった。',
        '日本の Rapidus は2023年9月に着工、2025年4月にパイロットライン、2027年に量産を目指す。約100人を米 IBM に派遣して技術を学んだ。',
      ],
      game: '「投資」→「世代」で立ち上げ。露光装置などの費用を払い、プロセス技術者が開発を進めます。海外派遣から戻った人がいると速くなります。',
      src: [['TSMC 2022', 'https://pr.tsmc.com/english/news/2986'], ['Rapidus', 'https://www.rapidus.inc/en/iim/']],
    },
    {
      key: 'capex', cat: 'お金', title: '工場への投資額',
      short: '工場は巨額。費用の大半は装置。',
      real: [
        'JASM 熊本第1工場（2022年計画）は月5.5万枚で約86億ドル。月1,000枚あたり約1.56億ドル。TSMC アリゾナ第1工場（2020年計画）は月2万枚で約120億ドル（2029年までの総支出）。',
        '200mm の新設は月5万枚で最大約10億ドル（SEMI 担当者の概算）。装置は工場費用の65〜80％。',
        '設備投資は売上の3〜5割に達する。TSMC は2023〜25年に売上の43.9％、33.0％、33.4％。',
      ],
      game: 'ライン1本（月1,000枚）の値段は 28nm で230億円（JASM の計画値ほぼそのまま）、7nm で900億円（アリゾナの計画値）。建屋と新世代の立ち上げ費は、ゲームの小さな工場に合わせて実際より小さくしています。',
      src: [['TSMC 2022（JASM）', 'https://pr.tsmc.com/english/news/2911'], ['TSMC 2020（アリゾナ）', 'https://pr.tsmc.com/english/news/2033'], ['Semiconductor Engineering 2022', 'https://semiengineering.com/200mm-shortages-may-persist-for-years/']],
    },
    {
      key: 'depr', cat: 'お金', title: '減価償却',
      short: '装置の代金を何年かに分けて費用にする。現金はすぐ出るが、利益は少しずつ減る。',
      real: [
        'TSMC は装置を5年、建物を10〜20年の定額法で償却。売上原価のうち償却費は2023〜25年に49.9％、48.5％、41.8％。日本の法定耐用年数も半導体製造装置は5年。',
        '償却が終わった古いラインは、安い値段でも利益が出る。だから成熟世代の工場は長く使われる。',
      ],
      game: 'ライン・立ち上げ費・設備は60か月、建屋は180か月で償却。経営画面で「営業利益」と「現金の増減」が違うのはこのためです。最初の350nm ライン2本は償却済み。',
      src: [['TSMC Form 20-F 2025', 'https://investor.tsmc.com/sites/ir/sec-filings/2025_20F%20Report.pdf'], ['semimap（耐用年数）', 'https://semimap.ai/site/used-semiconductor-equipment/guide/useful-life/']],
    },
    {
      key: 'waferprice', cat: 'お金', title: 'ウェーハ1枚の値段',
      short: 'ファウンドリが受け取る、加工済みウェーハ1枚の値段。世代ごとに大きく違う。',
      real: [
        'CSET の2020年の推計：65nm 1,937ドル、28nm 2,891ドル、16/12nm 3,984ドル、7nm 9,346ドル、5nm 16,988ドル。Silicon Analysts（2026）は TSMC 3nm を18,000〜27,000ドルと集計。',
        '200mm は2021年に一般的な品で600〜700ドル。品薄の時期には130nm の枠が1,000ドルで落札された報道も。350nm の価格は公開推計を確認できなかった。',
      ],
      game: '受託の単価は 65nm 29万円、28nm 43万円、16nm 60万円、7nm 140万円、3nm 300万円（1ドル150円）。350nm 6万円と130nm 10万円は仮の値です。',
      src: [['CSET 2020（p.44-45）', 'https://cset.georgetown.edu/wp-content/uploads/AI-Chips—What-They-Are-and-Why-They-Matter-1.pdf'], ['Silicon Analysts 2026', 'https://siliconanalysts.com/data/wafer-pricing'], ['Hi-Semicon 2021', 'https://www.hi-semicon.com/info-detail/id-64.html?lang=en']],
    },
    {
      key: 'asp', cat: 'お金', title: 'チップの値段（ASP）',
      short: '1個の平均単価。マイコンやアナログは数十〜百円ほど。',
      real: [
        '2021年のマイコンは 202億ドル÷312億個＝約0.65ドル、アナログIC は 741億ドル÷2,151億個＝約0.34ドル（IC Insights）。',
        'マイコンやアナログの大手は粗利率およそ50％前後。AI 向けはずっと大きい。',
      ],
      game: '売値＝その世代のウェーハ代÷良品数×上乗せ＋組立テスト代。新しい世代で小さく作れば原価が下がって儲かり、歩留まりが悪いと損します。350nm のマイコンは約158円、65nm だと約112円。上乗せ倍率はゲームの仮定です。',
      src: [['IC Insights 2022（MCU）', 'https://www.icinsights.com/files/data/articles/documents/1461.pdf'], ['IC Insights 2022（アナログ）', 'https://www.icinsights.com/data/articles/documents/1442.pdf']],
    },
    {
      key: 'design', cat: 'お金', title: '設計費とマスク代',
      short: '最先端のチップは設計だけで数百億円。マスク一式も高い。',
      real: [
        'IBS の推計（高度な SoC）：65nm 2,900万ドル、28nm 5,100万ドル、16nm 1億600万ドル、7nm 2億9,800万ドル、5nm 5億4,200万ドル。IP・検証・ソフト・試作まで含む。',
        'マスク一式は28nm で約225万ドル、16nm で約570万ドル（2017年の推計）。設計ミスがあるとマスクを作り直す（再設計・リスピン）。',
      ],
      game: '開発費＝世代の SoC 設計費×品種の割合。テープアウトのときにマスク代。検証の力が弱いと作り直しになり、マスク代がもう一度かかります。',
      src: [['SIA・BCG 2022（p.15）', 'https://www.semiconductors.org/wp-content/uploads/2022/11/2022_The-Growing-Challenge-of-Semiconductor-Design-Leadership_FINAL.pdf'], ['ASPLOS 2017（マスク代）', 'https://doi.org/10.1145/3037697.3037749']],
    },
    {
      key: 'margin', cat: 'お金', title: '利益率と好不況',
      short: '好況では大きく儲かり、不況では赤字にもなる。',
      real: [
        'TSMC の粗利率は2023〜25年に54.4％、56.1％、59.9％。メモリは振れが大きく、Micron の営業利益率は FY23 の −37％から FY25 は26.1％へ。成熟世代中心の GlobalFoundries の粗利率は28.4％→24.9％。',
      ],
      game: '在庫調整の時期は稼働率が落ち、償却費が重くのしかかります。現金が3か月続けてマイナスだと倒産です。',
      src: [['TSMC Form 20-F 2025', 'https://investor.tsmc.com/sites/ir/sec-filings/2025_20F%20Report.pdf'], ['Micron（SEC 開示）', 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000723125.json']],
    },
    {
      key: 'cycleMarket', cat: '市場', title: 'シリコンサイクル（好況と不況）',
      short: '半導体は品薄と在庫あまりをくり返す。',
      real: [
        '世界市場は2001年に32％減、2009年に9.0％減、2019年に12.0％減（メモリは32.6％減）、2023年に8.2％減。',
        '2021〜22年は逆に品薄。車載マイコンの納期は約15週→30週に延び、2021年は約950万台分の車が作れなかった（推計）。買い手の在庫は2019年の40日分から2021年は5日分未満に。',
        '品薄のときは多めに重複発注（ダブルブッキング）が起き、あとでキャンセルが出やすい。',
      ],
      game: '市況は「好況（品薄）」「平常」「在庫調整」の3つ。在庫調整に入ると、契約の数量が削られることがあります。',
      src: [['WSTS', 'https://www.wsts.org/76/103/WSTS-Semiconductor-Market-Forecast-Spring-2010'], ['FRB 2026', 'https://www.federalreserve.gov/econres/notes/feds-notes/when-the-chips-went-down-motor-vehicle-production-and-the-2021-2022-semiconductor-shortages-20260928.html'], ['米商務省 2022', 'https://www.commerce.gov/news/blog/2022/01/results-semiconductor-supply-chain-request-information']],
    },
    {
      key: 'market', cat: '市場', title: '市場の大きさと用途',
      short: '世界の半導体は年に約8,000億ドル。用途によって欲しいチップが違う。',
      real: [
        '世界売上は2024年6,305億ドル、2025年7,956億ドル。2025年はロジック37.6％、メモリ28.9％、アナログ10.9％、マイクロ10.7％。',
        'TSMC の2025年売上は HPC（AI など）58％、スマホ29％、車載5％。車は MCU・アナログ・パワー、スマホは SoC とカメラ、データセンターは高性能ロジックと電源が要る。',
      ],
      game: '用途は車載・産業機器・家電・スマホ・データセンター/AI の5つ。品種との相性（◎○△）があり、データセンターは年々伸び、家電は少しずつ縮みます。',
      src: [['WSTS 2026', 'https://www.wsts.org/76/103/Global-Semiconductor-Market-grows-26-in-2025-to-796B'], ['TSMC Form 20-F 2026', 'https://www.sec.gov/Archives/edgar/data/1046179/000162828026025362/tsm-20251231.htm']],
    },
    {
      key: 'designwin', cat: '市場', title: 'デザインウィン',
      short: 'お客さんの製品の設計図に、自社のチップを採用してもらうこと。',
      real: [
        '顧客が部品を評価して設計に採用する。採用されても、相手の製品が売れなければ量産にならない。FAE（技術営業）が顧客の設計を手伝う。',
        '顧客は供給が止まるのを恐れ、2社から買う（セカンドソース）ことも多い。',
      ],
      game: '「受注」の自社チップの商談がデザインウィン。条件の性能を満たすチップが必要です。「半量で受ける」は二社購買のイメージ。',
      src: [['Exponential Advisory 2026', 'https://exponentialadvisory.io/insights/how-do-semiconductor-startups-win-design-ins-with-oems'], ['ローム（顧客志向）', 'https://www.rohm.co.jp/company/about/business/strengths/customer-orientation']],
    },
    {
      key: 'aec', cat: '市場', title: '車載認定（AEC-Q100）',
      short: '車のチップは厳しい信頼性試験に合格しないと使ってもらえない。',
      real: [
        'AEC-Q100 は IC の信頼性評価の規格。Grade 1 は −40〜125℃で動く必要がある。工程の承認（PPAP）は別の仕組み。',
        '車は長く作るので供給も長い。NXP は車載マイコンなどで10年・15年の長期供給制度を持つ。',
      ],
      game: '「開発」で完成したチップに車載認定をかけると、車載の商談を受けられます。品質の人が多いほど早く終わり、車載の契約は24〜36か月と長めです。',
      src: [['日清紡マイクロデバイス', 'https://www.nisshinbo-microdevices.co.jp/en/applications/automotive/aecq100.html'], ['NXP 2021', 'https://www.nxp.com/company/about-nxp/newsroom/NW-NXP-EXTENDS-PRODUCT-LONGEVITY-FOR-MULTIPLE']],
    },
    {
      key: 'lta', cat: '市場', title: '長期契約と前払い',
      short: '品薄のとき、お客さんがお金を先に払って生産枠を押さえる。',
      real: [
        'GlobalFoundries と Qualcomm は2022年、2028年までのウェーハ供給を約束する長期契約（LTA）を延長した。前払いや購入義務の条件は契約ごとに違う。',
        '納期遅れの違約金に業界共通の率はない（契約次第）。',
      ],
      game: '一部の商談に前払いがつきます。受けた時点で現金が入り、納品のたびに売上として消化されます。足りない納品は評判が下がり、大きく不足すると違約金がかかります（率はゲームの仮定）。',
      src: [['GlobalFoundries 2022', 'https://www.prnewswire.com/news-releases/globalfoundries-and-qualcomm-announce-extension-of-long-term-agreement-to-secure-us-supply-through-2028-301601262.html'], ['National Law Review 2021', 'https://natlawreview.com/article/practical-considerations-auto-suppliers-navigating-supply-chain-disruptions']],
    },
    {
      key: 'pricewar', cat: '市場', title: '成熟世代の値下げ競争',
      short: '古い世代は作れる会社が多く、値段で競争になりやすい。',
      real: [
        '2021年の品薄では成熟世代で10〜20％の値上げが予測された。逆に2024年には、中国のファウンドリが成熟世代で最大40％安い見積もりを出していると報道された。',
      ],
      game: 'ときどき「成熟世代の値下げ競争」が起き、28nm 以前の受託単価が6か月ほど下がります。',
      src: [['TrendForce 2024', 'https://www.trendforce.com/news/2024/12/09/news-chinas-smic-hua-hong-reportedly-pressure-taiwan-foundries-with-an-up-to-40-discount-on-mature-nodes/']],
    },
    {
      key: 'backend', cat: '工場', title: '後工程（組立・検査）',
      short: 'ウェーハを切ってパッケージに入れ、最後にテストする。',
      real: [
        'ウェーハテスト→ダイシング（切断）→パッケージ→最終テスト。組立・テストは4〜8週かかる。AI 向けは CoWoS（2012年量産開始）のような先端パッケージと HBM が出荷のボトルネックになる。',
      ],
      game: '自社チップは前工程のあとに後工程21日と、1個ごとの組立テスト代がかかります。ファウンドリ受託はウェーハのまま納品します。',
      src: [['ECIA 2026', 'https://edge.growthzonecms.com/sites/2395/2026/05/Understanding-Semiconductor-Lead-Times.pdf'], ['TSMC CoWoS', 'https://3dfabric.tsmc.com/english/dedicatedFoundry/technology/cowos.htm']],
    },
    {
      key: 'roles', cat: '人', title: '半導体の仕事',
      short: '工場の人と、設計の人と、お客さんと話す人。',
      real: [
        '工場側：プロセス（工程の条件）、装置（導入・保全）、歩留まり改善、品質保証・信頼性、生産管理、オペレーター、施設（水・ガス・電気）。',
        '設計側：アーキテクト、回路（RTL）、検証、レイアウト（物理設計）、アナログ、テスト設計。営業と FAE（技術営業）が採用を取ってくる。',
      ],
      game: '社員は5職種。設計＝開発の速さと性能、プロセス＝立ち上げと歩留まり、装置＝可用率と製造期間、品質＝歩留まりと車載認定、営業＝商談の数・大きさ・単価。',
      src: [['厚生労働省 job tag', 'https://shigoto.mhlw.go.jp/User/Occupation/Detail/268'], ['ChipVerify', 'https://chipverify.com/chip-design-careers/from-idea-to-silicon-who-does-what']],
    },
    {
      key: 'training', cat: '人', title: '育成と研修',
      short: '一人前になるまで長くかかる。だから人を育てるのが大事。',
      real: [
        'ASML ジャパンの装置エンジニアは、e ラーニング2〜3週間＋海外での実機研修10週間＋約3か月の OJT。分野によっては一人前まで約10年。TSMC の研修は2024年に1人あたり100.5時間。',
        'JASM の社員は2022年11月から台湾で研修した。',
      ],
      game: '研修中はその人が不在になります（社内研修5日、装置メーカー研修25日、海外派遣45日）。その分、能力が大きく伸びます。',
      src: [['ASML Japan', 'https://note.com/asmljapan/n/nbbee81e3c116'], ['厚生労働省 job tag', 'https://shigoto.mhlw.go.jp/User/Occupation/Detail/267'], ['TSMC 2024 年報', 'https://investor.tsmc.com/sites/ir/annual-report/2024/2024-Annual%20Report-E.pdf']],
    },
    {
      key: 'cert', cat: '人', title: '半導体製品製造技能検定',
      short: '国の技能検定。特級・1級・2級がある。',
      real: [
        '受検には実務経験が必要（2級は2年、1級は7年、特級は1級合格後5年など）。',
      ],
      game: 'プロセス・装置・品質の人が受けられます。実務年数の代わりに Lv が条件。合格すると能力にボーナス。',
      src: [['厚生労働省', 'https://www.mhlw.go.jp/content/11800000/001224155.pdf']],
    },
    {
      key: 'talent', cat: '人', title: '人手不足と引き抜き',
      short: '世界中で技術者が足りない。',
      real: [
        '日本の主要9社で10年間に4.3万人が必要（JEITA）。米国は2030年までに6.7万人が埋まらない見込み、EU は約6.5万人不足、台湾は2025年5月に約3.4万人の求人。',
        'JASM の2023年新卒の初任給は学部28万円・修士32万円・博士36万円で、地域の水準より高いと話題になった。',
      ],
      game: '応募は毎月2〜4人だけ。経験者はたまにしか来ません。腕のいい社員にはよその会社から声がかかります。',
      src: [['内閣府 2024', 'https://www5.cao.go.jp/j-j/cr/cr24-2/chr24-2_03-01.html'], ['Oxford Economics/SIA', 'https://www.oxfordeconomics.com/resource/chipping-away-assessing-and-addressing-the-labor-market-gap-facing-the-us-semiconductor-industry/'], ['newswitch', 'https://newswitch.jp/p/31021']],
    },
    {
      key: 'campus', cat: '人', title: '大学・高専との連携',
      short: '地域ぐるみで半導体の人を育てる動き。',
      real: [
        '熊本大学は2024年に半導体の新しい課程を開き、九州では2022年に産学官のコンソーシアムができた。北海道大学は Rapidus と2024年に連携、東北大学は S-Hub を開いた。',
      ],
      game: '「投資」→「設備」の連携講座で、応募者が増え、はじめの能力も上がります。',
      src: [['内閣府 2024', 'https://www5.cao.go.jp/j-j/cr/cr24-2/chr24-2_03-01.html'], ['九州経済産業局 2022', 'https://www.kyushu.meti.go.jp/press/2203/220329_1.html']],
    },
    {
      key: 'shift', cat: '人', title: '交替勤務とクリーンルーム',
      short: '工場は24時間止まらない。防塵服で交替で働く。',
      real: [
        '8時間3交替や12時間2交替。クリーンルームでは防塵服を着る。疲れは事故やミスのもとになる。',
      ],
      game: '製造系の社員は体力の減りが速く、疲れると力が半分に。休憩室で回復が速くなり、「休暇」で全快します。',
      src: [['厚生労働省 job tag', 'https://shigoto.mhlw.go.jp/User/Occupation/Detail/268'], ['CDC NIOSH', 'https://www.cdc.gov/niosh/learning/safetyculturehc/module-2/9.html']],
    },
    {
      key: 'water', cat: '工場', title: '水と電気',
      short: '工場は大量の超純水と電気を使う。',
      real: [
        'TSMC は2019年に1日約15.6万トンの水を使った。2021年の台湾の大渇水では給水車を手配した。',
      ],
      game: '「渇水」が起きると生産が少し落ちます。超純水リサイクルがあれば平常どおり。',
      src: [['RFI 2021', 'https://www.rfi.fr/en/business-and-tech/20210421-taiwan-s-worst-drought-in-decades-deepens-chip-shortage-jitters'], ['Investing.com 2021', 'https://www.investing.com/news/technology-news/chipmakers-in-droughthit-taiwan-order-water-trucks-to-prepare-for-the-worst-2427785']],
    },
    {
      key: 'disaster', cat: '工場', title: '火災と地震',
      short: '工場が止まると、世界中の製品づくりが止まることもある。',
      real: [
        'ルネサス那珂工場は2021年3月19日に火災、4月17日に生産を再開し、6月24日に火災前の生産能力に戻った。2011年の東日本大震災でも被災し、6月に再開した。',
      ],
      game: '「装置火災」で1ラインが35日止まり、「地震」では点検のため数日間生産が半分になります。',
      src: [['ルネサス 2021', 'https://www.renesas.com/ja/about/press-room/update-10-notice-regarding-semiconductor-manufacturing-factory-naka-factory-fire-production-capacity'], ['IEEE Spectrum', 'https://spectrum.ieee.org/how-japanese-chipmaker-renesas-recovered-from-the-earthquake']],
    },
    {
      key: 'subsidy', cat: '政策', title: '補助金と国の戦略',
      short: '各国が工場を呼び込むために大きなお金を出している。',
      real: [
        'JASM の助成上限は当初、第1工場4,760億円・第2工場7,320億円。Rapidus は2022〜26年度の研究開発支援の上限が約2.35兆円。日本政府は2030年度までに AI・半導体へ10兆円以上の公的支援を表明。',
        '米国 CHIPS 法は527億ドル（Intel 78.65億、TSMC 66億、Micron 61.65億、Samsung 47.45億ドルの交付決定）。ドイツは ESMC に50億ユーロ。',
      ],
      game: '「補助金に採択」されると、12か月以内に次の世代を立ち上げれば費用の1/3が出ます。',
      src: [['JETRO アジア経済研究所 2026', 'https://www.ide.go.jp/Japanese/IDEsquare/Eyes/2026/ISQ202620_023.html'], ['GAO 2026', 'https://files.gao.gov/reports/GAO-26-109121/index.html'], ['首相官邸 2024', 'https://www.kantei.go.jp/jp/103/statement/2024/1122bura.html']],
    },
    {
      key: 'japan', cat: '政策', title: '日本の半導体',
      short: 'かつては世界の半分。いまは素材・装置・パワー・センサーが強い。',
      real: [
        '日本メーカーの世界シェアは1986年46％、1988年に50％超。1986年に日米半導体協定。',
        'いまはキオクシア（NAND）、ルネサス（車載マイコン）、ソニー（イメージセンサー）、ローム・富士電機・三菱電機（パワー）、装置・材料では東京エレクトロン、レーザーテック、ディスコ、信越化学、SUMCO、JSR など。',
        'JASM 熊本第1工場は2024年末に40nm 製品の量産を始めた。',
      ],
      game: 'このゲームは日本の地方の小さな工場から始まります。会社や人物の名前は架空です。',
      src: [['半導体産業人協会 2018', 'http://www.shmj.or.jp/museum2010/exhibi065.htm'], ['JETRO アジア経済研究所 2026', 'https://www.ide.go.jp/Japanese/IDEsquare/Eyes/2026/ISQ202620_023.html']],
    },
    {
      key: 'convert', cat: 'お金', title: '古いラインの使い道',
      short: '古い世代も需要がある。新しい世代に作り替えることもできる。',
      real: [
        '200mm の工場はパワー・アナログ・マイコン向けに今も増えている。2022年の200mm 不足では中古装置が新品並みの値段になり、300mm 装置を200mm 用に改造する例もあった。',
        '既存の200mm 工場ごと買う例も（Vishay が英国の工場を約1.77億ドルで取得、2024年）。',
      ],
      game: '「世代を切り替え」で、建屋と一部の装置を活かして新ラインの75％の値段で作り替えられます。工事の間は止まります。',
      src: [['Semiconductor Engineering 2022', 'https://semiengineering.com/200mm-shortages-may-persist-for-years/'], ['SEMI 2023（予測）', 'https://www.prnewswire.com/news-releases/global-200mm-fabs-to-reach-record-high-capacity-by-2026-semi-reports-301929955.html']],
    },
    {
      key: 'simplify', cat: 'このゲームについて', title: 'ゲームで簡単にしたところ',
      short: '現実とちがうところの一覧。',
      real: [
        '実際の大工場は月数万〜10万枚超（TSMC の GIGAFAB は月10万枚超）。先端工場の建設は1兆円規模。メモリ（DRAM・NAND）は工程も市場も別物。',
      ],
      game: 'ゲームのライン1本は月1,000枚。建屋と新世代の立ち上げ費は小さな工場に合わせて縮めています。時間は大きく短縮。社員1人は中心の技術者で、オペレーターや交替要員はラインの運転費に含めています。350nm・130nm のウェーハ価格、一部のライン価格、上乗せ倍率、違約金はゲームの仮定。為替は1ドル150円で固定。メモリは扱いません。',
      src: [['TSMC（GIGAFAB）', 'https://www.tsmc.com/english/dedicatedFoundry/manufacturing/gigafab']],
    },
  ];

  const byKey = Object.fromEntries(NOTES.map((n) => [n.key, n]));
  root.FabNotes = { NOTES, byKey };
})(typeof self !== 'undefined' ? self : this);
