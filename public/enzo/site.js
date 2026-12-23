// The launch page works without this file: it adds the live preview, the tabs and Copy.
const stage = document.querySelector(".stage");
const dark = matchMedia("(prefers-color-scheme: dark)");
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
const shield = stage.querySelector(".shield");
const hint = document.querySelector("[data-hint]");
let frame = null;
let scene = "ask";

const ask = () =>
  frame.contentWindow.postMessage(
    { enzo: "show", scene, theme: dark.matches ? "dark" : "light" },
    location.origin,
  );

/** Puts Enzo in the frame. The picture stays until it has drawn. */
function start() {
  if (frame) return;
  frame = document.createElement("iframe");
  frame.title = "Enzo, running on sample data";
  frame.src = `/enzo/app/app.html?scene=${scene}&theme=${dark.matches ? "dark" : "light"}`;
  if (touch) frame.inert = true;
  shield.before(frame);
}
addEventListener("message", (e) => {
  if (e.source !== frame?.contentWindow || e.origin !== location.origin) return;
  if (e.data?.enzo === "shown") stage.classList.add("live");
});
dark.addEventListener("change", () => frame && ask());

// Loaded once the page itself is done and the preview is near the screen.
const near = new IntersectionObserver(
  ([at]) => {
    if (!at.isIntersecting) return;
    near.disconnect();
    (window.requestIdleCallback ?? setTimeout)(start);
  },
  { rootMargin: "100px" },
);
const watch = () => near.observe(stage);
if (document.readyState === "complete") watch();
else addEventListener("load", watch, { once: true });

// On a phone, a finger moving over the preview should scroll the page until it is tapped.
if (touch) {
  document.documentElement.classList.add("touch");
  shield.hidden = false;
  const use = (on) => {
    shield.hidden = on;
    if (frame) frame.inert = !on;
  };
  shield.addEventListener("click", () => {
    start();
    use(true);
  });
  new IntersectionObserver(([at]) => at.isIntersecting || use(false)).observe(stage);
}

/** Tabs by the ARIA pattern: arrows, Home and End move, and moving picks. */
function tabs(list, pick) {
  const all = [...list.querySelectorAll("[role=tab]")];
  const choose = (tab, focus) => {
    for (const t of all) {
      t.setAttribute("aria-selected", String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
    }
    if (focus) tab.focus();
    list.scrollTo({ left: tab.offsetLeft - list.clientWidth / 2 + tab.offsetWidth / 2 });
    pick(tab);
  };
  list.addEventListener("click", (e) => {
    const tab = e.target.closest("[role=tab]");
    if (tab) choose(tab);
  });
  list.addEventListener("keydown", (e) => {
    const at = all.indexOf(document.activeElement);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    choose(all[(to + all.length) % all.length], true);
  });
  return (name) => {
    const tab = all.find((t) => t.dataset.scene === name);
    if (tab) choose(tab);
  };
}

const open = tabs(document.querySelector(".tabs[data-for=preview]"), (tab) => {
  scene = tab.dataset.scene;
  stage.setAttribute("aria-labelledby", tab.id);
  hint.textContent = tab.dataset.say;
  const url = new URL(location.href);
  if (scene === "ask") url.searchParams.delete("preview");
  else url.searchParams.set("preview", scene);
  history.replaceState(null, "", url);
  if (frame) ask();
  else start();
});
const linked = new URLSearchParams(location.search).get("preview");
if (linked) open(linked);

tabs(document.querySelector(".tabs[data-for=term]"), (tab) => {
  for (const p of document.querySelectorAll(".term pre")) p.hidden = p.id !== tab.getAttribute("aria-controls");
});

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const code = button.previousElementSibling;
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      button.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(code);
      button.textContent = "Selected";
    }
    setTimeout(() => (button.textContent = "Copy"), 2000);
  });
}
