import { DurableObject } from "cloudflare:workers";
import { LOW, HIGH, QUOTES, Round, traders, playable, best } from "./pages/market.js";

const SEATS = 60, SIDE = 5;                       // most people in a room, fewest traders on a side
const LENGTHS = [60, 120, 180], TICK = 100;       // seconds in a round, ms between messages
const PER_SECOND = 5, BURST = 10;                 // what one phone may send
const KEEP = 6 * 3600e3;                          // an empty room is deleted after this long

// A round in which monkeys sit in some of the seats.
class Crowd extends Round {
  constructor(all, who, saved) { super(all); this.who = who; Object.assign(this, saved); this.count(); }
  count() { super.count(); if (this.who) this.able = this.able.filter((i) => !this.who[i]); }
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("?", "!"));
    this.room = ctx.storage.kv.get("room") ?? null;
    this.spent = new Map(); this.marks = []; this.fresh = [];
    if (this.room?.phase === "open") this.run();
  }

  create(code, key) {
    if (this.room) return false;
    this.room = { code, key, phase: "wait", seats: {}, buyers: [], number: 0, seconds: 120, ends: 0, who: [], live: null, log: [] };
    this.save(); this.ctx.storage.setAlarm(Date.now() + KEEP);
    return true;
  }

  save() { this.ctx.storage.kv.put("room", this.room); }

  async alarm() {
    if (this.room?.phase === "open") return this.close();
    if (this.ctx.getWebSockets().length) return this.ctx.storage.setAlarm(Date.now() + KEEP);
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  /* ---------- who is here ---------- */
  fetch() {
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours);
    ours.serializeAttachment({ id: crypto.randomUUID() });
    if (!this.room) { ours.send(JSON.stringify({ k: "none" })); ours.close(4004); }
    return new Response(null, { status: 101, webSocket: theirs });
  }

  sockets(want) { return this.ctx.getWebSockets().map((ws) => [ws, ws.deserializeAttachment() ?? {}]).filter(([ws, a]) => ws.readyState === 1 && want(a)); }
  here() { return [...new Set(this.sockets((a) => a.seat).map(([, a]) => a.seat))].sort((a, b) => a - b); }
  tell(want, message) { const words = JSON.stringify(message); for (const [ws] of this.sockets(want)) try { ws.send(words); } catch {} }

  webSocketMessage(ws, words) {
    const a = ws.deserializeAttachment() ?? {}, now = Date.now();
    const spent = this.spent.get(a.id) ?? { left: BURST, at: now, over: 0 };
    spent.left = Math.min(BURST, spent.left + (now - spent.at) / 1000 * PER_SECOND); spent.at = now; this.spent.set(a.id, spent);
    if (typeof words !== "string" || words.length > 200 || !this.room) return ws.close(1008);
    if (spent.left < 1) { if (++spent.over > 200) ws.close(1008); return; }
    spent.left--;
    let m; try { m = JSON.parse(words); } catch { return ws.close(1007); }
    if (m?.k === "sit") this.sit(ws, a, m.token);
    else if (m?.k === "board") { ws.serializeAttachment({ ...a, board: true, runs: m.key === this.room.key }); this.greet(ws); }
    else if (a.runs && m?.k === "open") this.open(Boolean(m.fresh), m.seconds);
    else if (a.runs && m?.k === "close" && this.round) this.close();
    else if (a.seat && (m?.k === "take" || m?.k === "name")) this.move(ws, a.seat, m);
  }

  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }
  left(ws) { const a = ws.deserializeAttachment(); this.spent.delete(a?.id); try { ws.close(1000); } catch {} if (a?.seat && this.room) this.tell(() => true, this.view()); }

  // A phone keeps its seat by a random word it made up itself. Nothing else about it is kept.
  sit(ws, a, token) {
    if (typeof token !== "string" || !/^[0-9a-f-]{20,40}$/.test(token)) return ws.close(1007);
    const { seats } = this.room;
    if (!seats[token]) {
      const taken = new Set(Object.values(seats));
      if (taken.size >= SEATS) {
        const here = new Set(this.here()), gone = Object.keys(seats).find((t) => !here.has(seats[t]) && !this.room.who.includes(seats[t]));
        if (!gone) { ws.send(JSON.stringify({ k: "full" })); return ws.close(4003); }
        taken.delete(seats[gone]); this.room.buyers = this.room.buyers.filter((s) => s !== seats[gone]); delete seats[gone];
      }
      let seat = 1; while (taken.has(seat)) seat++;
      seats[token] = seat; this.save();
    }
    ws.serializeAttachment({ ...a, seat: seats[token] });
    this.greet(ws);
    this.tell(() => true, this.view());
  }

  view() {
    const { code, phase, seconds, ends, who, log } = this.room, here = this.here();
    return { k: "room", code, phase, seconds, left: phase === "open" ? Math.max(0, ends - Date.now()) : 0, here, people: who.filter(Boolean).length, monkeys: who.filter((s) => !s).length, side: who.length / 2, rounds: log.length };
  }

  greet(ws) {
    const a = ws.deserializeAttachment(), send = (m) => ws.send(JSON.stringify(m));
    send(this.view());
    if (a.board) send({ k: "log", log: this.room.log, marks: this.round ? this.marks : [], runs: a.runs, ...this.book() });
    if (a.seat) { send({ k: "seat", seat: a.seat }); const i = this.room.who.indexOf(a.seat); if (i >= 0) send(this.round ? { ...this.yours(i), ...this.book() } : this.ended(i)); }
  }

  /* ---------- the market ---------- */
  open(fresh, seconds) {
    const room = this.room, here = this.here();
    if (room.phase === "open") return;
    let buyers = here.filter((s) => room.buyers.includes(s)), sellers = here.filter((s) => !buyers.includes(s));
    if (!room.number || fresh) {
      room.number = 1 + Math.floor(Math.random() * 9999);
      const next = [...sellers, ...buyers];                                    // whoever sold last time buys first
      buyers = next.slice(0, Math.ceil(next.length / 2)); sellers = next.slice(buyers.length);
      room.known = [];
    } else {
      // The same market again: everyone keeps their side, and newcomers go where there are fewer.
      const old = sellers.filter((s) => room.known.includes(s)); 
      for (const s of sellers.filter((s) => !old.includes(s))) (buyers.length <= old.length ? buyers : old).push(s);
      sellers = old;
    }
    const side = Math.max(SIDE, buyers.length, sellers.length), seat = (list, i) => list[i] ?? 0;
    room.buyers = buyers; room.known = here;
    room.who = [...Array.from({ length: side }, (_, i) => seat(buyers, i)), ...Array.from({ length: side }, (_, i) => seat(sellers, i))];
    room.seconds = LENGTHS.includes(seconds) ? seconds : 120;
    room.ends = Date.now() + room.seconds * 1000; room.phase = "open"; room.live = null;
    this.marks = []; this.save(); this.ctx.storage.setAlarm(room.ends);
    this.run();
    this.tell(() => true, this.view());
    for (const [ws, a] of this.sockets((a) => a.seat)) { const i = room.who.indexOf(a.seat); if (i >= 0) ws.send(JSON.stringify(this.yours(i))); }
  }

  run() {
    const { number, who, live, seconds } = this.room;
    this.round = new Crowd(traders(playable(number), who.length / 2), who, live ?? {});
    this.pace = who.filter((s) => !s).length * QUOTES / seconds; this.owed = 0; this.last = Date.now();
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), TICK);
  }

  tick() {
    const now = Date.now(), { round } = this;
    if (now >= this.room.ends || !round.open) return this.close();
    this.owed = Math.min(8, this.owed + (now - this.last) / 1000 * this.pace); this.last = now;
    while (this.owed >= 1 && round.open) { this.owed--; const made = round.step(); if (made) this.record(made.by, made.price, made.trade); }
    this.pass();
  }

  move(ws, seat, m) {
    const i = this.room.who.indexOf(seat), { round } = this;
    if (!round || i < 0 || round.limit(i) === undefined || Date.now() >= this.room.ends) return;
    const other = round.all[i].buys ? round.ask : round.bid;
    if (m.k === "take" && (!other || other.price !== m.price)) return ws.send(JSON.stringify({ k: "gone" }));
    if (!Number.isInteger(m.price) || m.price < LOW || m.price > HIGH) return;
    this.record(i, m.price, round.quote(i, m.price));
  }

  record(by, price, trade) {
    const { round, room } = this, at = Math.round((room.seconds * 1000 - (room.ends - Date.now())) / 100) / 10;
    const mark = [at, by, price, trade ? trade.price : 0, round.bid?.price ?? 0, round.ask?.price ?? 0];
    this.marks.push(mark); this.fresh.push(mark);
    if (!trade) return;
    trade.at = at;
    const { bid, ask, trades, quotes, done, profit } = round;
    room.live = { bid, ask, trades, quotes, done, profit }; this.save();
    for (const i of [trade.buyer, trade.seller]) if (room.who[i]) this.tell((a) => a.seat === room.who[i], { ...this.yours(i), price: trade.price, made: i === trade.buyer ? trade.value - trade.price : trade.price - trade.cost });
  }

  book() { const { round } = this; return { bid: round?.bid ? [round.bid.price, round.bid.by] : null, ask: round?.ask ? [round.ask.price, round.ask.by] : null, past: round ? round.trades.slice(-4).map((t) => t.price) : [] }; }
  pass() { if (this.fresh.length) { this.tell(() => true, { k: "tick", marks: this.fresh, left: Math.max(0, this.room.ends - Date.now()), ...this.book() }); this.fresh = []; } }
  yours(i) { const { round } = this, { buys, units } = round.all[i]; return { k: "you", i, buys, units, done: round.done[i], profit: round.profit[i] }; }

  close() {
    clearInterval(this.timer);
    const { room, round } = this;
    if (!round) return;
    this.pass();
    room.phase = "done"; room.live = null;
    room.log.push({ number: room.number, seconds: room.seconds, who: room.who, trades: round.trades.map((t) => [t.at, t.price, t.buyer, t.seller]), profit: round.profit, made: round.surplus, most: best(round.all).surplus });
    room.log = room.log.slice(-30);
    this.round = null; this.save(); this.ctx.storage.setAlarm(Date.now() + KEEP);
    this.tell(() => true, this.view());
    this.tell((a) => a.board, { k: "end", last: room.log.at(-1) });
    room.who.forEach((seat, i) => { if (seat) this.tell((a) => a.seat === seat, this.ended(i)); });
  }

  ended(i) { const last = this.room.log.at(-1); return { k: "over", i, number: last.number, side: last.who.length / 2, profit: last.profit[i], share: last.made / last.most }; }
}
