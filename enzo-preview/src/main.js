/**
 * Enzo's own web app (0.4.1, unchanged), mounted on sample data inside a frame on the launch page.
 *
 * The launch page asks for a scene with a message; this page says when it is on screen. What is
 * changed here is only what a page inside a page needs: it never moves the outer page's scroll,
 * focus or history, stores nothing, and has no working password or key field.
 */
import "./fonts.css";
import { GatewayClient } from "@enzo/sdk";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { apply } from "@enzo-web/appearance.ts";
import { App } from "@enzo-web/App.tsx";
import "@enzo-web/look.css";
import "@enzo-web/App.css";
import "@enzo-web/shell.css";
import "@enzo-web/home.css";
import "@enzo-web/chat.css";
import "@enzo-web/lens.css";
import "@enzo-web/firstrun.css";
import "./frame.css";
import { sampleGateway } from "./gateway.js";
import { MAIN } from "./sample.js";

const asked = new URLSearchParams(location.search);
const still = asked.has("still") || matchMedia("(prefers-reduced-motion: reduce)").matches;
let theme = asked.get("theme") === "dark" ? "dark" : "light";

// ---------- a page inside a page ----------

// Nothing is kept: the app gets a store that lives as long as this page.
const kept = new Map();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, String(v)),
    removeItem: (k) => void kept.delete(k),
    clear: () => kept.clear(),
    key: (i) => [...kept.keys()][i] ?? null,
    get length() {
      return kept.size;
    },
  },
});

// Back on the launch page leaves the launch page: the app's places add no steps to it.
history.pushState = (...a) => history.replaceState(...a);
window.open = () => null;

// The app follows its chat to the end. In a frame that would also scroll the outer page.
Element.prototype.scrollIntoView = function scrollIntoView(how) {
  const block = typeof how === "object" ? (how?.block ?? "start") : how === false ? "end" : "start";
  let box = this.parentElement;
  while (box && box !== document.body) {
    const { overflowY } = getComputedStyle(box);
    if (/auto|scroll/.test(overflowY) && box.scrollHeight > box.clientHeight) break;
    box = box.parentElement;
  }
  const page = !box || box === document.body;
  const scroller = page ? document.scrollingElement : box;
  const view = page ? { top: 0, height: innerHeight } : box.getBoundingClientRect();
  const at = this.getBoundingClientRect();
  // The app leaves room for its message box with scroll margins, as a browser honours them.
  const margin = getComputedStyle(this);
  const top = at.top - view.top - (parseFloat(margin.scrollMarginTop) || 0);
  const height =
    at.bottom - view.top + (parseFloat(margin.scrollMarginBottom) || 0) - top;
  const toEnd = top + height - view.height;
  const by =
    block === "end"
      ? toEnd
      : block === "center"
        ? top - (view.height - height) / 2
        : block === "nearest"
          ? top < 0
            ? top
            : Math.max(0, Math.min(toEnd, top))
          : top;
  scroller.scrollTop += by;
};

// The app puts the cursor in its message box. Only once the visitor is in here does it get it.
let inside = false;
for (const kind of ["pointerdown", "keydown"])
  window.addEventListener(kind, () => (inside = true), { capture: true });
window.addEventListener("blur", () => (inside = false));
const focus = HTMLElement.prototype.focus;
HTMLElement.prototype.focus = function quietFocus(how) {
  if (inside) focus.call(this, { ...how, preventScroll: true });
};

// Nobody should paste a real key into a preview.
const noSecrets = () => {
  for (const box of document.querySelectorAll('input[type="password"]:not([disabled])')) {
    box.disabled = true;
    box.placeholder = "Off in this preview";
  }
};
new MutationObserver(noSecrets).observe(document.documentElement, {
  childList: true,
  subtree: true,
});

// ---------- scenes ----------

/** Where each tab of the launch page opens Enzo: a place, and what to press to get there. */
const SCENES = {
  ask: { hash: "chat" },
  home: { hash: "home" },
  connect: { hash: "chat", settings: "Connections" },
  schedule: { hash: "chat", settings: "Scheduled tasks" },
  remember: { hash: "chat", settings: "Memories" },
};

const until = async (find, ms = 4000) => {
  const end = performance.now() + ms;
  for (;;) {
    const found = find();
    if (found) return found;
    if (performance.now() > end) return null;
    await new Promise((r) => setTimeout(r, 16));
  }
};

/**
 * The approval card is the point of the chat, so the chat opens at it: "Needs you" just below the
 * top bar, the card whole, and its buttons above the message box. What was said before is one
 * scroll up, so no half message shows behind the bar.
 */
function openAtCard(box) {
  const chat = box.querySelector(".thread");
  const need = box.querySelector(".needs-row");
  const card = box.querySelector(".approval");
  const dock = box.querySelector(".composer");
  if (!chat || !need || !card || !dock) return;
  const wide = getComputedStyle(chat).overflowY === "auto";
  const scroller = wide ? chat : document.scrollingElement;
  scroller.scrollTop = scroller.scrollHeight;
  // A wide chat fades out up to 100px from the top; a small one has its menu button to 110px.
  const top = need.getBoundingClientRect().top;
  const room = dock.getBoundingClientRect().top - card.getBoundingClientRect().bottom - 4;
  const down = Math.max(0, Math.min((wide ? 100 : 72) - top, room));
  box.style.setProperty("--above", `${Math.ceil(top + down)}px`);
  scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight - down;
}

let root = null;
let turn = 0;

async function show(name) {
  const scene = SCENES[name] ?? SCENES.ask;
  const mine = ++turn;
  const page = document.documentElement;
  page.classList.add("changing");
  inside = false;
  root?.unmount();
  document.getElementById("root")?.remove();
  const box = document.createElement("div");
  box.id = "root";
  document.body.append(box);
  scrollTo(0, 0);
  kept.clear();
  kept.set("enzo.conversation", MAIN);
  kept.set("enzo.appearance", JSON.stringify({ mode: theme }));
  apply(theme);
  history.replaceState(null, "", `#${scene.hash}`);
  const answer = sampleGateway({
    still,
    readingRuns: () => document.querySelector(".sched-detail") !== null,
  });
  root = createRoot(box);
  root.render(
    createElement(App, { client: new GatewayClient({ baseUrl: "/api", fetch: answer }) }),
  );
  if (scene.settings) {
    (await until(() => document.querySelector('button[aria-label^="Settings"]')))?.click();
    const row = await until(() =>
      [...document.querySelectorAll(".settings-page button.row")].find(
        (b) => b.textContent.trim() === scene.settings,
      ),
    );
    row?.click();
    await until(() => document.querySelector(".settings-body"));
  } else if (scene.hash === "home") await until(() => document.querySelector(".hcard.today"));
  else await until(() => document.querySelector(".approval"));
  if (mine !== turn) return;
  if (name === "ask" || !SCENES[name]) openAtCard(box);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  page.classList.remove("changing");
  parent.postMessage({ enzo: "shown", scene: name }, location.origin);
}

window.addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  if (e.data?.enzo === "show") {
    if (e.data.theme) theme = e.data.theme === "dark" ? "dark" : "light";
    void show(e.data.scene);
  }
});

void show(asked.get("scene") ?? "ask");
