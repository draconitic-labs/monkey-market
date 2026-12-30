// A continuous double auction with Gode and Sunder's 1993 rules: one unit per
// quote, a standing quote gives way only to a better one, a crossing quote
// trades at the standing price, and every trade clears the book.
export const LOW = 1, HIGH = 200;
export const QUOTES = 36;   // how many prices one monkey names in a round, however long the round is

export const MARKETS = [
  { values: [102, 97, 92, 87, 82, 77], costs: [34, 46, 58, 70, 82, 94] },
  { values: [117, 105, 93, 81, 69, 57], costs: [49, 54, 59, 64, 69, 74] },
  { values: [133, 95, 90], costs: [90, 95, 100] },
  { values: [180, 175, 170, 165, 160], costs: [90, 140, 170, 190, 199] },
];

export function traders({ values, costs }, each = 6) {
  return [
    ...Array.from({ length: each }, () => ({ buys: true, units: values })),
    ...Array.from({ length: each }, () => ({ buys: false, units: costs })),
  ];
}

// The most money the buyers and sellers could make between them, and the prices that allow it.
export function best(all) {
  const demand = all.filter((t) => t.buys).flatMap((t) => t.units).sort((a, b) => b - a);
  const supply = all.filter((t) => !t.buys).flatMap((t) => t.units).sort((a, b) => a - b);
  let surplus = 0, trades = 0;
  while (trades < Math.min(demand.length, supply.length) && demand[trades] > supply[trades]) surplus += demand[trades] - supply[trades++];
  const from = Math.max(supply[trades - 1] ?? LOW, demand[trades] ?? LOW);
  const to = Math.min(demand[trades - 1] ?? HIGH, supply[trades] ?? HIGH);
  return { surplus, trades, from, to, demand, supply };
}

export class Round {
  constructor(all, { careful = true, random = Math.random, seat = -1 } = {}) {
    Object.assign(this, { all, careful, random, seat, bid: null, ask: null, trades: [], quotes: 0 });
    this.done = all.map(() => 0);
    this.profit = all.map(() => 0);
    this.count();
  }

  // Who can still trade, leaving out the seat a person is sitting in.
  count() {
    this.able = this.all.map((_, i) => i).filter((i) => i !== this.seat && this.limit(i) !== undefined);
    const left = (buys) => this.all.some((t, i) => t.buys === buys && this.limit(i) !== undefined);
    this.open = left(true) && left(false);
  }

  limit(i) { return this.all[i].units[this.done[i]]; }

  // A quote from trader i. Returns the trade it makes, or null.
  quote(i, price) {
    if (this.limit(i) === undefined) return null;
    const { buys } = this.all[i];
    this.quotes++;
    const other = buys ? this.ask : this.bid;
    if (other && (buys ? price >= other.price : price <= other.price)) return this.trade(buys ? i : other.by, buys ? other.by : i, other.price, i);
    const mine = buys ? this.bid : this.ask;
    if (!mine || (buys ? price > mine.price : price < mine.price)) this[buys ? "bid" : "ask"] = { by: i, price };
    return null;
  }

  trade(buyer, seller, price, taker) {
    const value = this.limit(buyer), cost = this.limit(seller);
    this.profit[buyer] += value - price;
    this.profit[seller] += price - cost;
    this.done[buyer]++;
    this.done[seller]++;
    this.bid = this.ask = null;
    this.count();
    const trade = { buyer, seller, price, value, cost, taker };
    this.trades.push(trade);
    return trade;
  }

  get surplus() { return this.trades.reduce((sum, t) => sum + t.value - t.cost, 0); }

  // One randomly chosen monkey quotes a random price.
  step() {
    if (!this.able.length) return null;
    const i = this.able[Math.floor(this.random() * this.able.length)], limit = this.limit(i), { buys } = this.all[i];
    const low = this.careful && !buys ? limit : LOW, high = this.careful && buys ? limit : HIGH;
    const price = low + Math.floor(this.random() * (high - low + 1));
    return { by: i, price, trade: this.quote(i, price) };
  }
}

export function run(all, steps, options) {
  const round = new Round(all, options);
  for (let n = 0; n < steps && round.open; n++) round.step();
  return round;
}

// The market you play in: five buyers and five sellers with four units each.
// The number picks the price they'd settle at, somewhere from 70 to 130.
export function playable(number) {
  const price = 70 + Math.floor(seeded(number)() * 61);
  return { values: [price + 48, price + 30, price + 12, price - 8], costs: [price - 48, price - 28, price - 10, price + 10] };
}

// Small seeded generator, so a class can all run the same market.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
