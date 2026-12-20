// ナノ町工場: rules and state of a small semiconductor company. No DOM, so the Node tests load it too.
// Money is in 億円 (100 million yen). One tick is one day; a month is 30 days.
// Reference values from public sources are listed in REF and shown in the game's 業界ノート;
// everything else is a game assumption, chosen so that a career fits in an evening.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FabEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = 2;
  const MONTH = 30;
  const TIRED = 25;
  const USD = 150 / 1e8;              // 1 US dollar in 億円, at the game's rate of 150 yen
  const LOT = 25;                     // wafers in one FOUP

  // ---- process generations ----
  // masks: mask layers (28nm 40-50, 7nm 80-85: Semiconductor Engineering 2017; 45-65nm average 38: eBeam
  // Initiative 2019; 130nm PDK 34 mask items: SkyWater; 3nm 85-100: secondary estimate; 350nm: assumption).
  // dayPerLayer starts at 1.35 (public rule of thumb: 1-1.5 days per layer, good fabs 0.8).
  // price: foundry price of a processed wafer in 万円 at 150 yen a dollar (65/28/16/7nm: CSET 2020 model
  // $1,937/$2,891/$3,984/$9,346; 3nm: Silicon Analysts 2026 $18,000-27,000; 130nm: 2021 report of
  // $600-700 for usual 8-inch wafers; 350nm: assumption). material: wafer, chemicals and gases (万円).
  // line: one production line for 1,000 wafers a month in 億円 (200mm: SEMI 2022, about $20M per 1,000
  // incl. building; 28nm: JASM plan 2022 $8.6B / 55,000; 7nm: TSMC Arizona plan 2020 $12B / 20,000;
  // others: assumption). opex: monthly running cost (shift operators, maintenance, power, water).
  // design: design cost of an advanced SoC in 億円 (IBS via SIA/BCG 2022: 65nm $29M, 28nm $51M,
  // 16nm $106M, 7nm $298M, 5nm $542M used for 3nm); smaller chips pay a share. mask: one mask set
  // (28nm $2.25M, 16nm $5.7M: 2017 estimates). d0: defects per cm², new and mature.
  // bringUp: lithography tools and process development; scaled down to the game's small fab.
  const NODES = [
    { name: '350nm', wafer: 200, year: 1995, fet: 'プレーナ', litho: 'i線ステッパー', masks: 20, price: 6, material: 1.2, line: 15, opex: 0.22, design: 4, mask: 0.4, d0: [0.3, 0.05], perf: 1, bringUp: 0, building: 'b200' },
    { name: '130nm', wafer: 200, year: 2001, fet: 'プレーナ（銅配線）', litho: 'KrF/ArF 露光装置', masks: 32, price: 10, material: 2, line: 25, opex: 0.3, design: 12, mask: 1, d0: [0.4, 0.06], perf: 2.4, bringUp: 30, building: 'b200' },
    { name: '65nm', wafer: 300, year: 2006, fet: 'プレーナ', litho: 'ArF 露光装置', masks: 38, price: 29, material: 4, line: 110, opex: 0.55, design: 43, mask: 1.8, d0: [0.45, 0.07], perf: 4.2, bringUp: 80, building: 'b300' },
    { name: '28nm', wafer: 300, year: 2011, fet: 'プレーナ（High-k/メタルゲート）', litho: 'ArF 液浸露光装置', masks: 45, price: 43, material: 6, line: 230, opex: 0.85, design: 77, mask: 3.4, d0: [0.5, 0.07], perf: 7, bringUp: 300, building: 'b300' },
    { name: '16nm', wafer: 300, year: 2015, fet: 'FinFET', litho: 'ArF 液浸＋多重パターニング', masks: 60, price: 60, material: 9, line: 330, opex: 1.2, design: 159, mask: 8.6, d0: [0.5, 0.08], perf: 10, bringUp: 600, building: 'b300' },
    { name: '7nm', wafer: 300, year: 2018, fet: 'FinFET', litho: 'EUV 露光装置', masks: 80, price: 140, material: 16, line: 900, opex: 2.2, design: 447, mask: 15, d0: [0.5, 0.09], perf: 16, bringUp: 1200, building: 'euv' },
    { name: '3nm', wafer: 300, year: 2022, fet: 'FinFET → GAA', litho: 'EUV 露光装置（多数）', masks: 90, price: 300, material: 30, line: 1800, opex: 3.6, design: 813, mask: 30, d0: [0.5, 0.1], perf: 24, bringUp: 2500, building: 'euv' },
  ];

  const BUILDINGS = {
    b200: { name: '200mm 工場', slots: 6, price: 0, text: '最初の建屋。200mm ウェーハのラインを 6 本まで置ける' },
    b300: { name: '300mm 新棟', slots: 8, price: 150, text: '300mm ウェーハ用のクリーンルーム。65nm〜16nm のラインを 8 本まで' },
    euv: { name: '先端棟（EUV対応）', slots: 8, price: 800, text: 'EUV 露光装置を置ける先端クリーンルーム。7nm・3nm のラインを 8 本まで' },
  };
  const BUILDING_ORDER = ['b200', 'b300', 'euv'];

  // ---- chips and markets ----
  // area: die area in mm² at the first generation that can make it; newer generations shrink logic.
  // share: part of NODES[].design a project costs. markup: what customers pay for a good die, as a
  // multiple of its wafer cost at the generation the market expects (makers of MCUs and analog chips
  // run gross margins near 50%; AI chips far more; the multiples are game assumptions).
  // pack: assembly and test per chip in yen. Reference ASPs, 2021 (IC Insights): MCU about $0.65,
  // analog IC about $0.34.
  const TYPES = {
    power: { name: 'パワー半導体', short: 'パワー', nodes: [0, 1], area: 12, share: 0.08, markup: 1.9, pack: 12, work: 30, shrink: false },
    analog: { name: '電源IC・アナログ', short: 'アナログ', nodes: [0, 1, 2, 3], area: 8, share: 0.1, markup: 2.1, pack: 9, work: 35, shrink: false },
    mcu: { name: 'マイコン（MCU）', short: 'マイコン', nodes: [0, 1, 2, 3, 4], area: 30, share: 0.2, markup: 2.2, pack: 15, work: 50, shrink: true },
    sensor: { name: 'イメージセンサー', short: 'センサー', nodes: [1, 2, 3], area: 45, share: 0.25, markup: 2.3, pack: 60, work: 60, shrink: true },
    soc: { name: 'スマホ用SoC', short: 'SoC', nodes: [3, 4, 5, 6], area: 110, share: 1, markup: 2.5, pack: 300, work: 120, shrink: true },
    ai: { name: 'AIアクセラレータ', short: 'AI', nodes: [5, 6], area: 600, share: 1.4, markup: 6, pack: 60000, work: 180, shrink: true },
  };
  const TYPE_KEYS = Object.keys(TYPES);

  const MARKETS = {
    car: { name: '車載', customer: ['みなと自動車', 'しろくま電装', 'あさひモーターズ'], wants: { power: 3, analog: 2, mcu: 3, sensor: 2 }, months: [24, 36], qual: true },
    ind: { name: '産業機器', customer: ['かがみ精機', 'つばめロボティクス', 'ゆうぐれ電機'], wants: { power: 3, analog: 3, mcu: 3, sensor: 1 }, months: [12, 24] },
    home: { name: '家電', customer: ['ほしぞら家電', 'こはる電器', 'みどり家電'], wants: { power: 2, analog: 3, mcu: 2, sensor: 1, soc: 1 }, months: [6, 12] },
    phone: { name: 'スマホ', customer: ['ことり通信', 'あおいモバイル', 'ペンギンフォン'], wants: { analog: 2, sensor: 3, soc: 3 }, months: [6, 12] },
    dc: { name: 'データセンター・AI', customer: ['くもまどクラウド', 'ふくろうAI', 'やまびこデータ'], wants: { power: 1, analog: 1, soc: 1, ai: 3 }, months: [6, 18] },
  };
  const MARKET_KEYS = Object.keys(MARKETS);
  const FABLESS = ['ハミングチップ', 'ねこのてセミコン', 'あめんぼデザイン', 'ゆきうさぎLSI', 'そよかぜシリコン', 'たんぽぽファブレス'];

  // ---- people ----
  const ROLES = {
    design: { name: '設計', long: '設計エンジニア', text: 'チップの設計（仕様・回路・検証・レイアウト）。開発の速さと性能を決める', pay: 0.0055 },
    process: { name: 'プロセス', long: 'プロセス技術者', text: '工程の条件づくりと新世代の立ち上げ。欠陥を減らし、立ち上げを早める', pay: 0.0055 },
    equip: { name: '装置', long: '装置エンジニア', text: '装置の導入・点検・修理。止まる時間を減らし、製造期間を縮める', pay: 0.005 },
    quality: { name: '品質', long: '歩留まり・品質', text: '不良のデータを調べて原因を絞る。歩留まりの改善と車載認定を進める', pay: 0.005 },
    sales: { name: '営業', long: '営業・FAE', text: 'お客さんの設計に採用してもらう。商談の数と条件を良くする', pay: 0.0055 },
  };
  const ROLE_KEYS = Object.keys(ROLES);

  // Training courses. days: time away from work.
  const COURSES = {
    basic: { name: '社内研修（座学・安全）', days: 5, cost: 0.003, gain: [3, 5], text: '基礎を固める。5日間' },
    vendor: { name: '装置メーカー研修', days: 25, cost: 0.03, gain: [8, 12], roles: ['equip', 'process'], text: '実機で学ぶ長期研修。25日間' },
    abroad: { name: '海外の提携先へ派遣', days: 45, cost: 0.08, gain: [12, 18], text: '先端の現場で学ぶ。45日間・次の世代の立ち上げも早まる' },
    eda: { name: '設計ツール講習', days: 10, cost: 0.01, gain: [5, 8], roles: ['design'], text: '設計ツールを使いこなす。10日間' },
    rest: { name: '休暇', days: 4, cost: 0, gain: [0, 0], text: '4日休んで体力を回復' },
  };
  // 半導体製品製造技能検定 (national skills test). lv: level required in the game (the real exam asks for
  // years of experience: 2級 2 years, 1級 7 years, 特級 5 years after 1級).
  const CERTS = [
    { id: 'g2', name: '技能検定2級', lv: 3, skill: 30, fee: 0.0002, bonus: 0.05 },
    { id: 'g1', name: '技能検定1級', lv: 7, skill: 55, fee: 0.0003, bonus: 0.1 },
    { id: 'gs', name: '技能検定特級', lv: 12, skill: 80, fee: 0.0003, bonus: 0.15 },
  ];
  const CERT_ROLES = ['process', 'equip', 'quality'];

  const FACILITIES = {
    inspect: { name: '欠陥検査装置', price: 20, max: 3, text: '欠陥を早く見つけ、欠陥密度の下がり方が速くなる' },
    amhs: { name: '天井搬送（AMHS/OHT）', price: 30, max: 2, text: 'FOUP を自動で運ぶ。マスク1層あたりの日数が縮む' },
    eda: { name: '設計サーバー・EDA', price: 6, max: 3, text: '設計ツールと計算機。開発が速くなる' },
    lounge: { name: '休憩室・社員食堂', price: 3, max: 2, text: '交替勤務の疲れをいやす。体力の回復が速くなる' },
    water: { name: '超純水リサイクル', price: 12, max: 1, text: '水を再利用する。渇水のときも止まりにくい' },
    campus: { name: '大学・高専との連携講座', price: 2, max: 1, text: '応募してくれる人が増え、能力も少し高くなる' },
  };

  const RANKS = [
    { rep: 0, name: '地方の町工場' },
    { rep: 40, name: '地元で評判' },
    { rep: 120, name: '業界で話題' },
    { rep: 300, name: '国内有数' },
    { rep: 700, name: '世界が注目' },
    { rep: 1500, name: '伝説のファブ' },
  ];

  const GOALS = [
    { id: 'dev', text: '自社チップを開発する', hint: '「開発」で種類と用途を選ぼう', test: (s) => s.chips.some((c) => c.state === 'ready') },
    { id: 'contract', text: '契約を結ぶ', hint: '「受注」で量産の契約を選ぼう', test: (s) => s.stats.contracts > 0 },
    { id: 'deliver', text: '初めて出荷する', hint: '製造期間（前工程＋後工程）が終わると月末に出荷', test: (s) => s.stats.shipped > 0 },
    { id: 'black', text: '月の営業利益を黒字にする', hint: '工場を空けないことが大事（稼働率）', test: (s) => s.history.some((h) => h.op > 0) },
    { id: 'team', text: '社員を6人にする', hint: '「社員」から採用しよう', test: (s) => s.staff.length >= 6 },
    { id: 'n130', text: '130nm を立ち上げる', hint: '「投資」で新しい世代へ', test: (s) => s.unlocked.includes(1) },
    { id: 'car', text: '車載認定（AEC-Q100）を取る', hint: '品質の人がいると早い', test: (s) => s.chips.some((c) => c.car) },
    { id: 'b300', text: '300mm 新棟を建てる', hint: '大きなウェーハで、一度にたくさん', test: (s) => s.buildings.includes('b300') },
    { id: 'n28', text: '28nm を立ち上げる', hint: '液浸露光の世代', test: (s) => s.unlocked.includes(3) },
    { id: 'n16', text: 'FinFET（16nm）を立ち上げる', hint: 'トランジスタが立体に', test: (s) => s.unlocked.includes(4) },
    { id: 'euv', text: 'EUV で 7nm を立ち上げる', hint: '先端棟と EUV 露光装置が必要', test: (s) => s.unlocked.includes(5) },
    { id: 'n3', text: '3nm を立ち上げる', hint: '世界の最先端へ', test: (s) => s.unlocked.includes(6) },
  ];

  const SURNAMES = ['青木', '石田', '上野', '江口', '大森', '川村', '木下', '久保', '小島', '坂本', '杉山', '高野', '千葉', '土屋', '中西', '野口', '浜田', '平井', '福田', '本田', '松尾', '宮本', '森川', '山内', '吉岡', '若林', '有馬', '今井', '岡部', '菊池'];
  const GIVEN = ['ハル', 'ミナ', 'ソウタ', 'ユイ', 'ケン', 'リコ', 'タクミ', 'アオイ', 'レン', 'ナナ', 'ジュン', 'サキ', 'ユウ', 'モモ', 'カイ', 'ノア', 'イツキ', 'ヒナ', 'ゴロウ', 'チヨ', 'マコト', 'スズ'];

  // ---- random numbers (seeded and saved, so a loaded game continues the same way) ----
  function rand(s) {
    let t = (s.seed = (s.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const between = (s, lo, hi) => lo + rand(s) * (hi - lo);
  const int = (s, lo, hi) => Math.floor(between(s, lo, hi + 1));
  const pick = (s, list) => list[Math.floor(rand(s) * list.length)];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
  const ok = (extra) => Object.assign({ ok: true, events: [] }, extra);
  const fail = (message) => ({ ok: false, message, events: [] });

  // ---- ledger ----
  const LEDGER = ['sales', 'material', 'pack', 'depr', 'opex', 'payroll', 'rnd', 'training', 'hire', 'penalty', 'interest', 'other', 'subsidy'];
  const blank = () => Object.fromEntries(LEDGER.map((k) => [k, 0]));
  function book(s, key, amount) {
    s.ledger[key] += amount;
  }
  function pay(s, key, amount) {
    s.cash -= amount;
    book(s, key, amount);
  }

  // Capital spending leaves cash at once and reaches profit and loss as depreciation:
  // equipment over 60 months, buildings over 180 (straight line, no residual value).
  function invest(s, name, amount, months) {
    s.cash -= amount;
    s.cashflow.invest += amount;
    if (amount > 0) s.assets.push({ name, cost: amount, months, left: months });
  }

  // ---- people ----
  function makePerson(s, role, tier = 0) {
    const campus = s.facilities.campus || 0;
    const base = int(s, 8, 18) + campus * 4 + tier * int(s, 10, 20);
    const lv = 1 + tier * int(s, 2, 4);
    const taken = new Set(s.staff.concat(s.candidates || []).map((p) => p.name));
    let name;
    for (let i = 0; i < 30; i++) {
      name = `${pick(s, SURNAMES)} ${pick(s, GIVEN)}`;
      if (!taken.has(name)) break;
    }
    const salary = ROLES[role].pay * (1 + 0.12 * (lv - 1));
    return {
      id: s.nextId++, name, role, lv, exp: 0, skill: base, stamina: 100, salary,
      certs: [], away: 0, course: null, years: tier ? int(s, 3, 9) : 0, joined: s.day,
      look: { hair: int(s, 0, 5), skin: int(s, 0, 2), shirt: ROLE_KEYS.indexOf(role) },
    };
  }

  // A small pool: the industry is short of engineers (JEITA: 43,000 needed over 10 years at 9 firms).
  function refreshCandidates(s) {
    s.candidates = [];
    const n = 2 + (s.facilities.campus ? 1 : 0) + (rankOf(s.rep).tier >= 3 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const tier = rand(s) < 0.25 + 0.05 * rankOf(s.rep).tier ? 1 : 0;
      s.candidates.push(makePerson(s, pick(s, ROLE_KEYS), tier));
    }
  }
  const hireFee = (p) => p.salary * 12 * 0.3;
  const deskCap = (s) => 4 + 3 * s.buildings.length;
  const working = (s, role) => s.staff.filter((p) => p.role === role && !p.away);
  const certBonus = (p) => (p.certs.length ? CERTS.find((c) => c.id === p.certs[p.certs.length - 1]).bonus : 0);
  const power = (p) => (p.away ? 0 : (p.stamina < TIRED ? 0.5 : 1) * p.skill * (1 + certBonus(p)));
  const rolePower = (s, role) => sum(s.staff.filter((p) => p.role === role), power);

  function addExp(s, p, n, ev) {
    p.exp += n;
    const need = 20 + p.lv * 10;
    if (p.exp < need) return;
    p.exp -= need;
    p.lv++;
    const gain = int(s, 2, 4);
    p.skill += gain;
    p.salary *= 1.04;
    ev.push({ type: 'levelUp', staff: p, gain });
  }

  // ---- factory ----
  const linesAt = (s, node) => s.lines.filter((l) => l.node === node && l.ready <= s.day);
  const slotsOf = (s, b) => BUILDINGS[b].slots;
  const linesIn = (s, b) => s.lines.filter((l) => NODES[l.node].building === b).length;
  const hasNode = (s, node) => s.unlocked.includes(node);

  // Share of time the line can run: planned maintenance and breakdowns take the rest.
  function uptime(s) {
    const need = Math.max(1, s.lines.length) * 25;
    const cover = Math.min(1.4, rolePower(s, 'equip') / need);
    return clamp(0.78 + 0.13 * cover, 0.7, 0.96) * (s.halt > 0 ? 0.5 : 1);
  }
  const capacity = (s, node) => linesAt(s, node).length * 1000;
  const dailyCap = (s, node) => (capacity(s, node) / MONTH) * uptime(s) * (s.waterCut > 0 ? 0.85 : 1);
  // What the lines can really start in a month (maintenance and breakdowns taken out), and what is promised.
  const effCap = (s, node) => capacity(s, node) * uptime(s);
  const committed = (s, node) => sum(s.contracts.filter((c) => c.node === node), (c) => wafersPerMonth(s, c));

  function dayPerLayer(s) {
    const need = Math.max(1, s.lines.length) * 25;
    const cover = Math.min(1.4, rolePower(s, 'equip') / need);
    return clamp(1.35 - 0.12 * (s.facilities.amhs || 0) - 0.1 * cover, 0.8, 1.5);
  }
  // Near-full lines queue up: the busier the fab, the longer each lot waits in front of tools.
  function cycleDays(s, node) {
    const util = s.lastUtil[node] || 0;
    const queue = util > 0.9 ? 1 + (util - 0.9) * 2 : 1;
    return Math.ceil(NODES[node].masks * dayPerLayer(s) * queue);
  }
  const BACKEND_DAYS = 21;

  // Gross dies per wafer, the usual estimate: wafer area / die area minus the partial dies at the edge.
  function diesPerWafer(waferMm, areaMm2) {
    const r = waferMm / 2;
    return Math.max(0, Math.floor((Math.PI * r * r) / areaMm2 - (Math.PI * waferMm) / Math.sqrt(2 * areaMm2)));
  }
  const d0Of = (s, node) => s.d0[node] ?? NODES[node].d0[0];
  // Poisson yield model: Y = exp(-A × D0) with A in cm².
  const yieldOf = (s, node, areaMm2) => Math.exp(-(areaMm2 / 100) * d0Of(s, node));

  function chipArea(type, node) {
    const t = TYPES[type];
    if (!t.shrink) return t.area;
    const first = t.nodes[0];
    const scale = NODES[first].perf / NODES[node].perf;
    return Math.max(t.area * 0.25, Math.round(t.area * Math.pow(scale, 0.75)));
  }

  // ---- reputation ----
  function rankOf(rep) {
    let tier = 0;
    for (let i = 0; i < RANKS.length; i++) if (rep >= RANKS[i].rep) tier = i;
    return { tier, name: RANKS[tier].name, next: RANKS[tier + 1] || null };
  }

  // ---- market ----
  // A shared cycle (boom, normal, adjustment) and one demand index per market.
  const PHASES = {
    boom: { name: '好況（品薄）', demand: 1.25, price: 1.12, cut: 0 },
    normal: { name: '平常', demand: 1, price: 1, cut: 0 },
    slump: { name: '在庫調整', demand: 0.7, price: 0.9, cut: 0.25 },
  };

  function marketMonth(s, ev) {
    const m = s.market;
    m.left--;
    if (m.left <= 0) {
      const order = { normal: rand(s) < 0.55 ? 'boom' : 'slump', boom: 'slump', slump: 'normal' };
      if (s.day < MONTH * 10 && order[m.phase] === 'slump') m.phase = 'normal';
      else m.phase = order[m.phase];
      m.left = m.phase === 'normal' ? int(s, 8, 16) : int(s, 6, 12);
      ev.push({ type: 'phase', phase: m.phase });
      if (m.phase === 'slump') {
        for (const c of s.contracts) {
          if (rand(s) < 0.6) {
            const cut = Math.round(c.qty * PHASES.slump.cut * 100) / 100;
            c.qty = Math.max(c.qty - cut, c.qty * 0.5);
            ev.push({ type: 'cut', contract: c });
          }
        }
      }
    }
    for (const k of MARKET_KEYS) {
      const drift = k === 'dc' ? 0.012 : k === 'home' ? -0.004 : 0;
      m.trend[k] = clamp(m.trend[k] + drift + between(s, -0.03, 0.03), 0.7, 1.8);
    }
    if (m.war > 0) m.war--;
  }
  const demandOf = (s, market) => PHASES[s.market.phase].demand * s.market.trend[market];

  // ---- chips and design ----
  function designPlan(s, type, node, market) {
    const t = TYPES[type];
    const n = NODES[node];
    const cost = Math.max(0.05, Math.round(n.design * t.share * 1000) / 1000);
    const work = t.work * (1 + 0.25 * t.nodes.indexOf(node));
    const rate = designRate(s);
    return {
      cost, mask: n.mask, work,
      days: rate > 0 ? Math.ceil(work / rate) : Infinity,
      ok: t.nodes.includes(node) && hasNode(s, node),
      fit: MARKETS[market].wants[type] || 0,
    };
  }
  const designRate = (s) => (rolePower(s, 'design') / 20) * (1 + 0.25 * (s.facilities.eda || 0));

  function startDesign(s, type, node, market) {
    if (s.over) return fail('この会社はもう動かせません');
    if (s.project) return fail('いまは別のチップを開発中です');
    if (!TYPES[type] || !MARKETS[market] || !NODES[node]) return fail('種類・世代・用途を選んでください');
    if (!TYPES[type].nodes.includes(node)) return fail(`${TYPES[type].name}は ${NODES[node].name} では作れません`);
    if (!hasNode(s, node)) return fail(`${NODES[node].name} はまだ立ち上げていません`);
    if (!working(s, 'design').length && !s.staff.some((p) => p.role === 'design')) return fail('設計エンジニアがいません。「社員」で採用しよう');
    const plan = designPlan(s, type, node, market);
    if (s.cash < plan.cost + plan.mask) return fail('資金が足りません（設計費＋マスク代）');
    pay(s, 'rnd', plan.cost);
    s.project = { type, node, market, work: 0, need: plan.work, quality: 0, phase: 'design', until: 0, spins: 0, start: s.day };
    return ok({ plan });
  }

  function projectDay(s, ev) {
    const pr = s.project;
    if (!pr) return;
    if (pr.phase === 'design') {
      const boost = 1 + 0.25 * (s.facilities.eda || 0);
      for (const p of s.staff.filter((x) => x.role === 'design')) {
        const w = (power(p) / 20) * boost;
        pr.work += w;
        pr.quality += w * p.skill;
      }
      if (pr.work >= pr.need) {
        // Tape-out: the finished layout goes to mask making; the first silicon takes one fab cycle.
        pay(s, 'rnd', NODES[pr.node].mask);
        pr.phase = 'fab';
        pr.until = s.day + cycleDays(s, pr.node);
        ev.push({ type: 'tapeout', project: pr });
      }
    } else if (pr.phase === 'fab' && s.day >= pr.until) {
      const avg = pr.quality / Math.max(1, pr.work);
      // Verification catches most bugs; a weak team more often needs a new mask set (re-spin).
      const risk = clamp(0.45 - avg / 140 - 0.03 * pr.spins, 0.05, 0.4);
      if (rand(s) < risk && pr.spins < 2) {
        pr.spins++;
        pay(s, 'rnd', NODES[pr.node].mask);
        pr.until = s.day + Math.ceil(cycleDays(s, pr.node) * 0.8);
        ev.push({ type: 'respin', project: pr });
      } else {
        finishChip(s, avg, ev);
      }
    }
  }

  function finishChip(s, avg, ev) {
    const pr = s.project;
    const t = TYPES[pr.type];
    const fit = MARKETS[pr.market].wants[pr.type] || 0;
    const perf = Math.max(1, Math.round(avg * NODES[pr.node].perf * (0.8 + 0.1 * fit) * between(s, 0.92, 1.08)));
    const same = s.chips.filter((c) => c.type === pr.type);
    const chip = {
      id: s.nextId++, model: `${t.short}-${NODES[pr.node].name.replace('nm', '')}-${same.length + 1}`,
      type: pr.type, node: pr.node, market: pr.market, perf, area: chipArea(pr.type, pr.node),
      state: 'ready', car: false, qual: 0, made: s.day, spins: pr.spins,
    };
    s.chips.push(chip);
    s.project = null;
    s.stats.chips++;
    ev.push({ type: 'chipDone', chip });
  }

  // AEC-Q100 style reliability qualification, needed for car contracts.
  const QUAL_WORK = 60;
  const qualCost = (c) => 0.3 + NODES[c.node].design * 0.01;
  function startQual(s, chipId) {
    const c = s.chips.find((x) => x.id === chipId);
    if (!c) return fail('チップを選んでください');
    if (c.car) return fail('もう認定済みです');
    if (c.qualifying) return fail('いま認定試験の最中です');
    const cost = qualCost(c);
    if (s.cash < cost) return fail('資金が足りません');
    pay(s, 'rnd', cost);
    c.qualifying = true;
    c.qual = 0;
    return ok({ cost });
  }
  function qualDay(s, ev) {
    for (const c of s.chips) {
      if (!c.qualifying) continue;
      c.qual += 0.5 + rolePower(s, 'quality') / 25;
      if (c.qual >= QUAL_WORK) {
        c.qualifying = false;
        c.car = true;
        ev.push({ type: 'qualDone', chip: c });
      }
    }
  }

  // ---- offers and contracts ----
  function chipsFor(s, offer) {
    return s.chips.filter((c) => c.state === 'ready' && c.type === offer.type && c.perf >= offer.minPerf && (!MARKETS[offer.market].qual || c.car));
  }
  const bestChip = (s, offer) => chipsFor(s, offer).sort((a, b) => (b.market === offer.market) - (a.market === offer.market) || b.perf - a.perf)[0] || null;

  // Typical performance customers ask for: what the newest generation the company runs can do.
  function perfBase(s, type) {
    const top = Math.max(...s.unlocked);
    const nodes = TYPES[type].nodes.filter((n) => n <= top);
    const node = nodes.length ? nodes[nodes.length - 1] : TYPES[type].nodes[0];
    return 18 * NODES[node].perf * (1 + 0.1 * rankOf(s.rep).tier);
  }
  // Generation the market expects a chip type to be made on, given what the company runs.
  function expectedNode(s, type, reach = Math.max(...s.unlocked)) {
    const nodes = TYPES[type].nodes.filter((n) => n <= reach);
    return nodes.length ? nodes[nodes.length - 1] : TYPES[type].nodes[0];
  }
  // Good dies per wafer once the process is mature.
  function goodDiesRef(type, node) {
    const a = chipArea(type, node);
    return diesPerWafer(NODES[node].wafer, a) * Math.exp(-(a / 100) * NODES[node].d0[1]);
  }
  // Market price of one chip in yen: wafer cost per good die at that generation × markup, plus assembly and test.
  function listPrice(type, node) {
    const t = TYPES[type];
    return (NODES[node].price * 1e4 * t.markup) / Math.max(1, goodDiesRef(type, node)) + t.pack * 1.25;
  }
  // Wafers a month the company can make for a chip type (lines being built count; at least one line's worth).
  function capFor(s, nodes) {
    return Math.max(1000, s.lines.filter((l) => nodes.includes(l.node)).length * 1000);
  }
  const sizeScale = (s) => (0.85 + 0.05 * rankOf(s.rep).tier) * (1 + rolePower(s, 'sales') / 250);

  function makeOwnOffer(s, market) {
    const m = MARKETS[market];
    const topNode = Math.max(...s.unlocked);
    // Mostly chips the company can make now; sometimes a request for a newer generation, as a hint.
    const reach = rand(s) < 0.15 ? topNode + 1 : topNode;
    const types = Object.keys(m.wants).filter((k) => TYPES[k].nodes.some((n) => n <= reach));
    if (!types.length) return null;
    const mine = types.filter((k) => s.chips.some((c) => c.type === k));
    const type = mine.length && rand(s) < 0.7 ? pick(s, mine) : pick(s, types);
    const t = TYPES[type];
    const node = expectedNode(s, type, reach);
    const base = perfBase(s, type);
    const top = s.chips.filter((c) => c.type === type).reduce((a, c) => Math.max(a, c.perf), 0);
    const want = top && rand(s) < 0.6 ? top * between(s, 0.7, 1.05) : base * between(s, 0.7, 1.15);
    const minPerf = Math.max(5, Math.round(want));
    const dem = demandOf(s, market);
    // Monthly quantity in 万個 (10,000 chips), sized to the company's lines for this kind of chip.
    const wafers = capFor(s, [node]) * between(s, 0.12, 0.4) * sizeScale(s) * dem;
    const qty = Math.max(0.1, Math.round((wafers * goodDiesRef(type, node)) / 10000 * 10) / 10);
    const perfFactor = clamp(Math.sqrt(minPerf / base), 0.85, 1.3);
    const unit = listPrice(type, node) * perfFactor * PHASES[s.market.phase].price * between(s, 0.92, 1.08) * (1 + rolePower(s, 'sales') / 800);
    const price = unit >= 100 ? Math.round(unit) : Math.round(unit * 10) / 10;
    const months = int(s, m.months[0], m.months[1]);
    return {
      id: s.nextId++, kind: 'own', market, customer: pick(s, m.customer), type, minPerf, qty, price, months, node,
      posted: s.day, prepay: m.qual && rand(s) < 0.3 ? 0.1 : 0,
    };
  }

  function makeFoundryOffer(s) {
    const nodes = s.unlocked.filter((n) => s.lines.some((l) => l.node === n));
    if (!nodes.length) return null;
    const node = rand(s) < 0.5 ? Math.max(...nodes) : pick(s, nodes);
    const dem = PHASES[s.market.phase].demand;
    const war = s.market.war > 0 && node <= 3 ? 0.7 : 1;
    const wafers = Math.max(LOT * 4, Math.round((capFor(s, [node]) * between(s, 0.12, 0.4) * sizeScale(s) * dem) / LOT) * LOT);
    const price = Math.round(NODES[node].price * PHASES[s.market.phase].price * war * between(s, 0.9, 1.08) * 10) / 10;
    return {
      id: s.nextId++, kind: 'foundry', customer: pick(s, FABLESS), node, qty: wafers, price,
      months: int(s, 3, 12), posted: s.day, prepay: s.market.phase === 'boom' && rand(s) < 0.4 ? 0.15 : 0,
    };
  }

  function refreshOffers(s, most = 20) {
    s.offers = s.offers.filter((o) => s.day - o.posted < 60);
    const target = 5 + Math.min(3, Math.floor(rolePower(s, 'sales') / 40));
    let guard = 0;
    let added = 0;
    while (s.offers.length < target && added < most && guard++ < 20) {
      const o = rand(s) < 0.35 ? makeFoundryOffer(s) : makeOwnOffer(s, pick(s, MARKET_KEYS.filter((k) => demandOf(s, k) > 0.5 || rand(s) < 0.3)));
      if (o) {
        s.offers.push(o);
        added++;
      }
    }
  }

  // Wafers a contract needs each month (own chips: chips / good dies per wafer).
  function wafersPerMonth(s, c) {
    if (c.kind === 'foundry') return c.qty;
    const chip = s.chips.find((x) => x.id === c.chip);
    if (!chip) return 0;
    const good = diesPerWafer(NODES[chip.node].wafer, chip.area) * yieldOf(s, chip.node, chip.area);
    return (c.qty * 10000) / Math.max(1, good);
  }
  const contractNode = (s, c) => (c.kind === 'foundry' ? c.node : (s.chips.find((x) => x.id === c.chip) || {}).node);
  const leadDays = (s, node, kind) => cycleDays(s, node) + (kind === 'own' ? BACKEND_DAYS : 0);
  // Day of the first month end with a full month of output behind it.
  const firstDueOf = (s, node, kind) => Math.ceil((s.day + leadDays(s, node, kind) + MONTH - 3) / MONTH) * MONTH;
  const monthlyValue = (c) => (c.kind === 'own' ? (c.qty * 10000 * c.price) / 1e8 : (c.qty * c.price) / 1e4);

  // half: take half the volume (customers often split orders between two suppliers).
  function accept(s, offerId, chipId, half) {
    if (s.over) return fail('この会社はもう動かせません');
    const i = s.offers.findIndex((o) => o.id === offerId);
    if (i < 0) return fail('この商談はもう締め切られました');
    const o = s.offers[i];
    let node;
    let chip = null;
    if (o.kind === 'own') {
      chip = chipId ? s.chips.find((c) => c.id === chipId) : bestChip(s, o);
      if (!chip || !chipsFor(s, o).includes(chip)) {
        return fail(MARKETS[o.market].qual && !s.chips.some((c) => c.type === o.type && c.car) ? '車載には AEC-Q100 認定済みのチップが必要です' : `条件を満たす${TYPES[o.type].name}がありません`);
      }
      node = chip.node;
    } else {
      node = o.node;
      if (!s.lines.some((l) => l.node === node)) return fail(`${NODES[node].name} のラインがありません`);
    }
    s.offers.splice(i, 1);
    const qty = !half ? o.qty : o.kind === 'own' ? Math.max(0.1, Math.round(o.qty * 5) / 10) : Math.max(LOT, Math.round(o.qty / 2 / LOT) * LOT);
    // The first shipment waits for one cycle plus a month of output, so it can be complete.
    const c = Object.assign({}, o, {
      qty, half: !!half, chip: chip ? chip.id : null, node, start: s.day, firstDue: firstDueOf(s, node, o.kind),
      inv: 0, shipped: 0, monthsLeft: o.months, short: 0, late: 0,
    });
    s.contracts.push(c);
    s.stats.contracts++;
    if (o.prepay) {
      const amount = monthlyValue(c) * o.months * o.prepay;
      s.cash += amount;
      s.cashflow.prepay += amount;
      c.prepaid = amount;
    }
    return ok({ contract: c });
  }

  function cancel(s, contractId) {
    const i = s.contracts.findIndex((c) => c.id === contractId);
    if (i < 0) return fail('契約が見つかりません');
    const c = s.contracts[i];
    const penalty = monthlyValue(c) * 0.5 + (c.prepaid || 0);
    pay(s, 'penalty', penalty);
    s.rep = Math.max(0, s.rep - 10);
    s.contracts.splice(i, 1);
    return ok({ penalty });
  }

  // ---- daily production ----
  function produce(s, ev) {
    const started = {};
    for (const node of s.unlocked) {
      let cap = dailyCap(s, node);
      const total = cap;
      const list = s.contracts.filter((c) => c.node === node);
      // Contracts with the least stock relative to their need go first.
      const needs = list.map((c) => {
        const perMonth = wafersPerMonth(s, c);
        const inPipe = sum(s.wip.filter((w) => w.contract === c.id), (w) => w.wafers);
        const stock = c.kind === 'own' ? c.inv / Math.max(1e-9, (c.qty || 1)) * perMonth : c.inv;
        const target = Math.min(perMonth * (1 + (leadDays(s, node, c.kind) + 5) / MONTH), perMonth * c.monthsLeft);
        return { c, want: Math.max(0, target - inPipe - stock), daily: perMonth / MONTH };
      }).sort((a, b) => b.want / Math.max(1, b.daily) - a.want / Math.max(1, a.daily));
      for (const n of needs) {
        if (cap <= 1e-6) break;
        const run = Math.min(cap, n.want, n.daily * 1.6);
        if (run <= 0) continue;
        cap -= run;
        s.wip.push({ contract: n.c.id, node, wafers: run, done: s.day + cycleDays(s, node), stage: 'front' });
        pay(s, 'material', (run * NODES[node].material) / 1e4);
      }
      started[node] = total - cap;
      s.monthStarts[node] = (s.monthStarts[node] || 0) + (total - cap);
      s.monthCap[node] = (s.monthCap[node] || 0) + capacity(s, node) / MONTH;
      s.waferCount[node] = (s.waferCount[node] || 0) + (total - cap);
    }
    // Lots that finish the front end: foundry wafers go to stock; own wafers go to assembly and test.
    const keep = [];
    for (const w of s.wip) {
      if (w.done > s.day) {
        keep.push(w);
        continue;
      }
      const c = s.contracts.find((x) => x.id === w.contract);
      if (!c) continue;
      if (w.stage === 'front' && c.kind === 'own') {
        const chip = s.chips.find((x) => x.id === c.chip);
        const good = w.wafers * diesPerWafer(NODES[chip.node].wafer, chip.area) * yieldOf(s, chip.node, chip.area);
        pay(s, 'pack', (good * TYPES[chip.type].pack) / 1e8);
        keep.push({ contract: c.id, node: w.node, wafers: w.wafers, chips: good / 10000, done: s.day + BACKEND_DAYS, stage: 'back' });
      } else if (c.kind === 'own') {
        c.inv += w.chips;
      } else {
        c.inv += w.wafers;
      }
    }
    s.wip = keep;
    if (sum(Object.values(started), (x) => x) > 0) ev.push({ type: 'lots' });
  }

  // ---- month end ----
  function deliverAll(s, ev) {
    for (const c of s.contracts.slice()) {
      if (s.day < c.firstDue) continue;
      const send = Math.min(c.inv, c.qty);
      c.inv -= send;
      const value = c.kind === 'own' ? (send * 10000 * c.price) / 1e8 : (send * c.price) / 1e4;
      const credited = c.prepaid ? value * (1 - c.prepay) : value;
      s.cash += credited;
      book(s, 'sales', value);
      if (c.prepaid) s.cashflow.prepay -= value * c.prepay;
      c.shipped += send;
      if (send > 0) s.stats.shipped++;
      const shortRate = c.qty > 0 ? 1 - send / c.qty : 0;
      c.monthsLeft--;
      if (shortRate > 0.05) {
        c.short++;
        const lost = Math.round(4 + 10 * shortRate);
        s.rep = Math.max(0, s.rep - lost);
        const fee = shortRate > 0.3 ? monthlyValue(c) * shortRate * 0.1 : 0;
        if (fee) pay(s, 'penalty', fee);
        ev.push({ type: 'short', contract: c, rate: shortRate, rep: lost, fee });
      } else {
        const gain = 1 + Math.round(monthlyValue(c) / 2) + (c.market === 'car' ? 1 : 0);
        const before = rankOf(s.rep).tier;
        s.rep += Math.min(12, gain);
        if (rankOf(s.rep).tier > before) ev.push({ type: 'rankUp', rank: rankOf(s.rep) });
      }
      ev.push({ type: 'ship', contract: c, value, amount: send });
      if (c.monthsLeft <= 0) {
        s.contracts.splice(s.contracts.indexOf(c), 1);
        s.wip = s.wip.filter((w) => w.contract !== c.id);
        ev.push({ type: 'contractDone', contract: c });
      }
    }
  }

  // Defect density falls as the fab learns: faster with more wafers, process and quality people, inspection tools.
  function learn(s) {
    for (const node of s.unlocked) {
      const lines = s.lines.filter((l) => l.node === node).length;
      if (!lines) continue;
      const [, floor] = NODES[node].d0;
      const team = (rolePower(s, 'process') * 0.6 + rolePower(s, 'quality')) / (lines * 30);
      const volume = Math.min(1, (s.monthStarts[node] || 0) / (lines * 600));
      const k = 0.02 + 0.06 * Math.min(1.5, team) * (0.4 + 0.6 * volume) + 0.02 * (s.facilities.inspect || 0);
      s.d0[node] = floor + (d0Of(s, node) - floor) * (1 - Math.min(0.25, k));
    }
  }

  function closeMonth(s, ev) {
    pay(s, 'payroll', sum(s.staff, (p) => p.salary));
    pay(s, 'opex', sum(s.lines.filter((l) => l.ready <= s.day), (l) => NODES[l.node].opex));
    let depr = 0;
    for (const a of s.assets) {
      if (a.left <= 0) continue;
      depr += a.cost / a.months;
      a.left--;
    }
    book(s, 'depr', depr);
    s.assets = s.assets.filter((a) => a.left > 0);
    if (s.debt > 0) pay(s, 'interest', s.debt * 0.015 / 12);
    deliverAll(s, ev);
    learn(s);
    const util = {};
    for (const node of s.unlocked) {
      if (s.monthCap[node]) util[node] = Math.min(1, (s.monthStarts[node] || 0) / s.monthCap[node]);
    }
    s.lastUtil = util;
    const L = s.ledger;
    const cogs = L.material + L.pack + L.depr + L.opex;
    const sga = L.payroll + L.rnd + L.training + L.hire;
    const r = {
      month: s.day / MONTH - 1, sales: L.sales, cogs, gross: L.sales - cogs, sga,
      op: L.sales - cogs - sga, nonop: L.penalty + L.interest + L.other - L.subsidy,
      cash: s.cash, invest: s.cashflow.invest, prepay: s.cashflow.prepay, util, lines: {},
    };
    for (const k of LEDGER) r[k] = L[k];
    r.net = r.op - r.nonop;
    r.cashIn = r.net + L.depr;
    for (const node of s.unlocked) r.lines[node] = s.lines.filter((l) => l.node === node).length;
    s.history.push(r);
    if (s.history.length > 36) s.history.shift();
    s.ledger = blank();
    s.cashflow = { invest: 0, prepay: 0 };
    s.monthStarts = {};
    s.monthCap = {};
    marketMonth(s, ev);
    refreshCandidates(s);
    refreshOffers(s);
    if (s.cash < 0) {
      s.red++;
      if (s.red >= 3) s.over = true;
    } else {
      s.red = 0;
    }
    ev.push({ type: 'month', report: r, red: s.red, over: s.over });
  }

  // ---- happenings ----
  function happen(s, ev) {
    if (s.halt > 0) s.halt--;
    if (s.waterCut > 0) s.waterCut--;
    if (s.pending) return;
    const r = rand(s);
    if (r > 1 / 55) return;
    const kinds = ['quake', 'drought', 'poach', 'subsidy', 'war', 'press', 'campus', 'fire'];
    const kind = pick(s, kinds);
    if (kind === 'fire' && s.day > 360 && s.lines.length >= 2) {
      // Renesas Naka, March 2021: a fire in the 300mm line; restart after about a month, full output after about three.
      const line = pick(s, s.lines.filter((l) => l.ready <= s.day));
      if (!line) return;
      line.ready = s.day + 35;
      pay(s, 'other', NODES[line.node].line * 0.03);
      ev.push({ type: 'news', kind, bad: true, text: `${NODES[line.node].name} のラインで装置火災。煤の掃除と装置の入れ替えで 35 日ほど止まります` });
    } else if (kind === 'quake' && s.day > 120) {
      s.halt = int(s, 6, 12);
      ev.push({ type: 'news', kind, bad: true, text: `地震で装置が自動停止。点検のため ${s.halt} 日ほど生産が半分に` });
    } else if (kind === 'drought' && s.day > 200) {
      if (s.facilities.water) {
        ev.push({ type: 'news', kind, text: '渇水のニュース。超純水リサイクルのおかげで生産は平常どおり' });
      } else {
        s.waterCut = 20;
        pay(s, 'other', 0.05 * s.lines.length);
        ev.push({ type: 'news', kind, bad: true, text: '渇水。給水車を手配しつつ、20日間は生産を少し落とします' });
      }
    } else if (kind === 'poach') {
      const target = s.staff.filter((p) => p.lv >= 4).sort((a, b) => b.skill - a.skill)[0];
      if (!target) return;
      s.pending = { kind: 'poach', staff: target.id, raise: target.salary * 0.25 };
      ev.push({ type: 'decision', pending: s.pending });
    } else if (kind === 'subsidy' && s.unlocked.length < NODES.length) {
      const next = Math.max(...s.unlocked) + 1;
      s.subsidy = { node: next, rate: 1 / 3, until: s.day + MONTH * 12 };
      ev.push({ type: 'news', kind, text: `国の補助金に採択！ 12か月以内に ${NODES[next].name} を立ち上げると、立ち上げ費の 1/3 が出ます` });
    } else if (kind === 'war' && s.unlocked.includes(1)) {
      s.market.war = 6;
      ev.push({ type: 'news', kind, bad: true, text: '海外の受託製造会社が成熟世代（28nm 以前）で大幅値下げ。6か月ほど受託単価が下がります' });
    } else if (kind === 'press') {
      s.rep += 5;
      ev.push({ type: 'news', kind, text: '地元の新聞が工場を取材。評判 +5' });
    } else if (kind === 'campus' && !s.facilities.campus) {
      ev.push({ type: 'news', kind, text: '近くの大学に半導体の新しい課程ができました。「投資」で連携講座を開くと応募が増えます' });
    }
  }

  function decide(s, yes) {
    const p = s.pending;
    if (!p) return fail('決めることはありません');
    s.pending = null;
    if (p.kind === 'poach') {
      const person = s.staff.find((x) => x.id === p.staff);
      if (!person) return ok();
      if (yes) {
        person.salary += p.raise;
        person.stamina = Math.min(100, person.stamina + 10);
        return ok({ kept: person });
      }
      s.staff.splice(s.staff.indexOf(person), 1);
      return ok({ left: person });
    }
    return ok();
  }

  // ---- daily tick ----
  function tick(s) {
    const ev = [];
    if (s.over) return ev;
    s.day++;
    const running = s.lines.some((l) => l.ready <= s.day) && s.contracts.length > 0;
    for (const p of s.staff) {
      if (p.away > 0) {
        p.away--;
        if (p.away === 0 && p.course) {
          const c = COURSES[p.course];
          const gain = c.gain[1] ? int(s, c.gain[0], c.gain[1]) : 0;
          p.skill += gain;
          if (p.course === 'rest') p.stamina = 100;
          if (p.course === 'abroad') s.transfer = (s.transfer || 0) + 1;
          ev.push({ type: 'back', staff: p, gain, course: p.course });
          addExp(s, p, gain, ev);
          p.course = null;
        }
        continue;
      }
      const busy = p.role === 'design' ? !!s.project && s.project.phase === 'design' : p.role === 'sales' ? true : running;
      const before = p.stamina;
      const shift = p.role === 'equip' || p.role === 'process' ? 1.15 : 1;
      p.stamina = clamp(p.stamina + (busy ? -0.75 * shift : 0.6) + 0.35 * (s.facilities.lounge || 0), 0, 100);
      if (before >= TIRED && p.stamina < TIRED) ev.push({ type: 'tired', staff: p });
      addExp(s, p, busy ? 1 : 0.3, ev);
    }
    for (const l of s.lines) if (l.ready === s.day) ev.push({ type: 'lineReady', line: l });
    bringUpDay(s, ev);
    projectDay(s, ev);
    qualDay(s, ev);
    produce(s, ev);
    happen(s, ev);
    // New inquiries trickle in between month ends.
    if (s.day % 10 === 5 && !s.over) {
      const before = s.offers.length;
      refreshOffers(s, 1);
      if (s.offers.length > before) ev.push({ type: 'offer', offer: s.offers[s.offers.length - 1] });
    }
    if (s.day % MONTH === 0) closeMonth(s, ev);
    return ev.concat(checkGoals(s));
  }

  function checkGoals(s) {
    const ev = [];
    for (const g of GOALS) {
      if (s.goals[g.id] || !g.test(s)) continue;
      s.goals[g.id] = s.day;
      s.rep += 5;
      ev.push({ type: 'goal', goal: g });
    }
    return ev;
  }
  const nextGoal = (s) => GOALS.find((g) => !s.goals[g.id]) || null;

  // ---- actions: people ----
  function hire(s, id) {
    if (s.over) return fail('この会社はもう動かせません');
    const i = s.candidates.findIndex((p) => p.id === id);
    if (i < 0) return fail('この人はもう別の会社に決まりました');
    if (s.staff.length >= deskCap(s)) return fail('席がいっぱいです。建屋を増やすと席も増えます');
    const p = s.candidates[i];
    const fee = hireFee(p);
    if (s.cash < fee) return fail('資金が足りません');
    pay(s, 'hire', fee);
    s.candidates.splice(i, 1);
    p.joined = s.day;
    s.staff.push(p);
    return ok({ staff: p, fee });
  }

  const SCOUT = 0.02;
  function scout(s) {
    if (s.cash < SCOUT) return fail('資金が足りません');
    pay(s, 'hire', SCOUT);
    refreshCandidates(s);
    return ok();
  }

  function train(s, id, course) {
    if (s.over) return fail('この会社はもう動かせません');
    const p = s.staff.find((x) => x.id === id);
    const c = COURSES[course];
    if (!p || !c) return fail('研修を選んでください');
    if (p.away) return fail(`${p.name}はいま不在です`);
    if (c.roles && !c.roles.includes(p.role)) return fail(`${ROLES[p.role].name}向けの研修ではありません`);
    if (course === 'rest' && p.stamina >= 95) return fail('体力はじゅうぶんです');
    if (s.cash < c.cost) return fail('資金が足りません');
    pay(s, 'training', c.cost);
    p.away = c.days;
    p.course = course;
    return ok({ staff: p });
  }

  function nextCert(p) {
    if (!CERT_ROLES.includes(p.role)) return null;
    return CERTS.find((c) => !p.certs.includes(c.id)) || null;
  }
  // The exam: pass chance grows with skill above the line.
  function exam(s, id) {
    const p = s.staff.find((x) => x.id === id);
    if (!p) return fail('社員を選んでください');
    const c = nextCert(p);
    if (!c) return fail('受けられる技能検定はありません');
    if (p.lv < c.lv) return fail(`${c.name}は Lv${c.lv} から受けられます（実際は実務経験の年数が条件）`);
    if (p.away) return fail(`${p.name}はいま不在です`);
    pay(s, 'training', c.fee);
    const chance = clamp(0.35 + (p.skill - c.skill) / 40, 0.1, 0.95);
    p.away = 2;
    p.course = null;
    if (rand(s) < chance) {
      p.certs.push(c.id);
      s.rep += 2;
      return ok({ pass: true, cert: c, chance });
    }
    return ok({ pass: false, cert: c, chance });
  }

  // ---- actions: investment ----
  function lineLead(node) {
    return node <= 1 ? MONTH * 2 : node <= 3 ? MONTH * 3 : MONTH * 4;
  }

  function buyLine(s, node) {
    if (s.over) return fail('この会社はもう動かせません');
    if (!hasNode(s, node)) return fail(`${NODES[node].name} はまだ立ち上げていません`);
    const b = NODES[node].building;
    if (!s.buildings.includes(b)) return fail(`${BUILDINGS[b].name}が必要です`);
    if (linesIn(s, b) >= slotsOf(s, b)) return fail(`${BUILDINGS[b].name}はいっぱいです`);
    const price = NODES[node].line;
    if (s.cash < price) return fail('資金が足りません');
    invest(s, `${NODES[node].name} ライン`, price, 60);
    const line = { id: s.nextId++, node, ready: s.day + lineLead(node), bought: s.day };
    s.lines.push(line);
    return ok({ line });
  }

  function sellLine(s, id) {
    const i = s.lines.findIndex((l) => l.id === id);
    if (i < 0) return fail('ラインが見つかりません');
    const l = s.lines[i];
    if (s.contracts.some((c) => c.node === l.node) && s.lines.filter((x) => x.node === l.node).length === 1) {
      return fail('この世代の契約が残っています');
    }
    const price = NODES[l.node].line * 0.15;
    s.cash += price;
    s.cashflow.invest -= price;
    s.lines.splice(i, 1);
    return ok({ price });
  }

  // Re-tooling an old line for a newer generation in the same building: the cleanroom, utilities and
  // some tools are reused, so it costs less than a new line, but the line stops while the work goes on.
  const CONVERT = 0.75;
  const convertCost = (node) => NODES[node].line * CONVERT;
  function convertLine(s, id, node) {
    if (s.over) return fail('この会社はもう動かせません');
    const l = s.lines.find((x) => x.id === id);
    if (!l) return fail('ラインが見つかりません');
    if (l.ready > s.day) return fail('このラインは工事中です');
    if (!hasNode(s, node)) return fail(`${NODES[node].name} はまだ立ち上げていません`);
    if (node <= l.node) return fail('新しい世代にしか切り替えられません');
    if (NODES[node].building !== NODES[l.node].building) return fail(`${NODES[node].name} は${BUILDINGS[NODES[node].building].name}でしか作れません`);
    if (s.contracts.some((c) => c.node === l.node) && s.lines.filter((x) => x.node === l.node).length === 1) {
      return fail(`${NODES[l.node].name} の契約が残っています`);
    }
    const cost = convertCost(node);
    if (s.cash < cost) return fail('資金が足りません');
    invest(s, `${NODES[l.node].name}→${NODES[node].name} 切り替え`, cost, 60);
    l.from = l.node;
    l.node = node;
    l.ready = s.day + lineLead(node);
    l.bought = s.day;
    return ok({ line: l, cost });
  }

  function buyBuilding(s, kind) {
    if (s.over) return fail('この会社はもう動かせません');
    const b = BUILDINGS[kind];
    if (!b || s.buildings.includes(kind)) return fail('もう建っています');
    const idx = BUILDING_ORDER.indexOf(kind);
    if (!s.buildings.includes(BUILDING_ORDER[idx - 1])) return fail('前の建屋が先です');
    if (s.cash < b.price) return fail('資金が足りません');
    invest(s, b.name, b.price, 180);
    s.buildings.push(kind);
    return ok({ building: b });
  }

  function bringUpCost(s, node) {
    const base = NODES[node].bringUp;
    return s.subsidy && s.subsidy.node === node && s.day <= s.subsidy.until ? base * (1 - s.subsidy.rate) : base;
  }

  // Starting a generation: buy its lithography tools and develop the process; it takes process engineers' time.
  function startBringUp(s, node) {
    if (s.over) return fail('この会社はもう動かせません');
    if (s.bringUp) return fail('いま別の世代を立ち上げ中です');
    if (hasNode(s, node)) return fail('もう立ち上げ済みです');
    if (!hasNode(s, node - 1)) return fail(`先に ${NODES[node - 1].name} を立ち上げよう`);
    const b = NODES[node].building;
    if (!s.buildings.includes(b)) return fail(`${BUILDINGS[b].name}が必要です`);
    if (!s.staff.some((p) => p.role === 'process')) return fail('プロセス技術者がいません');
    const cost = bringUpCost(s, node);
    if (s.cash < cost) return fail('資金が足りません');
    invest(s, `${NODES[node].name} 立ち上げ（${NODES[node].litho}）`, NODES[node].bringUp, 60);
    if (cost < NODES[node].bringUp) {
      const grant = NODES[node].bringUp - cost;
      s.cash += grant;
      book(s, 'subsidy', grant);
      s.subsidy = null;
    }
    const need = 40 + node * 25;
    s.bringUp = { node, work: 0, need, start: s.day };
    return ok({ cost });
  }

  function bringUpDay(s, ev) {
    const b = s.bringUp;
    if (!b) return;
    const boost = 1 + 0.3 * Math.min(2, s.transfer || 0);
    b.work += (0.3 + rolePower(s, 'process') / 40) * boost;
    if (b.work >= b.need) {
      s.unlocked.push(b.node);
      s.unlocked.sort((a, c) => a - c);
      s.d0[b.node] = NODES[b.node].d0[0];
      s.transfer = Math.max(0, (s.transfer || 0) - 1);
      s.bringUp = null;
      ev.push({ type: 'nodeUp', node: b.node });
    }
  }

  function buyFacility(s, kind) {
    if (s.over) return fail('この会社はもう動かせません');
    const f = FACILITIES[kind];
    if (!f) return fail('設備を選んでください');
    if ((s.facilities[kind] || 0) >= f.max) return fail('これ以上は置けません');
    const price = facilityPrice(s, kind);
    if (s.cash < price) return fail('資金が足りません');
    invest(s, f.name, price, kind === 'campus' ? 60 : 60);
    s.facilities[kind] = (s.facilities[kind] || 0) + 1;
    return ok({ kind });
  }
  const facilityPrice = (s, kind) => FACILITIES[kind].price * (1 + (s.facilities[kind] || 0));

  // ---- money ----
  const loanLimit = (s) => {
    const recent = s.history.slice(-12);
    const sales = recent.length ? sum(recent, (h) => h.sales) / recent.length * 12 : 5;
    return Math.max(10, Math.round(sales * 0.8 + sum(s.assets, (a) => (a.cost * a.left) / a.months) * 0.5));
  };
  function borrow(s, amount) {
    if (amount <= 0) return fail('金額を選んでください');
    if (s.debt + amount > loanLimit(s)) return fail(`借りられるのはあと ${Math.max(0, loanLimit(s) - s.debt).toFixed(1)} 億円までです`);
    s.debt += amount;
    s.cash += amount;
    return ok();
  }
  function repay(s, amount) {
    const a = Math.min(amount, s.debt);
    if (a <= 0) return fail('借入はありません');
    if (s.cash < a) return fail('資金が足りません');
    s.debt -= a;
    s.cash -= a;
    return ok();
  }

  // ---- new game, save, load ----
  function newGame(seed = Date.now()) {
    const s = {
      v: VERSION, seed: seed >>> 0, day: 0, cash: 12, debt: 0, rep: 0, nextId: 1,
      staff: [], candidates: [], chips: [], project: null, bringUp: null,
      offers: [], contracts: [], wip: [],
      unlocked: [0], d0: { 0: 0.12 }, lines: [], buildings: ['b200'], facilities: {},
      assets: [], ledger: blank(), cashflow: { invest: 0, prepay: 0 }, history: [],
      monthStarts: {}, monthCap: {}, lastUtil: {}, waferCount: {},
      market: { phase: 'normal', left: 14, trend: Object.fromEntries(MARKET_KEYS.map((k) => [k, k === 'dc' ? 0.8 : 1])), war: 0 },
      red: 0, over: false, halt: 0, waterCut: 0, pending: null, subsidy: null, transfer: 0,
      goals: {}, notes: {}, stats: { chips: 0, contracts: 0, shipped: 0 },
    };
    // The inherited fab: two 350nm lines on 200mm wafers, long since paid off.
    s.lines.push({ id: s.nextId++, node: 0, ready: 0, bought: -9999 }, { id: s.nextId++, node: 0, ready: 0, bought: -9999 });
    s.staff.push(makePerson(s, 'design', 0), makePerson(s, 'process', 0), makePerson(s, 'equip', 0));
    s.staff[0].skill += 6;
    refreshCandidates(s);
    refreshOffers(s);
    return s;
  }

  function load(text) {
    try {
      const s = JSON.parse(text);
      if (!s || s.v !== VERSION || !Array.isArray(s.staff) || !Array.isArray(s.lines) || typeof s.day !== 'number') return null;
      return s;
    } catch {
      return null;
    }
  }
  const save = (s) => JSON.stringify(s);

  function dateOf(day) {
    const m = Math.floor(day / MONTH);
    return { year: Math.floor((m + 3) / 12) + 1, month: ((3 + m) % 12) + 1, day: (day % MONTH) + 1, index: m };
  }

  return {
    VERSION, MONTH, TIRED, USD, LOT, BACKEND_DAYS, QUAL_WORK, SCOUT,
    NODES, BUILDINGS, BUILDING_ORDER, TYPES, TYPE_KEYS, MARKETS, MARKET_KEYS, ROLES, ROLE_KEYS, COURSES, CERTS,
    FACILITIES, RANKS, GOALS, PHASES, LEDGER,
    newGame, load, save, tick, nextGoal, dateOf, rankOf,
    hire, scout, train, exam, nextCert, startDesign, designPlan, startQual, accept, cancel, decide,
    buyLine, sellLine, convertLine, convertCost, buyBuilding, startBringUp, bringUpCost, buyFacility, facilityPrice, borrow, repay, loanLimit,
    capacity, dailyCap, uptime, cycleDays, dayPerLayer, diesPerWafer, yieldOf, d0Of, chipArea, wafersPerMonth,
    monthlyValue, leadDays, firstDueOf, effCap, committed, bestChip, chipsFor, contractNode, hireFee, deskCap, rolePower, designRate, linesIn, lineLead,
    demandOf, power, listPrice, goodDiesRef, expectedNode, CONVERT, qualCost,
  };
});
