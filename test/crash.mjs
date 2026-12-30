// node test/crash.mjs BASE FILE: opens a round, writes FILE once six trades are in, and checks that the round finishes after the server has died and come back.
import assert from "node:assert/strict"; import { writeFileSync } from "node:fs";
const [base, flag] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { code, key } = await (await fetch(base + "/new", { method: "POST", headers: { Origin: base } })).json();
const state = { trades: 0, drops: 0 }; let board;
function line(hello, hear) { const open = () => { const s = new WebSocket(`${base.replace(/^http/, "ws")}/ws/${code}`, { headers: { Origin: base } }); s.onopen = () => s.send(JSON.stringify(hello)); s.onmessage = ({ data }) => hear(JSON.parse(data), s); let over = false; s.onerror = s.onclose = () => { if (over) return; over = true; state.drops++; setTimeout(open, 500); }; if (hello.k === "board") board = s; }; open(); }
let me = null, ended = null, view = null, seat = 0, before = null;
line({ k: "sit", token: crypto.randomUUID() }, (m) => { if (m.k === "seat") seat = m.seat; if (m.k === "you") me = m; if (m.k === "over") state.over = m; });
line({ k: "board", key }, (m) => { if (m.k === "room") view = m; if (m.k === "log" && m.log.length) ended = m.log.at(-1); if (m.k === "tick") state.trades += m.marks.filter((x) => x[3]).length; if (m.k === "end") ended = m.last; });
await wait(1500); board.send(JSON.stringify({ k: "open", fresh: true, seconds: 60 })); const began = Date.now();
while (state.trades < 6) await wait(100); before = { seat, trades: state.trades, at: (Date.now() - began) / 1000 }; console.log("trades before the crash:", before.trades, "at", before.at.toFixed(1), "s"); writeFileSync(flag, "now");
while (!ended) { await wait(200); assert.ok(Date.now() - began < 80000, "the round never came back"); } const took = (Date.now() - began) / 1000; await wait(800);
assert.equal(seat, before.seat); assert.ok(ended.trades.length >= before.trades); assert.ok(state.drops >= 2); assert.ok(state.over);
const after = ended.trades.filter(([at]) => at > before.at + 1).length; assert.ok(after > 0);
console.log(`ended at ${took.toFixed(1)} s with ${ended.trades.length} trades, ${after} of them after the crash; same seat ${seat}; ok`); process.exit(0);
