import { HIGH, QUOTES, traders, playable, best, run } from "./market.js";
import { $, make, remember, connect } from "./line.js";
import qrcode from "./qrcode.js";

const code = location.pathname.slice(1, 5), main = document.querySelector("main"), key = remember(`key:${code}`) ?? "";
const css = getComputedStyle(document.documentElement), ink = (name) => css.getPropertyValue(name).trim();
const color = { bid: "#6cb2ee", ask: "#eba24e", trade: ink("--color-ink"), muted: ink("--color-muted"), rule: ink("--color-rule") };
let room = null, log = [], marks = [], book = {}, ends = 0, runs = false, shown = null, curves = false, play = null;

const send = connect(code, { k: "board", key }, hear, (gone) => { $("say").textContent = gone ? "Reconnecting" : ""; });

function hear(m) {
  if (m.k === "none") { main.dataset.phase = "none"; $("say").textContent = `There’s no room called ${code}.`; $("desk").hidden = true; return; }
  if (m.k === "room") {
    if (m.phase === "open" && room?.phase !== "open") { marks = []; book = {}; shown = null; play = null; curves = false; $("curves").setAttribute("aria-pressed", "false"); }
    room = m; ends = performance.now() + m.left; people();
  }
  if (m.k === "log") { log = m.log; marks = m.marks; book = m; runs = Boolean(m.runs); $("desk").hidden = !runs; if (room.phase !== "open" && log.length) finish(log.at(-1)); table(); }
  if (m.k === "tick") { marks.push(...m.marks); book = m; ends = performance.now() + m.left; }
  if (m.k === "end") { log.push(m.last); finish(m.last); table(); }
  paint();
}

/* ---------- the room ---------- */
const several = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function people() {
  main.dataset.phase = room.phase;
  const n = room.here.length, side = Math.max(5, Math.ceil(n / 2)), spare = side * 2 - n;
  $("here").textContent = n ? `${several(n, "person", "people")} here` : "Nobody is here yet";
  $("empty").textContent = spare ? `${several(spare, "seat is", "seats are")} empty. ${spare === 1 ? "A monkey sits" : "Monkeys sit"} there and ${spare === 1 ? "names" : "name"} prices at random, though never one that would lose money.` : "";
}
{
  const link = `${location.origin}/${code}`.toUpperCase(), qr = qrcode(0, "M");
  qr.addData(link, "Alphanumeric"); qr.make();
  const size = qr.getModuleCount(), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  let d = ""; for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  svg.setAttribute("viewBox", `-4 -4 ${size + 8} ${size + 8}`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `QR code for room ${code}`); path.setAttribute("d", d); svg.append(path); $("qr").append(svg);
  $("letters").textContent = code;
  $("join").replaceChildren("Scan the code, or go to ", make("b", { textContent: "draconitic.com/monkey-market" }), " and type ", make("b", { textContent: code }));
}

/* ---------- how it went ---------- */
const percent = (x) => `${Math.round(100 * x)}%`, letter = (number) => { const all = [...new Set(log.map((r) => r.number))]; return String.fromCharCode(65 + all.indexOf(number) % 26); };
const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b) / list.length) : 0);
function finish(last) {
  shown = last;
  const n = last.who.filter(Boolean).length, monkeys = last.who.length - n, prices = last.trades.map((t) => t[1]);
  $("verdict").textContent = last.alone ? `${last.who.length} monkeys and no people made ${percent(last.made / last.most)} of the money in this market.` : `${n ? (monkeys ? `You and ${several(monkeys, "monkey")}` : "Together you") : several(monkeys, "monkey")} made ${percent(last.made / last.most)} of the money in this market.`;
  $("average").textContent = prices.length ? `${several(prices.length, "trade")}, from ${Math.min(...prices)} to ${Math.max(...prices)}, at ${mean(prices)} on average.` : "Nobody traded.";
  const top = Math.max(...last.profit.filter((_, i) => last.who[i])), first = last.who.filter((s, i) => s && last.profit[i] === top).sort((a, b) => a - b);
  $("most").textContent = !last.alone && n > 1 && top > 0 ? `${first.length === 1 ? `Seat ${first[0]}` : `Seats ${new Intl.ListFormat("en-US").format(first.map(String))}`} made the most, ${top}.` : "";
  if (!last.alone && !marks.length) marks = last.trades.map(([at, price]) => [at, -1, price, price, 0, 0]);
}
function table() {
  $("past").hidden = !log.length;
  $("rounds").replaceChildren(...log.map((r, i) => { const n = r.who.filter(Boolean).length; return make("tr", {}, ...[i + 1, letter(r.number), n, r.who.length - n, r.trades.length, mean(r.trades.map((t) => t[1])) || "", percent(r.made / r.most)].map((x) => make("td", { textContent: x }))); }));
}

// The same market with a monkey in every seat, played in six seconds.
function alone() {
  const last = log.at(-1), all = traders(playable(last.number), last.who.length / 2), steps = QUOTES * all.length, game = run(all, 0), found = [];
  for (let n = 0; n < steps && game.open; n++) { const made = game.step(); if (made) found.push([n / steps * last.seconds, made.by, made.price, made.trade?.price ?? 0, game.bid?.price ?? 0, game.ask?.price ?? 0]); }
  $("verdict").textContent = $("average").textContent = $("most").textContent = "";
  play = { marks: found, start: performance.now(), result: { ...last, alone: true, who: last.who.map(() => 0), trades: game.trades.map((t, i) => [0, t.price]), profit: game.profit, made: game.surplus } };
  shown = play.result; marks = []; requestAnimationFrame(frame);
}
function frame(now) {
  if (!play) return;
  const at = (now - play.start) / 6000 * shown.seconds; marks = play.marks.filter((m) => m[0] <= at); draw();
  if (at < shown.seconds && marks.length < play.marks.length) return requestAnimationFrame(frame);
  finish(play.result); play = null; paint();
}

/* ---------- the chart ---------- */
const pit = $("pit"), pen = pit.getContext("2d"), pad = { left: 56, right: 20, top: 18, bottom: 18 };
function draw() {
  const box = pit.getBoundingClientRect(), scale = devicePixelRatio || 1, W = box.width, H = box.height;
  if (!W || !room) return;
  if (pit.width !== Math.round(W * scale) || pit.height !== Math.round(H * scale)) { pit.width = Math.round(W * scale); pit.height = Math.round(H * scale); }
  pen.setTransform(scale, 0, 0, scale, 0, 0); pen.clearRect(0, 0, W, H);
  const done = room.phase !== "open", seconds = done && shown ? shown.seconds : room.seconds, side = done && curves ? Math.min(420, W * 0.36) : 0, end = W - pad.right - side;
  const now = done ? Infinity : seconds - Math.max(0, ends - performance.now()) / 1000, x = (at) => pad.left + (end - pad.left) * Math.min(1, at / seconds), y = (price) => pad.top + (H - pad.top - pad.bottom) * (1 - price / HIGH);
  const rule = (price, from, to, stroke, width = 1, dash = []) => { pen.beginPath(); pen.setLineDash(dash); pen.lineWidth = width; pen.strokeStyle = stroke; pen.moveTo(from, y(price)); pen.lineTo(to, y(price)); pen.stroke(); pen.setLineDash([]); };
  const text = (words, px, py, fill = color.muted, align = "left") => { pen.font = '500 17px "Public Sans", system-ui, sans-serif'; pen.fillStyle = fill; pen.textAlign = align; pen.textBaseline = "middle"; pen.fillText(words, px, py); };
  for (const price of [0, 50, 100, 150, 200]) { rule(price, pad.left, W - pad.right, color.rule); text(String(price), pad.left - 12, y(price), color.muted, "right"); }
  for (const [slot, stroke] of [[4, color.bid], [5, color.ask]]) for (let n = 0; n < marks.length; n++) {
    const price = marks[n][slot], from = marks[n][0]; if (!price) continue;
    while (marks[n + 1]?.[slot] === price) n++;
    rule(price, x(from), x(Math.min(now, marks[n + 1]?.[0] ?? (done ? marks[n][0] : now))), stroke, 2.5);
  }
  const half = (shown && done ? shown.who.length : room.side * 2) / 2;
  pen.globalAlpha = done ? 0.35 : 0.6;
  for (const [at, by, price] of marks) if (by >= 0) { const d = by < half ? -1 : 1, px = x(at), py = y(price); pen.fillStyle = by < half ? color.bid : color.ask; pen.beginPath(); pen.moveTo(px - 4, py - d * 3); pen.lineTo(px + 4, py - d * 3); pen.lineTo(px, py + d * 3); pen.fill(); }
  pen.globalAlpha = 1; pen.fillStyle = color.trade;
  for (const [at, , , price] of marks) if (price) { pen.beginPath(); pen.arc(x(at), y(price), 6, 0, 7); pen.fill(); }
  if (side) {
    const top = best(traders(playable(shown.number), half)), from = end + 34, to = W - pad.right, across = (n) => from + (to - from) * n / top.demand.length;
    pen.lineWidth = 3;
    for (const [units, stroke] of [[top.demand, color.bid], [top.supply, color.ask]]) { pen.beginPath(); pen.strokeStyle = stroke; units.forEach((price, n) => { pen.lineTo(across(n), y(price)); pen.lineTo(across(n + 1), y(price)); }); pen.stroke(); }
    rule((top.from + top.to) / 2, pad.left, to, color.trade, 2, [2, 6]);
    text("Demand", from + 6, y(top.demand[0]) - 16, color.bid); text("Supply", from + 6, y(top.supply[0]) + 17, color.ask);
  }
}

function paint() {
  if (!room) return;
  const open = room.phase === "open", left = Math.max(0, ends - performance.now());
  $("bid").textContent = book.bid?.[0] ?? "–"; $("ask").textContent = book.ask?.[0] ?? "–";
  $("time").textContent = open ? `${Math.ceil(left / 1000)} s` : ""; $("clock").style.inlineSize = open ? `${left / room.seconds / 10}%` : 0;
  $("trades").textContent = several(marks.filter((m) => m[3]).length, "trade");
  const top = curves && shown ? best(traders(playable(shown.number), shown.who.length / 2)) : null;
  $("cross").textContent = top ? `Supply meets demand from ${top.from} to ${top.to}, with ${top.trades} trades.` : "";
  $("open").hidden = room.phase !== "wait"; $("close").hidden = !open;
  for (const id of ["same", "fresh", "alone", "curves", "save"]) $(id).hidden = room.phase !== "done";
  document.querySelector(".seg").hidden = open;
  draw();
}

const start = (fresh) => { send({ k: "open", fresh, seconds: Number(document.querySelector("input[name=seconds]:checked").value) }); };
$("open").addEventListener("click", () => start(true));
$("same").addEventListener("click", () => start(false));
$("fresh").addEventListener("click", () => start(true));
$("close").addEventListener("click", () => send({ k: "close" }));
$("alone").addEventListener("click", alone);
$("curves").addEventListener("click", () => { curves = !curves; $("curves").setAttribute("aria-pressed", String(curves)); paint(); });
$("save").addEventListener("click", () => {
  const rows = ["round,market,trade,second,price,buyer_seat,seller_seat,value_to_buyer,cost_to_seller"], name = (s) => s || "monkey";
  log.forEach((r, n) => { const { values, costs } = playable(r.number), used = r.who.map(() => 0); r.trades.forEach(([at, price, b, s], t) => rows.push([n + 1, letter(r.number), t + 1, at, price, name(r.who[b]), name(r.who[s]), values[used[b]++], costs[used[s]++]].join(","))); });
  const url = URL.createObjectURL(new Blob([rows.join("\n") + "\n"], { type: "text/csv" }));
  make("a", { href: url, download: `monkey-market-${code}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
setInterval(() => { if (room?.phase === "open") paint(); }, 100);
addEventListener("resize", draw); document.fonts?.ready.then(draw);
