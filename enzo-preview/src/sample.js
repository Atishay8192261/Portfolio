/**
 * Sample data for the preview. Everything here is made up: the people, the mail, the plans.
 * Dates are worked out from today, so the preview never looks stale.
 */

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, "0");

export const iso = (ms) => new Date(ms).toISOString();
export const minutesAgo = (n) => iso(Date.now() - n * 60_000);

/** The next `weekday` (0 is Sunday) at hour:minute, always at least a few hours away. */
export function next(weekday, hour, minute = 0) {
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  while (at.getDay() !== weekday || at.getTime() < Date.now() + 3 * 3_600_000)
    at.setDate(at.getDate() + 1);
  return at;
}
/** The next working day at hour:minute. */
export function nextWorkday(hour, minute = 0) {
  const at = new Date();
  at.setHours(hour, minute, 0, 0);
  while (at.getDay() === 0 || at.getDay() === 6 || at.getTime() < Date.now())
    at.setDate(at.getDate() + 1);
  return at;
}

/** "Fri 21 Nov 09:00", as Enzo's server writes a time. */
export function stamp(at) {
  const day = at.toLocaleDateString("en-GB", { weekday: "short" });
  const month = at.toLocaleDateString("en-GB", { month: "short" });
  return `${day} ${at.getDate()} ${month} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
/** "Fri 5 Dec", the front of the brief's headline. */
export const today = () => stamp(new Date()).replace(/ \d\d:\d\d$/, "");

export const MAIN = "sample-main";
export const REPORTS = "sample-reports";
export const KITCHEN = "sample-kitchen";
export const READING = "sample-reading";

const text = (t) => ({ type: "text", text: t });
const step = (id, name, label) => ({ type: "tool_call", id, name, label, latency_ms: 420 });
const result = (id) => ({ role: "tool", parts: [{ type: "tool_result", call_id: id, content: "ok" }] });

export const EMAIL = {
  to: ["sam@example.com"],
  subject: "Dinner on Friday",
  body: "Hi Sam,\n\nFriday at 7 works. I booked a table for two at Harbor Room.\n\nSee you then,\nAlex",
};

/** The email card, worded as Enzo's Gmail connector words it. */
export function emailApproval(id, args) {
  const lines = ["Sends now from your Gmail. An email cannot be taken back."];
  lines.push(`To: ${args.to.join(", ")}`);
  if (args.cc?.length) lines.push(`Cc: ${args.cc.join(", ")}`);
  lines.push(`Subject: ${args.subject}`, "", args.body);
  return {
    id,
    tool: "gmail_send_message",
    arguments: args,
    summary: `Gmail: send an email to ${args.to.join(", ")} (“${args.subject}”)`,
    detail: lines.join("\n"),
    privacy: [],
    session: null,
    always_asks: "sends something",
    login: null,
  };
}

/** A fresh copy of everything the sample Enzo knows. */
export function fresh() {
  const sunday = next(0, 17);
  const workday = nextWorkday(8);
  const monday = next(1, 9);
  const past = (n, h) => {
    const at = new Date(Date.now() - n * DAY);
    at.setHours(h, 0, 0, 0);
    return iso(at.getTime());
  };
  return {
    ids: 100,
    chats: {
      [MAIN]: {
        title: "Main chat",
        pinned: true,
        last: minutesAgo(1),
        messages: [
          { role: "user", parts: [text("Tell Sam Friday at 7 works. I booked Harbor Room.")] },
          {
            role: "assistant",
            parts: [step("s1", "gmail_search_threads", "Searching your email for “Sam dinner”")],
          },
          result("s1"),
          {
            role: "assistant",
            parts: [step("s2", "calendar_list_events", "Looking at your calendar")],
          },
          result("s2"),
          {
            role: "assistant",
            parts: [text("You're free on Friday evening. Here is the email to Sam.")],
          },
        ],
        approvals: [emailApproval("sample-email", EMAIL)],
      },
      [REPORTS]: {
        title: "Every weekday: read the release notes",
        last: minutesAgo(38),
        messages: [
          {
            role: "user",
            origin: "schedule",
            parts: [text("Read the release notes of the tools I use and tell me what matters.")],
          },
          {
            role: "assistant",
            parts: [step("r1", "web_search", "Searching the web for “PostgreSQL release notes”")],
          },
          result("r1"),
          {
            role: "assistant",
            parts: [
              text(
                "**One thing to do, two to know.**\n\n- **Update PostgreSQL.** The minor release fixes a crash you could hit.\n- Vite has a new major version. Nothing you use breaks.\n- No news from uv this week.",
              ),
            ],
          },
        ],
        approvals: [],
      },
      [KITCHEN]: {
        title: "Plan the kitchen shelves",
        last: past(2, 15),
        messages: [
          { role: "user", parts: [text("How many shelves fit on a 180 cm wall?")] },
          {
            role: "assistant",
            parts: [
              text("Two 80 cm shelves with a 20 cm gap. I saved the plan as **shelves.md**."),
            ],
          },
        ],
        approvals: [],
      },
      [READING]: {
        title: "Books for the train",
        last: past(4, 20),
        messages: [
          { role: "user", parts: [text("Pick three short books for a long train ride.")] },
          {
            role: "assistant",
            parts: [text("I'd start with the one you already own. Want the other two as a list?")],
          },
        ],
        approvals: [],
      },
    },
    scheduled: [
      {
        id: 1,
        kind: "brief",
        text: "Daily brief",
        next_at: iso(workday.getTime()),
        next: stamp(workday),
        schedule: "every weekday at 08:00",
        repeat: "weekdays",
        runs: 21,
        conversation_id: MAIN,
        chat_id: null,
      },
      {
        id: 2,
        kind: "task",
        text: "Read the release notes of the tools I use and tell me what matters",
        next_at: iso(monday.getTime()),
        next: stamp(monday),
        schedule: "every Monday at 09:00",
        repeat: "weekly",
        runs: 3,
        conversation_id: MAIN,
        chat_id: REPORTS,
      },
      {
        id: 3,
        kind: "reminder",
        text: "Call Mom",
        next_at: iso(sunday.getTime()),
        next: stamp(sunday),
        schedule: "every Sunday at 17:00",
        repeat: "weekly",
        runs: 6,
        conversation_id: MAIN,
        chat_id: null,
      },
    ].map((s) => ({ status: "active", timezone: ZONE, ends_on: null, stop_when: null, ...s })),
    runs: [
      ["task", 7, "reported", "One thing to do: update PostgreSQL. Two smaller notes."],
      ["task", 14, "quiet", "Nothing that matters to you this week."],
      ["task", 21, "reported", "uv has a faster resolver. Worth the update."],
    ].map(([kind, days, outcome, words]) => ({
      kind,
      task: "Read the release notes of the tools I use and tell me what matters",
      text: words,
      due_at: past(days, 9),
      delivered_at: past(days, 9),
      late: false,
      after: 0,
      outcome,
      due: "Mon 09:00",
      chat_id: REPORTS,
    })),
    memories: [
      ["Prefers aisle seats", "preference", null, "you said, in “Weekend trip”"],
      ["Vegetarian", "about", null, "you said, in “Dinner ideas”"],
      ["Likes short answers, with the point first", "preference", null, "you said, in “Main chat”"],
      ["Sister of Alex, birthday 14 March", "person", "Priya", "you said, in “Gift ideas”"],
      ["Runs on Tuesday and Thursday mornings", "fact", null, "noticed, in “Main chat”"],
    ].map(([t, kind, about, source], i) => ({
      id: i + 1,
      text: t,
      kind,
      about,
      said_by: source.startsWith("you") ? "user" : "inferred",
      happened_on: null,
      learned_at: past(10 + i * 3, 12),
      chat: null,
      conversation_id: null,
      source,
      quiet: false,
    })),
    sensitive: false,
    connectors: [
      {
        name: "linear",
        label: "Linear",
        transport: "http",
        where: "https://mcp.linear.app/mcp",
        has_key: false,
        sign_in: true,
        state: "working",
        detail: null,
        tools: [
          { name: "list_issues", title: "List issues", changes: false, on: true },
          { name: "get_issue", title: "Read an issue", changes: false, on: true },
          { name: "save_issue", title: "Create or change an issue", changes: true, on: true },
        ],
      },
    ],
    signingIn: {},
    ideas: [],
    suggestions: [
      {
        id: 1,
        text: "Save “file my expenses” as a playbook",
        why: null,
        source: "enzo",
        status: "open",
        created_at: past(1, 9),
        closed_at: null,
        conversation_id: null,
        kind: "pattern",
        ask: "file my expenses",
        routine: { weekday: "Friday", time: null },
        parts: [
          { text: "You ask me to ", strong: false },
          { text: "file your expenses", strong: true },
          { text: " on ", strong: false },
          { text: "Fridays", strong: true },
          { text: ".", strong: false },
        ],
        schedule_text: "Every Friday at 16:00: remind me to file my expenses",
      },
    ],
    happened: [
      {
        key: "task:2",
        kind: "task",
        outcome: "reported",
        task: "Read the release notes",
        text: "One thing to do: update PostgreSQL. Two smaller notes.",
        late: false,
        due: "Mon 09:00",
        at: minutesAgo(38),
        conversation_id: REPORTS,
        chat_title: "Release notes",
        chat_id: REPORTS,
        needs_you: false,
        card_open: false,
        new: false,
        running: false,
      },
    ],
    panels: panels(),
  };
}

function panels() {
  const base = {
    builtin: true,
    refreshed_at: minutesAgo(6),
    state: "on",
    reason: null,
    every: null,
    chat_id: null,
    refreshing: false,
    hidden: false,
    wide: false,
    items: null,
    asks: null,
  };
  return [
    {
      key: "calendar",
      title: "Calendar",
      icon: "calendar",
      blocks: [
        {
          type: "list",
          rows: [
            { title: "Design review", detail: "Room 2", value: "10:00" },
            { title: "Lunch with Priya", detail: "Harbor Room", value: "13:00" },
            { title: "Dentist", detail: "Bring the form", value: "16:30" },
          ],
        },
      ],
    },
    {
      key: "inbox",
      title: "Inbox",
      icon: "mail",
      count: "2",
      blocks: [
        {
          type: "list",
          rows: [
            { title: "Sam Reyes", detail: "Dinner on Friday?", value: "09:12" },
            { title: "City Library", detail: "Your book is ready", value: "08:40" },
          ],
        },
      ],
    },
    {
      key: "goals",
      title: "Goals",
      icon: "goals",
      blocks: [
        { type: "progress", label: "Run three times a week", value: 2, max: 3 },
        { type: "progress", label: "Read 12 books this year", value: 10, max: 12 },
      ],
    },
    {
      key: "automations",
      title: "Automations",
      icon: "clock",
      blocks: [],
      items: [],
    },
    {
      key: "weather",
      title: "Weather",
      icon: "weather",
      blocks: [
        { type: "summary", text: "Partly cloudy, **61°F** now." },
        {
          type: "tiles",
          tiles: [
            { value: "64°F", label: "High" },
            { value: "52°F", label: "Low" },
            { value: "10%", label: "Rain" },
          ],
        },
      ],
    },
    {
      key: "ideas",
      title: "Ideas",
      icon: "ideas",
      blocks: [],
    },
  ].map((p) => ({ ...base, ...p }));
}
