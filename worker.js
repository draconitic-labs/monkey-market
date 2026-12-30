export { Room } from "./room.js";

const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const pick = (from, many) => Array.from(crypto.getRandomValues(new Uint32Array(many)), (n) => from[n % from.length]).join("");

export default {
  async fetch(request, env) {
    const url = new URL(request.url), [, first, second] = url.pathname.split("/");
    if (first === "new" && request.method === "POST") {
      if (request.headers.get("Origin") !== url.origin) return new Response(null, { status: 403 });
      if (!(await env.OPENINGS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "here" })).success) return new Response(null, { status: 429 });
      for (let tries = 0; tries < 8; tries++) {
        const code = pick(LETTERS, 4), key = pick("0123456789abcdef", 32);
        if (await room(env, code).create(code, key)) return Response.json({ code, key }, { headers: { "Cache-Control": "no-store" } });
      }
      return new Response(null, { status: 503 });
    }
    if (first === "ws" && /^[A-Z]{4}$/.test(second ?? "")) {
      if (request.headers.get("Upgrade") !== "websocket" || request.headers.get("Origin") !== url.origin) return new Response(null, { status: 403 });
      return room(env, second).fetch(request);
    }
    if (/^[A-Za-z]{4}$/.test(first) && (!second || second === "board")) {
      const path = `/${first.toUpperCase()}${second ? "/board" : ""}`;
      if (path !== url.pathname) return Response.redirect(url.origin + path, 302);
      return env.ASSETS.fetch(new Request(`${url.origin}/${second ? "board" : "seat"}`));
    }
    return env.ASSETS.fetch(request);
  },
};

const room = (env, code) => env.ROOM.get(env.ROOM.idFromName(code));
