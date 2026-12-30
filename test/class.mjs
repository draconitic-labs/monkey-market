// node test/class.mjs [BASE] [STUDENTS] [SECONDS]: a class of bots plays three rounds and checks what they're told.
import assert from "node:assert/strict";
const [base = "http://localhost:8791", many = "28", length = "60"] = process.argv.slice(2), N = Number(many), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ws = base.replace(/^http/, "ws"), log = (...x) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...x), began = Date.now();
const answer = await fetch(base + "/new", { method: "POST", headers: { Origin: base } }); assert.equal(answer.status, 200);
const { code, key } = await answer.json(); log("room", code);
assert.equal((await fetch(base + "/new", { method: "POST", headers: { Origin: "https://elsewhere.example" } })).status, 403);
class Line {
  constructor(hello, code_ = code) { this.hello = hello; this.got = []; this.code = code_; this.lag = []; this.open(); }
  open() { this.s = new WebSocket(`${ws}/ws/${this.code}`, { headers: { Origin: base } }); this.ready = new Promise((r) => { this.s.onopen = () => { this.send(this.hello); r(); }; }); this.s.onmessage = ({ data }) => { if (data === "!") return; const m = JSON.parse(data); this.got.push(m); this[m.k] = m; if (m.marks && m.bid !== undefined) this.book = m; if (m.k === "you" && m.bid !== undefined) this.book = m; this.on?.(m); }; this.s.onclose = (e) => { this.closed = e.code; }; }
  send(m) { this.s.send(JSON.stringify(m)); }
  drop() { this.s.close(); }
}
const teacher = new Line({ k: "board", key }), watcher = new Line({ k: "board", key: "nope" }); await teacher.ready; await watcher.ready;
const pupils = Array.from({ length: N }, () => new Line({ k: "sit", token: crypto.randomUUID() })); await Promise.all(pupils.map((p) => p.ready)); await wait(1500);
assert.deepEqual(pupils.map((p) => p.seat.seat).sort((a, b) => a - b), Array.from({ length: N }, (_, i) => i + 1)); log("seats 1 to", N);
assert.equal(teacher.log.runs, true); assert.equal(watcher.log.runs, false);
watcher.send({ k: "open", fresh: true, seconds: 60 }); pupils[0].send({ k: "open", fresh: true, seconds: 60 }); await wait(500); assert.equal(teacher.room.phase, "wait"); log("only the teacher can open it");
const lost = new Line({ k: "sit", token: crypto.randomUUID() }, "ZZZZ"); await wait(800); assert.equal(lost.got[0].k, "none"); assert.equal(lost.closed, 4004);

let gone = 0;
function trade(p) { // takes any price that pays, otherwise names one a little better than the last
  const { you, book } = p; if (!you || you.done >= 4) return; const limit = you.units[you.done], offer = you.buys ? book?.ask : book?.bid, mine = you.buys ? book?.bid : book?.ask;
  const pays = offer && (you.buys ? limit - offer[0] : offer[0] - limit); if (pays > 0 && Math.random() < 0.6) return p.send({ k: "take", price: offer[0] });
  const start = you.buys ? limit - 45 : limit + 45, price = mine ? mine[0] + (you.buys ? 3 : -3) : start; if (you.buys ? price < limit : price > limit) p.send({ k: "name", price });
}
async function round(fresh, during) {
  for (const p of pupils) { p.you = null; p.over = null; p.book = null; p.on = (m) => { if (m.k === "gone") gone++; }; }
  teacher.end = null; teacher.send({ k: "open", fresh, seconds: Number(length) }); await wait(700); assert.equal(teacher.room.phase, "open");
  const start = Date.now(); let stopped = false; for (const p of pupils) (async () => { while (!stopped) { await wait(1200 + Math.random() * 3000); if (p.s.readyState === 1) trade(p); } })();
  await during?.(); while (!teacher.end) { await wait(200); assert.ok(Date.now() - start < Number(length) * 1000 + 6000, "round never ended"); } stopped = true; await wait(600);
  const { last } = teacher.end, buyers = last.who.length / 2, traded = last.trades.length;
  for (const p of pupils) if (p.over) { const i = last.who.indexOf(p.seat.seat); assert.equal(p.over.profit, last.profit[i]); assert.equal(p.you.profit, last.profit[i]); }
  assert.ok(last.trades.every(([, price, b, s]) => price >= 1 && b < buyers && s >= buyers)); assert.ok(last.made <= last.most);
  log(`round: ${last.who.filter(Boolean).length} people, ${last.who.filter((s) => !s).length} monkeys, ${traded} trades, ${(100 * last.made / last.most).toFixed(1)}% of the money, "too late" ${gone} times, ${((Date.now() - start) / 1000).toFixed(0)} s`);
  return last;
}
const first = await round(true, async () => {
  await wait(3000); const p = pupils[0], before = { seat: p.seat.seat }; p.drop(); await wait(1500); assert.ok(!teacher.room.here.includes(before.seat)); p.open(); await p.ready; await wait(700);
  assert.equal(p.seat.seat, before.seat); assert.ok(p.you, "still trading after coming back"); assert.ok(teacher.room.here.includes(before.seat)); log("a phone that dropped came back to the same seat");
  const late = new Line({ k: "sit", token: crypto.randomUUID() }); await wait(700); assert.equal(late.seat.seat, N + 1); assert.equal(late.you, undefined); pupils.push(late); log("a latecomer waits for the next round");
  const noisy = pupils[1]; for (let n = 0; n < 60; n++) noisy.send({ k: "name", price: "x" }); for (const bad of [{ k: "name", price: 0 }, { k: "name", price: 201 }, { k: "name", price: 50.5 }, { k: "take", price: 9999 }, { k: "close" }]) noisy.send(bad); await wait(400); assert.equal(teacher.room.phase, "open");
});
const second = await round(false); assert.equal(second.number, first.number);
const side = (r, s) => r.who.indexOf(s) < r.who.length / 2; for (const s of first.who.filter(Boolean)) assert.equal(side(first, s), side(second, s)); assert.ok(second.who.includes(N + 1)); log("same market, same sides, and the latecomer is in");
const third = await round(true, async () => { await wait(8000); teacher.send({ k: "close" }); }); assert.notEqual(third.number, first.number); let swapped = 0; for (const s of first.who.filter(Boolean)) if (side(first, s) !== side(third, s)) swapped++; log(`new market: ${swapped} of ${N} swapped sides, closed early`);
teacher.drop(); await wait(300); teacher.open(); await wait(900); assert.equal(teacher.log.log.length, 3); assert.equal(teacher.log.runs, true); log("the big screen reloaded and still has all three rounds");
console.log("ok"); process.exit(0);
