import { $, remember } from "./line.js";
$("join").addEventListener("submit", (event) => { event.preventDefault(); location.href = `/${$("code").value.toUpperCase()}`; });
$("new").addEventListener("click", start);
async function start() {
  $("new").disabled = true; $("say").textContent = "";
  try {
    const answer = await fetch("/new", { method: "POST" });
    if (!answer.ok) throw new Error(answer.status);
    const { code, key } = await answer.json();
    remember(`key:${code}`, key); location.href = `/${code}/board`;
  } catch (error) { $("new").disabled = false; $("say").textContent = error.message === "429" ? "Many rooms have just been started from here. Try again in a minute." : "The room didn’t open. Try again."; }
}
if (location.hash === "#new") { history.replaceState(null, "", "/"); start(); }
