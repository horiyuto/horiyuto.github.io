// Money is in 万円. Sourced figures are listed in facts.js; values marked "game" are simplifications.
export const HOURS = 730; // 8,760h ÷ 12
export const ENERGY_PRICE = (16.56 + 4.18) / 10000; // 東電EP 高圧 電力量料金(2025) + 再エネ賦課金(2026年度), 万円/kWh
export const BASIC_PRICE = 0.303; // 東電EP 高圧 基本料金 3,030円/kW・月 (2025)
export const USD_JPY = 157.89; // 日本銀行 2026年10月 月中平均
export const WHOLESALE_PRICE = 280 * USD_JPY / 10000; // CBRE 東京 250〜500kW 平均 $280/kW・月 (2026年1Q)
export const RETAIL = { base: 16.8, perKva: 2.4, setup: 15 }; // at+link 有明: 3kVA 24万円・4kVA 26.4万円, 初期15万円
export const CROSS_CONNECT = 0.5; // HOTnet ラック間結線 5,500円(税込)/月
export const LIFE = 15 * 12; // 建物附属の電気設備などの法定耐用年数15年
export const FIXED_LOSS = 0.15; // game: idle losses per kW of installed power
export const BASE_LOSS = 0.41; // game: full-load PUE 1.56 (Uptime 2024 survey average)
export const AIR_LIMIT = 20; // game: kW per rack that air cooling handles
export const GRID_LIMIT = 2000; // 高圧の契約電力は2,000kW未満
export const OUTAGE_HOURS = 4; // the 2018 Ishikari outage lasted about four and a half hours
export const TRAINING = 30; // game
export const TEST_COST = 50; // game
export const START_CASH = 80000; // game: equity and credit line
export const GOAL = { pue: 1.4, utilization: 0.78 };
export const calendar = turn => (turn + 2) % 12 + 1;
export const level = xp => 1 + Math.floor(Math.min(xp, 6) / 3);

// Prices split 約133万円/kW (NTT 京阪奈) by 電気54%・機械22%・建屋14% (Turner & Townsend), spreading その他10% pro rata.
export const facilities = {
  hall: { name: 'ラック区画', unit: '+10架', icon: 'server', price: 1290, lead: 1, add: { racks: 10 } },
  power: { name: '電源設備（UPS・発電機）', unit: '+100kW', icon: 'power', price: 7980, lead: 3, add: { power: 100 } },
  air: { name: '空調機（空冷）', unit: '+100kW', icon: 'cooling', price: 3250, lead: 2, add: { air: 100 } },
  liquid: { name: '液冷設備（直接液冷）', unit: '+100kW', icon: 'chip', price: 4380, lead: 3, add: { liquid: 100 } },
  grid: { name: '受電容量の増強', unit: '+500kW', icon: 'tower', price: 0, lead: 4, add: { grid: 500 } },
  spare: { name: '予備の電源・空調', unit: 'N+1', icon: 'shield', price: 11230, lead: 3, tier: 2 },
  paths: { name: '配電の2経路化', unit: '同時保守', icon: 'shield', price: 7980, lead: 3, tier: 3 },
  aisle: { name: 'コールドアイル封じ込め', unit: 'PUE改善', icon: 'cooling', price: 600, lead: 1, flag: 'aisle' },
  outside: { name: '外気冷房', unit: '秋冬のPUE改善', icon: 'leaf', price: 4000, lead: 3, flag: 'outside' },
};

export const roles = {
  chief: { title: '電気主任技術者', pay: 58.7, names: ['アオイ'], max: 1 },
  engineer: { title: '設備エンジニア', pay: 37.7, names: ['ミント', 'ソラ', 'コハク'], max: 3 },
  monitor: { title: '監視チーム（5人）', pay: 188.5, names: ['ほし組', 'つき組'], max: 2 },
  sales: { title: '営業', pay: 54.9, names: ['スミレ', 'リン'], max: 2 },
};

export const clients = {
  E1: { name: 'こねこ写真館', kind: '一般企業（写真データの保管）', icon: 'cat', racks: 4, kva: 3, term: 36, lead: 0, tier: 1, xc: 2 },
  E2: { name: 'あおぞらラジオ', kind: '放送局（配信サーバー）', icon: 'radio', racks: 3, kva: 4, term: 36, lead: 0, tier: 1, xc: 4 },
  R1: { name: 'ふわり製作所', kind: '一般企業の基幹システム', icon: 'leaf', racks: 4, kva: 3, term: 36, lead: 1, tier: 1, xc: 2 },
  R2: { name: 'ミルク通販', kind: 'ECサイト', icon: 'mail', racks: 6, kva: 4, term: 24, lead: 1, tier: 1, xc: 3 },
  R3: { name: 'わかば市役所', kind: '自治体（行政ネットワーク接続）', icon: 'book', racks: 5, kva: 3, term: 60, lead: 2, tier: 2, xc: 2 },
  R4: { name: 'ほしぞら大学', kind: '研究機関（学術ネットワーク接続）', icon: 'star', racks: 6, kva: 6, term: 36, lead: 1, tier: 1, xc: 2 },
  R5: { name: 'そよかぜ銀行', kind: '金融機関', icon: 'coin', racks: 8, kva: 4, term: 60, lead: 2, tier: 3, xc: 4 },
  R6: { name: 'おんぷ配信', kind: '動画配信・CDN', icon: 'radio', racks: 10, kva: 6, term: 36, lead: 1, tier: 2, xc: 12 },
  R7: { name: 'ぽかぽか回線', kind: '通信事業者（中継拠点）', icon: 'plane', racks: 3, kva: 4, term: 60, lead: 1, tier: 2, xc: 24 },
  W1: { name: 'くもくもクラウド', kind: 'クラウド事業者（大口）', icon: 'cloud', racks: 60, kw: 300, term: 120, lead: 8, tier: 3, xc: 8, wholesale: true },
  W2: { name: 'ピクセルAI', kind: '生成AIスタートアップ（GPU）', icon: 'chip', racks: 4, kw: 160, term: 36, lead: 4, tier: 2, xc: 4, wholesale: true, liquid: true },
  W3: { name: 'ソーダ計算所', kind: 'GPUクラウド（ネオクラウド）', icon: 'chip', racks: 8, kw: 320, term: 60, lead: 6, tier: 3, xc: 6, wholesale: true, liquid: true },
};
const pools = [['R1', 'R2', 'R3', 'R4'], ['R5', 'R6', 'R7'], ['W1', 'W2', 'W3']];

const sum = (list, f) => list.reduce((total, x) => total + f(x), 0);
export const kw = c => c.wholesale ? c.kw : c.racks * c.kva;
export const monthly = c => c.wholesale ? c.kw * WHOLESALE_PRICE : c.racks * (RETAIL.base + RETAIL.perKva * c.kva);
export const setupFee = c => c.wholesale ? 0 : c.racks * RETAIL.setup;
const contract = (id, signed, start) => ({ ...clients[id], id, signed, start, active: false, began: null });

export function newGame() {
  const state = {
    month: 1, cash: START_CASH, spent: 0, expense: 0, assets: 27620,
    racks: 40, power: 200, air: 200, liquid: 0, grid: 400, tier: 1,
    aisle: false, outside: false, tested: false,
    staff: ['chief', 'engineer', 'monitor', 'sales'].map(role => ({ role, xp: 0 })),
    queue: [], contracts: [contract('E1', 0, 1), contract('E2', 0, 1)], news: [], report: null,
  };
  for (const c of state.contracts) Object.assign(c, { active: true, began: 0 });
  return state;
}

export function staffName(state, index) {
  const { role } = state.staff[index];
  return roles[role].names[state.staff.slice(0, index).filter(s => s.role === role).length];
}

export function team(state) {
  const by = role => state.staff.filter(s => s.role === role);
  return {
    engineer: sum(by('engineer'), s => 200 + 100 * level(s.xp)),
    monitor: sum(by('monitor'), s => 150 + 50 * level(s.xp)),
    slots: Math.min(3, 1 + sum(by('sales'), s => level(s.xp))),
    tuning: Math.min(0.04, sum(by('engineer'), s => 0.01 * (level(s.xp) - 1))),
    payroll: sum(state.staff, s => roles[s.role].pay),
  };
}

function season(turn) {
  const m = calendar(turn);
  return [7, 8, 9].includes(m) ? 0.05 : [12, 1, 2].includes(m) ? -0.03 : 0;
}

function outside(state, turn) {
  if (!state.outside) return 0;
  const m = calendar(turn);
  return [11, 12, 1, 2, 3].includes(m) ? 0.12 : [4, 5, 10].includes(m) ? 0.06 : 0;
}

// Variable overhead per kW of IT load: cooling and power-chain losses.
export function loss(state, turn = state.month) {
  return BASE_LOSS - (state.aisle ? 0.08 : 0) - team(state).tuning + season(turn) - outside(state, turn);
}

export function demand(list) {
  return {
    racks: sum(list, c => c.racks),
    power: sum(list, kw),
    air: sum(list, c => c.liquid ? 0 : kw(c)),
    liquid: sum(list, c => c.liquid ? kw(c) : 0),
  };
}

// Contracted power must cover the summer peak.
export function peak(state, load, power = state.power) {
  const summer = BASE_LOSS - (state.aisle ? 0.08 : 0) - team(state).tuning + 0.05;
  return Math.ceil(load * (1 + summer) + FIXED_LOSS * power);
}

export function planned(state) {
  const cap = { racks: state.racks, power: state.power, air: state.air, liquid: state.liquid, grid: state.grid, tier: state.tier };
  for (const { key } of state.queue) {
    const f = facilities[key];
    for (const [name, n] of Object.entries(f.add ?? {})) cap[name] += n;
    if (f.tier) cap.tier = Math.max(cap.tier, f.tier);
  }
  return cap;
}

export function shortfall(state, list, cap = state) {
  const d = demand(list);
  const t = team(state);
  return {
    racks: Math.max(0, d.racks - cap.racks),
    power: Math.max(0, d.power - cap.power),
    air: Math.max(0, d.air - cap.air),
    liquid: Math.max(0, d.liquid - cap.liquid),
    grid: Math.max(0, peak(state, d.power, cap.power) - cap.grid),
    tier: Math.max(0, ...list.map(c => c.tier)) > cap.tier ? Math.max(...list.map(c => c.tier)) : 0,
    engineer: Math.max(0, cap.power - t.engineer),
    monitor: Math.max(0, cap.racks - t.monitor),
  };
}

function refresh(state) {
  const started = [];
  const waiting = state.contracts.filter(c => !c.active && c.start <= state.month).sort((a, b) => a.start - b.start);
  for (const c of waiting) {
    const short = shortfall(state, [...state.contracts.filter(x => x.active), c]);
    if (!Object.values(short).some(Boolean)) {
      Object.assign(c, { active: true, began: state.month });
      started.push(c.name);
    }
  }
  return started;
}

export function offers(state) {
  const taken = new Set(state.contracts.map(c => c.id));
  const list = [];
  for (const pool of pools.slice(0, team(state).slots)) {
    for (let i = 0; i < pool.length; i++) {
      const id = pool[(state.month - 1 + i) % pool.length];
      if (!taken.has(id) && state.month + clients[id].lead <= 12) {
        list.push({ ...clients[id], id });
        break;
      }
    }
  }
  return list;
}

export function accept(state, id) {
  if (state.report || state.contracts.some(c => c.signed === state.month)) return false;
  if (!offers(state).some(c => c.id === id)) return false;
  state.contracts.push(contract(id, state.month, state.month + clients[id].lead));
  return true;
}

export function cancel(state) {
  const last = state.contracts.at(-1);
  if (state.report || last?.signed !== state.month || last.active) return false;
  state.contracts.pop();
  return true;
}

export function blocker(state, key) {
  const f = facilities[key];
  const queued = state.queue.some(q => q.key === key);
  if (state.report) return '決算済み';
  if (f.flag && (state[f.flag] || queued)) return '導入済み';
  if (f.tier && planned(state).tier >= f.tier) return '導入済み';
  if (key === 'paths' && planned(state).tier < 2) return '先に予備機（N+1）が必要';
  if (key === 'grid' && planned(state).grid + 500 >= GRID_LIMIT) return '2,000kW以上は特別高圧（対象外）';
  if (f.price > state.cash) return '資金不足';
  return '';
}

export function invest(state, key) {
  if (blocker(state, key)) return false;
  const f = facilities[key];
  state.cash -= f.price;
  state.spent += f.price;
  state.queue.push({ key, ready: state.month + f.lead });
  return true;
}

export function hire(state, role) {
  if (state.report || !roles[role].max || state.staff.filter(s => s.role === role).length >= roles[role].max) return false;
  state.staff.push({ role, xp: 0 });
  refresh(state);
  return true;
}

export function train(state, index) {
  const s = state.staff[index];
  if (state.report || !s || s.role === 'chief' || s.xp >= 6 || state.cash < TRAINING) return false;
  state.cash -= TRAINING;
  state.expense += TRAINING;
  s.xp = Math.min(6, s.xp + 3);
  refresh(state);
  return true;
}

export function test(state) {
  if (state.report || state.tested || state.cash < TEST_COST) return false;
  state.cash -= TEST_COST;
  state.expense += TEST_COST;
  state.tested = true;
  return true;
}

export function ledger(state) {
  const live = state.contracts.filter(c => c.active);
  const d = demand(live);
  const v = loss(state);
  const average = d.power * (1 + v) + FIXED_LOSS * state.power;
  const retail = sum(live.filter(c => !c.wholesale), monthly);
  const wholesale = sum(live.filter(c => c.wholesale), monthly);
  const passThrough = sum(live.filter(c => c.wholesale), c => kw(c) * (1 + v) * HOURS * ENERGY_PRICE);
  const connect = sum(live, c => c.xc * CROSS_CONNECT);
  const setup = sum(live.filter(c => c.began === state.month), setupFee);
  const energy = average * HOURS * ENERGY_PRICE;
  const basic = state.grid * BASIC_PRICE;
  const { payroll } = team(state);
  const depreciation = state.assets / LIFE;
  const sales = retail + wholesale + passThrough + connect + setup;
  const ebitda = sales - energy - basic - payroll - state.expense;
  return {
    live, load: d, average, pue: d.power ? average / d.power : null,
    retail, wholesale, passThrough, connect, setup, sales, energy, basic, payroll, depreciation,
    expense: state.expense, ebitda, profit: ebitda - depreciation,
    utilization: d.racks / state.racks, mrr: retail + wholesale + connect,
  };
}

export function closeMonth(state) {
  if (state.report) return false;
  const book = ledger(state);
  const outage = calendar(state.month) === 8 && !state.tested;
  const credit = outage ? sum(book.live, monthly) * OUTAGE_HOURS / 30 : 0;
  const profit = book.profit - credit;
  const balance = state.cash + book.sales - book.energy - book.basic - book.payroll - credit;
  const promotions = [];
  state.staff.forEach((s, i) => {
    const next = Math.min(6, s.xp + 1);
    if (s.role !== 'chief' && level(next) > level(s.xp)) promotions.push(`${staffName(state, i)}が Lv.${level(next)} に！`);
    s.xp = next;
  });
  const final = balance < 0 || state.month === 12;
  const stars = [profit > 0, book.pue !== null && book.pue <= GOAL.pue, book.utilization >= GOAL.utilization];
  state.report = {
    ...book, live: undefined, credit, profit, balance, spent: state.spent, promotions, final,
    outage: calendar(state.month) === 8 ? (outage ? 'down' : 'safe') : null,
    won: final && balance >= 0 && profit > 0, stars,
  };
  return true;
}

export function nextMonth(state) {
  if (!state.report || state.report.final) return false;
  state.cash = state.report.balance;
  state.month++;
  state.spent = 0;
  state.expense = 0;
  const built = [];
  state.queue = state.queue.filter(q => {
    if (q.ready > state.month) return true;
    const f = facilities[q.key];
    for (const [name, n] of Object.entries(f.add ?? {})) state[name] += n;
    if (f.tier) state.tier = Math.max(state.tier, f.tier);
    if (f.flag) state[f.flag] = true;
    state.assets += f.price;
    built.push(f.name);
    return false;
  });
  const started = refresh(state);
  state.news = [...built.map(name => `${name}が完成`), ...started.map(name => `${name}の利用開始`)];
  state.report = null;
  return true;
}
