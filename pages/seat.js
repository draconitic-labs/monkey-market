import { traders, playable, run, seeded, QUOTES } from "./market.js";
import { $, make, remember, connect } from "./line.js";

const code = location.pathname.slice(1, 5), token = remember(`seat:${code}`) ?? remember(`seat:${code}`, crypto.randomUUID());
let room = null, seat = 0, me = null, book = { bid: null, ask: null, past: [] }, ends = 0, awake = null;

const send = connect(code, { k: "sit", token }, hear, (gone) => { $("say").textContent = $("note").textContent = gone ? "Reconnecting" : ""; if (!gone && !me) waiting(); });

function hear(m) {
  if (m.k === "none") return view("That room isn’t open", `There’s no room called ${code}. Check the four letters.`, true);
  if (m.k === "full") return view("The room is full", "It holds 60 people.", true);
  if (m.k === "seat") { seat = m.seat; $("seat").textContent = `Seat ${seat}`; }
  if (m.k === "room") { const was = room?.phase; room = m; ends = performance.now() + m.left; if (m.phase === "open" && was !== "open") { book = { bid: null, ask: null, past: [] }; me = null; } if (m.phase !== "open") sleep(); if (!me) waiting(); }
  if (m.k === "you") { const before = me; me = m; if (m.bid !== undefined) book = m; if (!before) begin(); if (m.price) told(m); panel(); }
  if (m.k === "tick") { book = m; ends = performance.now() + m.left; if (me) panel(); }
  if (m.k === "gone") { $("say").textContent = "Too late, someone else took it."; panel(); }
  if (m.k === "over") over(m);
}

/* ---------- waiting ---------- */
function view(head, note, home = false) { $("trade").hidden = true; $("wait").hidden = false; $("head").textContent = head; $("note").textContent = note; $("home").hidden = !home; }
function waiting() {
  if (!room || !seat || (room.phase === "done" && $("wait").dataset.over)) return;
  view(room.phase === "open" ? "The market’s open" : `You’re in seat ${seat}`, room.phase === "open" ? "You’ll be in the next round." : "Your teacher opens the market. Buy for less than a thing is worth to you, or sell for more than it costs you, and you keep the difference.");
}
function over(m) {
  me = null; $("wait").dataset.over = "yes"; $("clock").style.inlineSize = 0; $("time").textContent = "";
  const all = traders(playable(m.number), m.side), others = [];
  for (let n = 1; n <= 300; n++) others.push(run(all, QUOTES * all.length, { random: seeded(n) }).profit[m.i]);
  const mean = Math.round(others.reduce((a, b) => a + b) / others.length), above = Math.round(others.filter((x) => x > m.profit).length / 3);
  view(m.profit < 0 ? `You lost ${-m.profit}. A monkey in your seat makes ${mean}.` : `You made ${m.profit}. A monkey in your seat makes ${mean}.`, above ? `Out of 100 monkeys, ${above} would have done better than you.` : "Hardly any monkey would have done better than you.");
}

/* ---------- trading ---------- */
function begin() {
  delete $("wait").dataset.over; $("wait").hidden = true; $("trade").hidden = false; $("say").textContent = "";
  $("seat").textContent = `Seat ${seat}, ${me.buys ? "buying" : "selling"}`;
  $("price").value = me.buys ? me.units[me.done] - 40 : me.units[me.done] + 40;
  navigator.wakeLock?.request("screen").then((lock) => { awake = lock; }, () => {});
}
function sleep() { awake?.release().catch(() => {}); awake = null; }

function told({ buys, price, made }) {
  $("say").textContent = `${buys ? "Bought" : "Sold"} at ${price}, ${made < 0 ? `losing ${-made}` : `making ${made}`}`;
  const limit = me.units[me.done], at = Number($("price").value);
  if (limit !== undefined && (buys ? at >= limit : at <= limit)) $("price").value = buys ? limit - 10 : limit + 10;
  navigator.vibrate?.(40);
}

function panel() {
  if (!me) return;
  const { buys, units, done, i } = me, limit = units[done], price = Number($("price").value), offer = buys ? book.ask : book.bid, mine = buys ? book.bid : book.ask;
  const loss = (at) => limit !== undefined && (buys ? at - limit : limit - at) > 0;
  $("worth").textContent = limit === undefined ? (buys ? "You’ve bought all four" : "You’ve sold all four") : buys ? `The next one is worth ${limit} to you` : `The next one costs you ${limit}`;
  $("units").replaceChildren(...units.map((unit, n) => make("li", { className: n < done ? "done" : n === done ? "now" : "", textContent: unit })));
  $("made").textContent = `You’ve made ${me.profit}`;
  $("past").textContent = book.past?.length ? `Last prices ${book.past.join(", ")}` : "";
  $("take").disabled = !offer || limit === undefined;
  $("take").textContent = offer && limit !== undefined ? `${buys ? "Buy" : "Sell"} at ${offer[0]}` : buys ? "No one is selling" : "No one is buying";
  $("take").classList.toggle("losing", Boolean(offer) && loss(offer[0]));
  const better = !mine || (buys ? price > mine[0] : price < mine[0]), word = buys ? "Bid" : "Ask";
  $("put").disabled = limit === undefined || !better;
  $("put").textContent = better ? `${word} ${price}` : mine[1] === i ? `Your ${word.toLowerCase()} of ${mine[0]} is the best` : `Someone ${buys ? "bids" : "asks"} ${mine[0]} already`;
  $("put").classList.toggle("losing", better && loss(price));
}

$("take").addEventListener("click", () => { const offer = me?.buys ? book.ask : book.bid; if (offer) { send({ k: "take", price: offer[0] }); $("take").disabled = true; } });
$("put").addEventListener("click", () => { send({ k: "name", price: Number($("price").value) }); });
$("price").addEventListener("input", panel);
for (const [id, by] of [["less", -1], ["more", 1]]) $(id).addEventListener("click", () => { $("price").value = Number($("price").value) + by; panel(); });
$("home").addEventListener("click", () => { location.href = "/"; });
document.addEventListener("visibilitychange", () => { if (!document.hidden && me) navigator.wakeLock?.request("screen").then((lock) => { awake = lock; }, () => {}); });
setInterval(() => { if (room?.phase !== "open") return; const left = Math.max(0, ends - performance.now()); $("time").textContent = `${Math.ceil(left / 1000)} s`; $("clock").style.inlineSize = `${left / room.seconds / 10}%`; }, 200);
