export const goal = 2000;
export const resources = ['サーバー', '電力', '冷却', '人員'];
export const team = ['アオイ', 'アカネ', 'ミント', 'スミレ'];
export const facilities = [
  { name: 'サーバーラック', size: 4, price: 60, upkeep: 5 },
  { name: '受電設備', size: 6, price: 40, upkeep: 3 },
  { name: '冷却ユニット', size: 4, price: 45, upkeep: 4 },
];
export const hiring = 55;
export const salary = 16;
export const tuition = 28;
export const level = xp => 1 + Math.floor(xp / 3);

const clients = [
  ['こねこ写真館', 'cat', 64, 3, [2, 3, 2, 1]],
  ['青空ラジオ', 'radio', 56, 2, [2, 2, 1, 2]],
  ['ふわり文庫', 'book', 52, 4, [3, 2, 1, 1]],
  ['ミルク郵便局', 'mail', 70, 3, [2, 3, 2, 2]],
  ['星見台カメラ', 'star', 62, 3, [3, 2, 2, 1]],
  ['わかば商店', 'leaf', 94, 4, [4, 5, 3, 2]],
  ['おんぷ配信局', 'radio', 106, 3, [3, 6, 4, 2]],
  ['ひつじ印刷', 'book', 112, 4, [5, 5, 3, 3]],
  ['にゃんこ日和', 'cat', 88, 4, [4, 4, 3, 2]],
  ['ソーダ航空', 'plane', 120, 3, [4, 6, 4, 3]],
  ['ドット遊園地', 'pad', 148, 5, [5, 8, 6, 4]],
  ['流星天文台', 'star', 174, 3, [8, 9, 7, 3]],
  ['空飛ぶポスト', 'mail', 158, 4, [6, 7, 5, 4]],
  ['グリーン電鉄', 'leaf', 164, 5, [7, 8, 6, 4]],
  ['ピクセル通信', 'pad', 182, 3, [6, 10, 8, 4]],
].map(([name, icon, fee, months, need]) => ({ name, icon, fee, months, need }));

export function newGame() {
  return { month: 1, cash: 300, spent: 0, units: [1, 1, 1], xp: [0], contracts: [], report: null };
}

export function offers(state) {
  return [0, 5, 10].map(start => {
    const client = clients[start + (state.month - 1) % 5];
    return { ...client, months: Math.min(client.months, 13 - state.month) };
  });
}

export function ledger(state, contracts = state.contracts) {
  const capacity = facilities.map((f, i) => f.size * state.units[i]);
  capacity.push(state.xp.reduce((sum, xp) => sum + 2 + level(xp), 0));
  const load = resources.map((_, i) => contracts.reduce((sum, c) => sum + c.need[i], 0));
  const short = load.map((demand, i) => Math.max(0, demand - capacity[i]));
  const sales = contracts.reduce((sum, c) => sum + c.fee, 0);
  const electricity = load[1] * 3;
  const payroll = salary * state.xp.length;
  const upkeep = facilities.reduce((sum, f, i) => sum + f.upkeep * state.units[i], 0);
  const profit = sales - electricity - payroll - upkeep;
  return { capacity, load, short, sales, electricity, payroll, upkeep, profit };
}

export function accept(state, index) {
  const client = offers(state)[index];
  if (!client || state.report || state.contracts.some(c => c.start === state.month)) return false;
  state.contracts.push({ ...client, start: state.month, remaining: client.months });
  return true;
}

export function cancel(state) {
  if (state.report || state.contracts.at(-1)?.start !== state.month) return false;
  state.contracts.pop();
  return true;
}

export function invest(state, type, index) {
  if (state.report) return false;
  let price;
  if (type === 'build' && facilities[index]) {
    price = facilities[index].price;
  } else if (type === 'hire' && state.xp.length < team.length) {
    price = hiring;
  } else if (type === 'train' && state.xp[index] < 6) {
    price = tuition;
  } else {
    return false;
  }
  if (price > state.cash) return false;
  state.cash -= price;
  state.spent += price;
  if (type === 'build') state.units[index]++;
  if (type === 'hire') state.xp.push(0);
  if (type === 'train') state.xp[index] = Math.min(6, state.xp[index] + 3);
  return true;
}

export function closeMonth(state) {
  const { short, sales, electricity, payroll, upkeep, profit } = ledger(state);
  if (state.report || short.some(Boolean)) return false;
  const promotions = [];
  if (sales) {
    state.xp = state.xp.map((xp, i) => {
      const next = Math.min(6, xp + 1);
      if (level(next) > level(xp)) promotions.push(`${team[i]}が Lv.${level(next)} に！`);
      return next;
    });
  }
  const expired = state.contracts.filter(c => c.remaining === 1).map(c => c.name);
  const balance = state.cash + profit;
  const final = balance < 0 || state.month === 12;
  state.report = { sales, electricity, payroll, upkeep, profit, balance, expired, promotions, final };
  return true;
}

export function nextMonth(state) {
  if (!state.report || state.report.final) return false;
  state.cash = state.report.balance;
  state.month++;
  state.spent = 0;
  state.contracts = state.contracts.filter(c => --c.remaining > 0);
  state.report = null;
  return true;
}
