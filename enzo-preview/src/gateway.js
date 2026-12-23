/**
 * A stand-in for Enzo's gateway that lives in this page's memory. Enzo's own web app talks to it
 * through its own SDK, so every screen, button and card is the real one; only the answers are
 * sample data. It makes no network request and keeps nothing after a reload.
 */
import {
  emailApproval,
  fresh,
  iso,
  MAIN,
  minutesAgo,
  next,
  stamp,
  today,
  ZONE,
} from "./sample.js";

const VERSION = "0.4.1";
export const NOT_HERE = "This page runs on sample data. Install Enzo to do this for real.";

/** The real words, from enzo.memory.importing. */
const IMPORT_PROMPT =
  "List everything you remember about me, one fact per line, as short plain sentences. Add the date you learned each one in brackets, like [2025-03-02], if you know it. Include my preferences, my work and projects, and people in my life. No introduction or summary: only the facts.";

const USAGE = {
  input_tokens: 0,
  output_tokens: 0,
  cached_input_tokens: 0,
  calls: 0,
  cost_usd: null,
  plan: false,
  models: [],
  model_ms: 0,
  started_at: null,
  fallback: null,
};
const SPEND = {
  cost_usd: 0,
  unpriced: 0,
  plan_calls: 0,
  plan_estimate_usd: 0,
  plan_unestimated: 0,
  calls: 0,
  input_tokens: 0,
  output_tokens: 0,
  cached_input_tokens: 0,
};

const brain = (name, provider, model, tier, available) => ({
  name,
  provider,
  model,
  priced: true,
  tier,
  recommended: true,
  note: null,
  available,
  vision: true,
});
const BRAINS = [
  brain("Your balanced model", "openai", "from your account", "balanced", true),
  brain("Your fast model", "openai", "from your account", "fast", true),
];

const account = (provider, methods, extra = {}) => ({
  provider,
  connected: false,
  method: null,
  connected_at: null,
  methods,
  models: [],
  tools: [],
  purpose: null,
  label: null,
  problem: null,
  ...extra,
});

/** What a new service offers once signed in: read tools and the ones that ask first. */
const OFFERS = {
  notion: [
    ["search", "Search your workspace", false],
    ["fetch", "Read a page", false],
    ["create-pages", "Create a page", true],
    ["update-page", "Change a page", true],
  ],
  atlassian: [
    ["search", "Search Jira and Confluence", false],
    ["get-issue", "Read a Jira issue", false],
    ["create-issue", "Create a Jira issue", true],
  ],
  sentry: [
    ["search-issues", "Search errors", false],
    ["get-issue", "Read an error", false],
    ["update-issue", "Change an error's status", true],
  ],
  linear: [
    ["list_issues", "List issues", false],
    ["get_issue", "Read an issue", false],
    ["save_issue", "Create or change an issue", true],
  ],
};
const LABELS = { notion: "Notion", atlassian: "Atlassian", sentry: "Sentry", linear: "Linear" };

const json = (body, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const refuse = (detail = NOT_HERE, status = 403) => json({ detail }, status);

export function sampleGateway({ still = false, readingRuns = () => false } = {}) {
  const db = fresh();
  const cancelled = new Set();
  const id = () => ++db.ids;
  const wait = (ms) => new Promise((r) => setTimeout(r, still ? 0 : ms));

  /** A reply as the gateway streams one: steps, then words, then `done`. */
  function stream(chat, steps, words, { approval = null, signal } = {}) {
    const enc = new TextEncoder();
    const body = new ReadableStream({
      async start(out) {
        const send = (event, data) => {
          if (!cancelled.has(chat) && !signal?.aborted)
            out.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        cancelled.delete(chat);
        await wait(420);
        const messages = db.chats[chat].messages;
        for (const [tool, label] of steps) {
          const call = `call-${id()}`;
          send("tool_started", { id: call, tool, label });
          await wait(760);
          send("tool_finished", { id: call, tool, label, status: "ok", latency_ms: 760 });
          messages.push(
            {
              role: "assistant",
              parts: [{ type: "tool_call", id: call, name: tool, label, latency_ms: 760 }],
            },
            { role: "tool", parts: [{ type: "tool_result", call_id: call, content: "ok" }] },
          );
          await wait(160);
        }
        for (const word of words.match(/\S+\s*/g) ?? []) {
          send("text", { text: word });
          await wait(34);
        }
        messages.push({ role: "assistant", parts: [{ type: "text", text: words }] });
        if (approval) {
          db.chats[chat].approvals.push(approval);
          send("approval_needed", approval);
        }
        db.chats[chat].last = iso(Date.now());
        send("done", {
          stop: approval ? "approval_pending" : "final_answer",
          text: words,
          steps: steps.length,
          cost_usd: null,
          brain: null,
          model: null,
          failure: null,
          plan: false,
          usage: USAGE,
        });
        try {
          out.close();
        } catch {
          // the reader left first
        }
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  }

  /** What to answer. A few asks are played for real on the sample data; the rest say so. */
  function answer(chat, said, signal) {
    const say = (steps, words, more) => stream(chat, steps, words, { signal, ...more });
    const edited =
      /^Don't send that email\. Send this one instead:\nTo: (.*)\n(?:Cc: (.*)\n)?(?:Bcc: .*\n)?Subject: (.*)\n\n([\s\S]*)$/.exec(
        said,
      );
    if (edited) {
      const [, to, cc, subject, body] = edited;
      const list = (s) => (s ?? "").split(/,\s*/).filter(Boolean);
      const args = { to: list(to), subject, body, ...(cc ? { cc: list(cc) } : {}) };
      return say([], "Here it is with your changes.", {
        approval: emailApproval(`approval-${id()}`, args),
      });
    }
    const routine = /^Every (\w+) at (\d\d):(\d\d): remind me to (.+)$/i.exec(said);
    const reminder = /remind me (?:to |about )?(.+)/i.exec(said);
    if (routine || reminder) {
      const words = (routine ? routine[4] : reminder[1])
        .replace(/\s+(tomorrow|tonight|today|on \w+day|at \d.*)[.!?]*$/gi, "")
        .replace(/[.!?]+$/, "")
        .trim();
      const task = words.charAt(0).toUpperCase() + words.slice(1);
      const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
      const named = names.findIndex((d) => said.toLowerCase().includes(d));
      const at = next(
        named >= 0 ? named : (new Date().getDay() + 1) % 7,
        routine ? Number(routine[2]) : 9,
        routine ? Number(routine[3]) : 0,
      );
      const day = routine ? routine[1] : null;
      const clock = stamp(at).slice(-5);
      db.scheduled.push({
        id: id(),
        kind: "reminder",
        text: task,
        next_at: iso(at.getTime()),
        next: stamp(at),
        schedule: day ? `every ${day} at ${clock}` : `once, ${stamp(at)}`,
        repeat: day ? "weekly" : "once",
        runs: 0,
        conversation_id: chat,
        chat_id: null,
        status: "active",
        timezone: ZONE,
        ends_on: null,
        stop_when: null,
      });
      return say(
        [["set_reminder", `Setting a reminder: ${task}`]],
        `Set${day ? ` for every ${day}` : ""}. First one: **${stamp(at)}**. It's in Settings, under Scheduled tasks.`,
      );
    }
    const remember = /^(?:please )?remember (?:that )?(.+?)[.!]*$/i.exec(said);
    if (remember) {
      const fact = remember[1].charAt(0).toUpperCase() + remember[1].slice(1);
      db.memories.unshift({
        id: id(),
        text: fact,
        kind: "fact",
        about: null,
        said_by: "user",
        happened_on: null,
        learned_at: iso(Date.now()),
        chat: null,
        conversation_id: chat,
        source: "you said, just now",
        quiet: false,
      });
      return say([], "Got it. You can see it in Settings, under Memories.");
    }
    return say(
      [],
      "No AI model runs on this page, so I can only play a few sample asks here. Try **remind me to water the plants on Sunday** or **remember that I like window seats**. To ask me anything, install Enzo on your computer.",
    );
  }

  const chatRow = ([key, c]) => ({
    id: key,
    title: c.title,
    brain: null,
    created_at: minutesAgo(60 * 24 * 30),
    last_active: c.last,
    messages: c.messages.filter((m) => m.role === "user").length,
    pinned: Boolean(c.pinned),
  });
  const conversation = (key) => {
    const c = db.chats[key];
    return {
      id: key,
      kind: "main",
      title: c.title,
      brain: null,
      pending_approvals: c.approvals,
      running: false,
      pinned: Boolean(c.pinned),
      temporary: Boolean(c.temporary),
    };
  };
  const goals = () => ({
    goals: db.goals ?? [],
    file: "~/Enzo/Goals.md",
  });

  function home() {
    const waiting = Object.entries(db.chats).flatMap(([key, c]) =>
      c.approvals.map((a) => ({
        kind: "approval",
        text: `Send “${a.arguments.subject}” to ${a.arguments.to.join(", ")}?`,
        at: c.last,
        opens: {
          kind: "chat",
          conversation_id: key,
          approval_id: a.id,
          watch_id: null,
          url: null,
        },
        deadline: null,
      })),
    );
    const headline = `${today()}: 3 events, 2 unread emails.`;
    return {
      setup: null,
      needs_you: waiting,
      today: {
        headline,
        text: `${headline}\n\n- **10:00** Design review\n- **13:00** Lunch with Priya\n- **16:30** Dentist\n\nThe library has your book.`,
      },
      happened: db.happened,
      suggestions: db.suggestions,
      panels: db.panels.map((p) =>
        p.key === "automations"
          ? {
              ...p,
              items: db.scheduled
                .filter((s) => s.kind !== "brief")
                .map((s) => ({
                  kind: s.kind,
                  id: s.id,
                  text: s.text,
                  next: s.status === "paused" ? "paused" : s.next,
                })),
            }
          : p,
      ),
    };
  }

  const pause = (which, status) => {
    const item = db.scheduled.find((s) => s.id === Number(which));
    if (!item) return refuse("It is not scheduled any more.", 404);
    item.status = status;
    return json(item);
  };

  /** Every request Enzo's web app makes, by method and path. First match answers. */
  const routes = [
    ["GET /healthz", () => json({ status: "ok", version: VERSION, env: "preview" })],
    ["GET /brains", () => json(BRAINS)],
    ["GET /setup", () => json({ done: true, finished_at: minutesAgo(9999), mac: false })],
    ["POST /setup/done", () => json({ done: true, finished_at: minutesAgo(0), mac: false })],
    [
      "GET /update",
      () =>
        json({
          current: VERSION,
          latest: VERSION,
          available: false,
          can_update: false,
          how: null,
          notes: "https://github.com/Atishay8192261/Enzo/releases/latest",
        }),
    ],
    [
      "GET /events",
      (_, { signal }) =>
        new Response(
          new ReadableStream({
            start(out) {
              signal?.addEventListener("abort", () => {
                try {
                  out.close();
                } catch {
                  // closed already
                }
              });
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    ],

    // Home
    ["GET /home", () => json(home())],
    ["GET /feed", () => json({ items: [], unread: 0, seen_at: null })],
    ["POST /feed/seen", () => json({ items: [], unread: 0, seen_at: null })],
    [
      "POST /home/happened/:key/dismiss",
      ([key]) => {
        db.happened = db.happened.filter((h) => h.key !== key);
        return json(null, 204);
      },
    ],
    [
      "PUT /home/layout",
      (_, { body }) => {
        const by = new Map(db.panels.map((p) => [p.key, p]));
        db.panels = body.order.flatMap((k) =>
          by.has(k) ? [{ ...by.get(k), wide: body.wide.includes(k) }] : [],
        );
        return json(null, 204);
      },
    ],
    [
      "POST /home/panels/:key/:do",
      ([key, act]) => {
        for (const p of db.panels) if (p.key === key) p.hidden = act === "hide";
        return json(null, 204);
      },
    ],
    [
      "DELETE /home/weather/location",
      () => {
        for (const p of db.panels) if (p.key === "weather") p.hidden = true;
        return json(null, 204);
      },
    ],
    ["GET /ideas", () => json(db.ideas)],
    [
      "POST /ideas",
      (_, { body }) => {
        const idea = {
          id: id(),
          text: body.text,
          why: null,
          source: "user",
          status: "open",
          created_at: minutesAgo(0),
          closed_at: null,
          conversation_id: null,
        };
        db.ideas = [idea, ...db.ideas];
        return json(idea);
      },
    ],
    [
      "PATCH /ideas/:id",
      ([which], { body }) => {
        const gone = [...db.ideas, ...db.suggestions].find((i) => i.id === Number(which));
        db.ideas = db.ideas.filter((i) => i !== gone);
        db.suggestions = db.suggestions.filter((i) => i !== gone);
        return json({ ...gone, status: body.status });
      },
    ],
    ["GET /goals", () => json(goals())],
    ["GET /library", () => json({ items: [], folder: "~/Enzo", by_meaning: true })],
    ["GET /helpers", () => json({ helpers: [] })],
    ["GET /workflow-runs", () => json({ runs: [] })],
    ["GET /watches", () => json({ watches: [] })],

    // Scheduled tasks
    ["GET /scheduled", () => json({ scheduled: db.scheduled })],
    ["POST /scheduled/:id/pause", ([which]) => pause(which, "paused")],
    ["POST /scheduled/:id/resume", ([which]) => pause(which, "active")],
    [
      "DELETE /scheduled/:id",
      ([which]) => {
        db.scheduled = db.scheduled.filter((s) => s.id !== Number(which));
        return json(null, 204);
      },
    ],

    // Memories
    ["GET /memory", () => json({ memories: db.memories, file: "~/Enzo/Memory.md" })],
    ["GET /memory/name", () => json({ memory: null })],
    ["GET /memory/import", () => json({ prompt: IMPORT_PROMPT })],
    ["GET /memory/sensitive", () => json({ on: db.sensitive, words: "" })],
    [
      "PUT /memory/sensitive",
      (_, { body }) => {
        db.sensitive = body.on;
        return json({ on: body.on, words: "" });
      },
    ],
    [
      "PUT /memory/:id/quiet",
      ([which], { body }) => {
        const found = db.memories.find((m) => m.id === Number(which));
        found.quiet = body.quiet;
        return json({ ...found });
      },
    ],

    // Connections
    ["GET /connectors", () => json(db.connectors)],
    [
      "POST /connectors/sign-in",
      (_, { body }) => {
        const login = `preview-${id()}`;
        db.signingIn[login] = { name: body.name, at: Date.now() };
        return json({ login_id: login, url: `http://127.0.0.1:8787/connectors/sign-in/${login}` });
      },
    ],
    [
      "GET /connectors/sign-in/:login",
      ([login]) => {
        const { name, at } = db.signingIn[login];
        if (!still && Date.now() - at < 1400)
          return json({ status: "pending", message: null, preview: null });
        const tools = (OFFERS[name] ?? []).map(([n, title, changes]) => ({
          name: n,
          title,
          changes,
          on: true,
        }));
        if (tools.length === 0) return json({ status: "failed", message: NOT_HERE, preview: null });
        return json({
          status: "connected",
          message: null,
          preview: { name, label: LABELS[name], tools },
        });
      },
    ],
    [
      "POST /connectors",
      (_, { body }) => {
        if (!OFFERS[body.name]) return refuse();
        const added = {
          name: body.name,
          label: LABELS[body.name],
          transport: "http",
          where: body.url,
          has_key: false,
          sign_in: true,
          state: "working",
          detail: null,
          tools: OFFERS[body.name].map(([n, title, changes]) => ({
            name: n,
            title,
            changes,
            on: true,
          })),
        };
        db.connectors = [...db.connectors, added];
        return json(added);
      },
    ],
    [
      "POST /connectors/:name/sign-in",
      ([name]) => {
        const login = `preview-${id()}`;
        db.signingIn[login] = { name, at: Date.now() };
        return json({ login_id: login, url: `http://127.0.0.1:8787/connectors/sign-in/${login}` });
      },
    ],
    [
      "POST /connectors/:name/check",
      ([name]) => json(db.connectors.find((c) => c.name === name) ?? null),
    ],
    [
      "DELETE /connectors/:name",
      ([name]) => {
        db.connectors = db.connectors.filter((c) => c.name !== name);
        return json(null, 204);
      },
    ],
    [
      "GET /connections",
      () =>
        json([
          account("openai", ["chatgpt", "api_key"], {
            connected: true,
            method: "chatgpt",
            label: "alex@example.com",
            connected_at: minutesAgo(60 * 24 * 20),
            purpose: "Models that think and answer",
          }),
          account("google", ["google"], {
            connected: true,
            method: "google",
            label: "alex@example.com",
            connected_at: minutesAgo(60 * 24 * 20),
            purpose: "Gmail, Calendar and Drive",
          }),
          account("github", ["github"], { purpose: "Repositories, issues and pull requests" }),
        ]),
    ],
    [
      "POST /connections/:name/check",
      () => json({ ok: true, detail: "sample account, nothing was checked." }),
    ],
    ["GET /logins", () => json({ set_up: false, unlocked: false, logins: [] })],

    // The rest of Settings
    ["GET /auth/web-sessions", () => json([])],
    ["GET /phone", () => json({ on: false, server: "https://ntfy.sh", topic: null, subscribe: null })],
    ["GET /quiet", () => json({ start: "22:00", end: "07:30", days: [], feed_only: [], held: 0 })],
    ["GET /voice", () => json({ available: false, reason: NOT_HERE, account: null, model: null, per_minute_usd: null })],
    [
      "GET /usage",
      () =>
        json({
          zone: ZONE,
          days: 30,
          today: SPEND,
          week: SPEND,
          total: SPEND,
          by_enzo: SPEND,
          per_day: [],
          per_model: [],
          top_chats: [],
        }),
    ],
    [
      "GET /media",
      () =>
        json({
          spent_today_usd: 0,
          limit_usd: 5,
          limit_chosen: false,
          made_today: 0,
          unknown_costs_today: 0,
          makers: [],
          recent: [],
        }),
    ],
    [
      "GET /about",
      () =>
        json({
          text: "Short answers. Metric units.",
          seen: "sample",
          problem: null,
          location: "~/.config/enzo/about.md",
          limit: 4000,
        }),
    ],
    [
      "GET /persona",
      () =>
        json({
          name: "Enzo",
          preset: "friend",
          problem: null,
          presets: [{ id: "friend", label: "Friend", blurb: "Warm and direct." }],
          words: { text: "", seen: null, problem: null, location: "~/.config/enzo/persona.md", limit: 2000 },
          name_limit: 30,
        }),
    ],
    ["GET /projects", () => json([])],
    ["GET /playbooks", () => json({ folder: "~/.config/enzo/skills", playbooks: [] })],
    ["GET /files", () => json([])],

    // Chats
    ["POST /conversations/main", () => json({ id: MAIN })],
    ["GET /conversations/search", (_, { query }) => {
      const q = (query.get("q") ?? "").toLowerCase();
      const results = Object.entries(db.chats).flatMap(([key, c]) => {
        const line = c.messages
          .flatMap((m) => m.parts.map((p) => [m.role, p.text ?? ""]))
          .find(([, t]) => t.toLowerCase().includes(q));
        return line || c.title.toLowerCase().includes(q)
          ? [{ id: key, title: c.title, when: c.last, line: line ? `${line[0] === "user" ? "You" : "Enzo"}: ${line[1].slice(0, 120)}` : c.title }]
          : [];
      });
      return json({ results, by_meaning: true });
    }],
    ["GET /conversations/trash", () => json([])],
    [
      "GET /conversations",
      () =>
        json(
          Object.entries(db.chats)
            .filter(([, c]) => !c.temporary && (c.pinned || c.messages.length > 0))
            .map(chatRow)
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.last_active.localeCompare(a.last_active)),
        ),
    ],
    [
      "POST /conversations",
      (_, { body }) => {
        const key = `sample-${id()}`;
        db.chats[key] = {
          title: null,
          temporary: body?.temporary,
          last: minutesAgo(0),
          messages: [],
          approvals: [],
        };
        return json(conversation(key));
      },
    ],
    [
      "GET /conversations/:id",
      ([key]) => (db.chats[key] ? json(conversation(key)) : refuse("No such chat.", 404)),
    ],
    [
      "PATCH /conversations/:id",
      ([key], { body }) => {
        db.chats[key].title = body.title;
        return json(null, 204);
      },
    ],
    [
      "DELETE /conversations/:id",
      ([key]) => {
        if (key === MAIN) return refuse("This preview keeps the main chat.");
        delete db.chats[key];
        return json(null, 204);
      },
    ],
    [
      "PUT /conversations/:id/pin",
      ([key]) => {
        for (const [k, c] of Object.entries(db.chats)) c.pinned = k === key;
        return json(null, 204);
      },
    ],
    [
      "PUT /conversations/:id/keep",
      ([key]) => {
        db.chats[key].temporary = false;
        return json(null, 204);
      },
    ],
    ["PUT /conversations/:id/brain", () => json(null, 204)],
    ["GET /conversations/:id/messages", ([key]) => json(db.chats[key].messages)],
    ["GET /conversations/:id/usage", () => json({ total: USAGE, turns: [] })],
    ["GET /conversations/:id/context", () => json(null)],
    ["GET /conversations/:id/scheduled", ([key]) => json(key === MAIN && readingRuns() ? db.runs : [])],
    ["GET /conversations/:id/helpers", () => json([])],
    ["GET /conversations/:id/workflows", () => json([])],
    ["GET /conversations/:id/session-approvals", () => json([])],
    [
      "POST /conversations/:id/stop",
      ([key]) => {
        cancelled.add(key);
        return json({ stopped: true });
      },
    ],
    [
      "POST /conversations/:id/turns",
      ([key], { body, signal }) => {
        const c = db.chats[key];
        c.messages.push({ role: "user", parts: [{ type: "text", text: body.message }] });
        c.title ??= body.message.split("\n")[0].slice(0, 60);
        return answer(key, body.message.trim(), signal);
      },
    ],
    [
      "POST /conversations/:id/approvals/:approval",
      ([key, which], { body }) => {
        const c = db.chats[key];
        const card = c.approvals.find((a) => a.id === which);
        if (!card) return refuse("Answered already.", 409);
        c.approvals = c.approvals.filter((a) => a !== card);
        c.decided = { card, approved: body.approved };
        return json(null, 204);
      },
    ],
    [
      "POST /conversations/:id/resume",
      ([key], { signal }) => {
        const { card, approved } = db.chats[key].decided;
        const to = card.arguments.to.map((t) => t.split("@")[0]).join(", ");
        const name = to.charAt(0).toUpperCase() + to.slice(1);
        return approved
          ? stream(
              key,
              [[card.tool, card.summary]],
              `Sent to ${name}. Well, it would be: this is a sample, so no email went out.`,
              { signal },
            )
          : stream(key, [], "Okay, I didn't send it.", { signal });
      },
    ],
  ].map(([route, answerIt]) => {
    const [method, path] = route.split(" ");
    const match = new RegExp(`^${path.replace(/:\w+/g, "([^/]+)")}$`);
    return { method, match, answerIt };
  });

  async function answerRequest(input, init = {}) {
    const url = new URL(String(input), "http://preview.invalid");
    const path = url.pathname.replace(/^\/api/, "");
    const method = init.method ?? "GET";
    const body =
      typeof init.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    for (const { method: m, match, answerIt } of routes) {
      const found = m === method && match.exec(path);
      if (found)
        return answerIt(found.slice(1).map(decodeURIComponent), {
          body,
          query: url.searchParams,
          signal: init.signal,
        });
    }
    return refuse();
  }

  return answerRequest;
}
