// A socket that comes back by itself when a phone sleeps or the Wi-Fi drops.
export const $ = (id) => document.getElementById(id);
export const make = (tag, props = {}, ...kids) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
export const remember = (name, value) => { try { if (value !== undefined) localStorage.setItem(name, value); return localStorage.getItem(name); } catch { return value ?? null; } };

export function connect(code, hello, hear, away) {
  let socket, tries = 0, ended = false, waiting, answer;
  const open = () => {
    clearTimeout(waiting);
    const mine = socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws/${code}`);
    const slow = setTimeout(() => mine.close(), 8000);
    mine.onopen = () => { clearTimeout(slow); mine.send(JSON.stringify(hello)); };
    mine.onmessage = ({ data }) => {
      if (mine !== socket) return;
      if (data === "!") { clearTimeout(answer); answer = null; return; }
      if (tries) away(false); tries = 0;
      const m = JSON.parse(data); if (m.k === "none" || m.k === "full") ended = true;
      hear(m);
    };
    mine.onclose = () => { clearTimeout(slow); if (mine !== socket || ended) return; if (tries++) away(true); waiting = setTimeout(open, Math.min(4000, 250 * 2 ** tries) * (0.6 + Math.random() * 0.6)); };
  };
  const check = () => {
    if (ended || socket.readyState > 1) return;
    if (socket.readyState === 1 && !answer) { socket.send("?"); answer = setTimeout(() => { answer = null; const old = socket; socket = null; old.close(); tries++; away(true); open(); }, 4000); }
  };
  setInterval(check, 9000);
  document.addEventListener("visibilitychange", () => { if (document.hidden || ended) return; if (!socket || socket.readyState > 1) open(); else check(); });
  addEventListener("online", check);
  open();
  return (message) => { if (socket?.readyState === 1) socket.send(JSON.stringify(message)); };
}
