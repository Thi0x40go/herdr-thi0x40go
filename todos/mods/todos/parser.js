// Markdown parsing, serialization, and date/time helpers for Herdr Todos
import { exec, shared } from "herdr";

export const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => dayKey(new Date());
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const PARTS = { morning: "09:00", noon: "12:00", midday: "12:00", afternoon: "14:00", evening: "18:00", tonight: "20:00", eod: "17:00", midnight: "00:00" };

export const defOpts = () => {
  const o = shared("sidebar.options") ?? {};
  return { log: o.todoLog !== false, sync: o.todoSync === true };
};

export const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const plusDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const dayOf = (s) => DAYS.findIndex((x) => s.startsWith(x));
export const monthOf = (s) => (s.length >= 3 ? MONTHS.findIndex((x) => s.startsWith(x)) : -1);

export let FMT = { order: ["d", "m", "y"], sep: "/", h12: false };

export async function loadFormat() {
  const FORMAT_SH = `if [ "$(uname)" = Darwin ]; then
  loc=$(defaults read -g AppleLocale 2>/dev/null); loc=\${loc%%@*}
  LC_ALL="\${loc:-en_US}.UTF-8" locale -k d_fmt t_fmt 2>/dev/null
  [ "$(defaults read -g AppleICUForce24HourTime 2>/dev/null)" = 1 ] && echo 'clock="24h"'
  [ "$(defaults read -g AppleICUForce12HourTime 2>/dev/null)" = 1 ] && echo 'clock="12h"'
else
  locale -k d_fmt t_fmt 2>/dev/null
  c=$(gsettings get org.gnome.desktop.interface clock-format 2>/dev/null | tr -d "'")
  [ -n "$c" ] && echo "clock=\\"$c\\""
fi; true`;
  const r = await exec("sh", ["-c", FORMAT_SH]).catch(() => null);
  const kv = Object.fromEntries([...(r?.stdout ?? "").matchAll(/^(\w+)="(.*)"$/gm)].map((m) => [m[1], m[2]]));
  const d = (kv.d_fmt ?? "").replace(/%D/g, "%m/%d/%y").replace(/%F/g, "%Y-%m-%d");
  const at = { d: d.search(/%[de]/), m: d.search(/%m/), y: d.search(/%[yY]/) };
  if (at.d >= 0 && at.m >= 0 && at.y >= 0) FMT.order = Object.keys(at).sort((a, b) => at[a] - at[b]);
  FMT.sep = /%[a-zA-Z]([^%\s])/.exec(d)?.[1] ?? FMT.sep;
  FMT.h12 = kv.clock ? kv.clock === "12h" : /%[Ilpr]/.test(kv.t_fmt ?? "");
}

export function fmtDate(d, full = false) {
  const part = { d: full ? pad(d.getDate()) : String(d.getDate()), m: full ? pad(d.getMonth() + 1) : String(d.getMonth() + 1), y: String(d.getFullYear()) };
  return FMT.order.filter((k) => full || k !== "y").map((k) => part[k]).join(FMT.sep);
}

export function fmtTime(hm) {
  if (!FMT.h12 || !hm) return hm;
  const [h, m] = hm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ""}${h < 12 ? "am" : "pm"}`;
}

export function readDayMonth(word) {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(word);
  if (!m) return null;
  const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined;
  const order = FMT.order.filter((k) => k !== "y");
  return order[0] === "d" ? [+m[2], +m[1], y] : [+m[1], +m[2], y];
}

export function parseLine(text) {
  const due = /<!-- due: ([^>]*?) -->/.exec(text)?.[1] ?? null;
  const done = /<!-- done: ([^>]*?) -->/.exec(text)?.[1] ?? null;
  let meta = null;
  const metaM = /<!-- meta: (\{.*?\}) -->/.exec(text);
  if (metaM) {
    try { meta = JSON.parse(metaM[1]); } catch { meta = null; }
  }
  const clean = text.replace(/\s*<!--[^>]*-->/g, "").trim();
  let group = meta?.group ?? null;
  if (!group) {
    const cardM = /(?:^|\s)(?:#|\[)?(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)(?:\])?/i.exec(clean);
    if (cardM) group = `${cardM[1].toUpperCase()}-${cardM[2]}`;
  }
  if (!group) {
    const numM = /^(?:\[|\b)([0-9]{3,6})(?:\]|:|\b)/.exec(clean);
    if (numM) group = numM[1];
  }
  let priority = meta?.priority ?? null;
  if (priority) {
    const norm = String(priority).toLowerCase();
    if (norm === "p0" || norm === "urgent" || norm === "critical" || norm === "crit") priority = "Critical";
    else if (norm === "p1" || norm === "high") priority = "High";
    else if (norm === "p2" || norm === "medium" || norm === "med") priority = "Medium";
    else if (norm === "p3" || norm === "low") priority = "Low";
  }
  if (!priority) {
    const prioM = /(?:^|\s)!(critical|high|medium|med|low|urgent|crit|p0|p1|p2|p3)\b/i.exec(clean);
    if (prioM) {
      const p = prioM[1].toLowerCase();
      priority = (p === "p0" || p === "urgent" || p === "critical" || p === "crit") ? "Critical"
               : (p === "p1" || p === "high") ? "High"
               : (p === "p2" || p === "med" || p === "medium") ? "Medium"
               : "Low";
    }
  }

  let urls = [];
  if (meta?.urls) {
    if (Array.isArray(meta.urls)) urls = meta.urls.map((u) => (typeof u === "string" ? { name: "link", url: u } : u));
    else if (typeof meta.urls === "object") urls = Object.entries(meta.urls).map(([name, url]) => ({ name, url }));
  } else if (meta?.url) {
    urls = [{ name: "link", url: meta.url }];
  }
  const mdLinks = [...clean.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)];
  for (const m of mdLinks) {
    if (!urls.some((u) => u.url === m[2])) urls.push({ name: m[1], url: m[2] });
  }
  const rawLinks = [...clean.matchAll(/(?<!\()(https?:\/\/[^\s)]+)/g)];
  for (const m of rawLinks) {
    if (!urls.some((u) => u.url === m[1])) {
      const domain = m[1].replace(/^https?:\/\/(?:www\.)?/, "").split("/")[0];
      urls.push({ name: domain || "link", url: m[1] });
    }
  }

  const resMeta = meta ? { ...meta } : ((group || priority || urls.length) ? {} : null);
  if (resMeta) {
    if (group) resMeta.group = group;
    if (priority) resMeta.priority = priority;
    if (urls.length) resMeta.urls = urls;
  }

  return { text: clean, due, doneOn: done, group, priority, urls, meta: resMeta };
}

export function parse(raw) {
  let folder = null, log = null, sync = null;
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/m.exec(raw ?? "");
  if (fmMatch) {
    const fmLines = fmMatch[1].split("\n");
    for (const line of fmLines) {
      const [k, ...vParts] = line.split(":");
      if (!k || !vParts.length) continue;
      const v = vParts.join(":").trim().replace(/^["']|["']$/g, "");
      if (k.trim() === "folder") folder = v;
      if (k.trim() === "log") log = v;
      if (k.trim() === "sync") sync = v;
    }
  }
  folder ??= /^<!-- folder: (.*) -->$/m.exec(raw ?? "")?.[1] ?? null;
  log ??= /^<!-- log: (on|off) -->$/m.exec(raw ?? "")?.[1];
  sync ??= /^<!-- sync: (on|off) -->$/m.exec(raw ?? "")?.[1];
  const skipped = [...(raw ?? "").matchAll(/^<!-- skip: (.*) -->$/gm)].map((m) => m[1]);
  const d = defOpts();
  const opts = { log: log ? log === "on" : d.log, sync: sync ? sync === "on" : d.sync, set: { log: Boolean(log), sync: Boolean(sync) } };

  const lines = (raw ?? "").split("\n");
  const items = [];
  let cur = null;
  let inDesc = false;
  let descLines = [];
  let inFm = /^---\r?$/.test(lines[0]?.trim() ?? "");

  for (let li = 0; li < lines.length; li++) {
    const l = lines[li];
    if (inFm) {
      if (li > 0 && l.trim() === "---") inFm = false;
      continue;
    }
    if (inDesc) {
      if (/^\s*-->$/.test(l)) {
        inDesc = false;
        if (cur) cur.description = descLines.join("\n");
        descLines = [];
      } else {
        descLines.push(l.trim());
      }
      continue;
    }
    if (/^\s*<!--\s*desc:/.test(l)) {
      inDesc = true;
      descLines = [];
      continue;
    }
    const mTop = /^-\s*\[([ xX~-])\]\s*(.*)$/.exec(l);
    if (mTop) {
      cur = { done: mTop[1] === "x" || mTop[1] === "X", subtasks: [], description: "", ...parseLine(mTop[2]) };
      items.push(cur);
      continue;
    }
    const mSub = /^\s{2,}-\s*\[([ xX~-])\]\s*(.*)$/.exec(l);
    if (mSub && cur) {
      const parsedSub = parseLine(mSub[2]);
      cur.subtasks.push({ done: mSub[1] === "x" || mSub[1] === "X", text: parsedSub.text, doneOn: parsedSub.doneOn });
      continue;
    }
  }

  return { folder, items, skipped, opts };
}

export const line = (i) => {
  const parts = [];
  const metaStr = i.meta && Object.keys(i.meta).length ? ` <!-- meta: ${JSON.stringify(i.meta)} -->` : "";
  const dueStr = i.due ? ` <!-- due: ${i.due} -->` : "";
  const doneStr = i.done && i.doneOn ? ` <!-- done: ${i.doneOn} -->` : "";
  parts.push(`- [${i.done ? "x" : " "}] ${i.text.replace(/\n/g, " ")}${metaStr}${dueStr}${doneStr}`);
  if (i.description) {
    parts.push("  <!-- desc:");
    for (const dl of i.description.trim().split("\n")) parts.push(`  ${dl}`);
    parts.push("  -->");
  }
  if (i.subtasks?.length) {
    for (const s of i.subtasks) {
      const sDone = s.done && s.doneOn ? ` <!-- done: ${s.doneOn} -->` : "";
      parts.push(`  - [${s.done ? "x" : " "}] ${s.text.replace(/\n/g, " ")}${sDone}`);
    }
  }
  return parts.join("\n");
};

export const serialize = (folder, items, skipped = [], opts = {}) => `---
folder: ${folder}
log: ${opts.log ? "on" : "off"}
sync: ${opts.sync ? "on" : "off"}
---
${skipped.map((x) => `<!-- skip: ${x.replace(/-->/g, "")} -->\n`).join("")}${items.map(line).join("\n")}${items.length ? "\n" : ""}`;

export function fileItems(text) {
  const lines = text.split("\n");
  const boxes = lines.some((l) => /^\s*(?:[-*+]|\d+\.)\s+\[[ xX]\]/.test(l));
  const clean = (x) => x.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  return lines.map((l) => (boxes ? /^\s*(?:[-*+]|\d+\.)\s+\[ \]\s+(.+)$/.exec(l) : /^\s*(?:[-*+]|\d+\.)\s+(.+)$/.exec(l))?.[1])
    .filter((x) => x && !/^~~.*~~\s*$/.test(x.trim())).map(clean).filter((x) => x && x.length < 300).slice(0, 40);
}

export function dueWords(due) {
  const [day, at] = due.split(" ");
  const d = new Date(`${day}T00:00:00`), now = new Date();
  const diff = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  const words = diff === 0 ? "today" : diff === 1 ? "tomorrow" : diff === -1 ? "yesterday" : diff > 1 && diff < 7 ? DAYS[d.getDay()] : fmtDate(d);
  return at ? `${words} ${fmtTime(at)}` : words;
}

export function doneWords(on) {
  const [day, at] = on.split(" ");
  const d = new Date(`${day}T00:00:00`), now = new Date();
  const diff = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (diff === 0) return at ? fmtTime(at) : "today";
  const words = diff === -1 ? "yesterday" : diff < 0 && diff > -7 ? DAYS[d.getDay()] : fmtDate(d);
  return at ? `${words} ${fmtTime(at)}` : words;
}

export const overdue = (due) => (due.includes(" ") ? new Date(due.replace(" ", "T")) : new Date(`${due}T23:59:59`)) < new Date();
export const dueKey = (x) => (x.due ? x.due : "9999");

export function readTime(s, loose = false, pm = false) {
  let w = (s ?? "").toLowerCase().replace(/\s+/g, "").replace(/([ap])\.m\.?$/, "$1m");
  if (PARTS[w]) return PARTS[w];
  const oclock = /o'?clock$/.test(w);
  w = w.replace(/o'?clock$/, "");
  const m = /^(\d{1,2})(?:[:.](\d{2})|h(\d{2})?|(\d{2}))?([ap]m?)?$/.exec(w);
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] ?? m[3] ?? m[4] ?? 0);
  const bare = !m[2] && !m[4] && !w.includes("h") && !m[5];
  if (bare && !oclock && !loose && !(h >= 13 && h <= 23)) return null;
  if (m[5]) { if (h > 12 || h === 0) return null; if (h === 12) h = 0; if (m[5][0] === "p") h += 12; }
  else if (bare && h >= 1 && h < 12 && (pm || h <= 7)) h += 12;
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
}

export function ahead(mo, da, today) {
  const d = new Date(today.getFullYear(), mo, da);
  if (d.getMonth() !== mo) return null;
  if (d < today) d.setFullYear(d.getFullYear() + 1);
  return d;
}

export function readWhen(word, now = new Date()) {
  const w = word.toLowerCase(), today = startOf(now), dow = today.getDay();
  const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  let m;
  if (w === "today") return { d: today, at: null };
  if (w === "tonight") return { d: today, at: PARTS.tonight };
  if (["tomorrow", "tmr", "tmrw", "tom"].includes(w)) return { d: plusDays(today, 1), at: null };
  if (PARTS[w]) return { d: PARTS[w] <= hm ? plusDays(today, 1) : today, at: PARTS[w] };
  if (w === "weekend") return { d: plusDays(today, dow === 0 ? 0 : 6 - dow), at: null };
  if (w === "eow") return { d: plusDays(today, (5 - dow + 7) % 7), at: null };
  if (w === "nextweek") return { d: plusDays(today, (1 - dow + 7) % 7 || 7), at: null };
  if (w === "eom") return { d: new Date(today.getFullYear(), today.getMonth() + 1, 0), at: null };
  if (w === "nextmonth") return { d: new Date(today.getFullYear(), today.getMonth() + 1, 1), at: null };
  if ((m = /^next([a-z]{3,})$/.exec(w)) && dayOf(m[1]) >= 0) {
    const monday = plusDays(today, (1 - dow + 7) % 7 || 7);
    return { d: plusDays(monday, (dayOf(m[1]) + 6) % 7), at: null };
  }
  if (/^[a-z]{3,}$/.test(w) && dayOf(w) >= 0) return { d: plusDays(today, (dayOf(w) - dow + 7) % 7 || 7), at: null };
  if ((m = /^in(\d+)(m|min|mins|h|hr|hrs|d|w|wk|mo)$/.exec(w))) {
    const n = +m[1], u = m[2];
    if (/^(m|min|mins|h|hr|hrs)$/.test(u)) {
      const t = new Date(now.getTime() + n * (u.startsWith("h") ? 3600000 : 60000));
      return { d: startOf(t), at: `${pad(t.getHours())}:${pad(t.getMinutes())}` };
    }
    if (u === "mo") { const d = new Date(today); d.setMonth(d.getMonth() + n); return { d, at: null }; }
    return { d: plusDays(today, n * (u === "d" ? 1 : 7)), at: null };
  }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(w))) return { d: new Date(+m[1], +m[2] - 1, +m[3]), at: null };
  const dm = readDayMonth(w);
  if (dm) { const [mo, da, y] = dm; const d = y ? new Date(y, mo - 1, da) : ahead(mo - 1, da, today); return d ? { d, at: null } : null; }
  if ((m = /^(\d{1,2})([a-z]{3,})$/.exec(w) ?? /^([a-z]{3,})(\d{1,2})$/.exec(w))) {
    const [da, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const d = monthOf(mon) >= 0 ? ahead(monthOf(mon), da, today) : null;
    return d ? { d, at: null } : null;
  }
  const at = readTime(w);
  if (at) return { d: at <= hm ? plusDays(today, 1) : today, at };
  return null;
}

export function normWhen(s) {
  const w = s.toLowerCase().replace(/\s+/g, "");
  const m = /^in(\d+|an?|one)(minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mo)$/.exec(w);
  if (m) {
    const u = m[2].startsWith("mo") ? "mo" : m[2] === "m" || m[2].startsWith("mi") ? "m" : m[2][0];
    return `in${/^\d+$/.test(m[1]) ? m[1] : "1"}${u}`;
  }
  return { endofweek: "eow", endofmonth: "eom", endofday: "eod", thisweekend: "weekend", thisweek: "eow", thismonth: "eom" }[w] ?? w.replace(/^this(?=[a-z]{3,}$)/, "");
}

export function takeDue(text) {
  const head = /(?:^|\s)@(?=\S)/.exec(text);
  if (!head) return { text, due: null };
  const from = head.index + head[0].length;
  const words = [...text.slice(from).matchAll(/\S+/g)].slice(0, 9).map((x) => ({ w: x[0], end: from + x.index + x[0].length }));
  const lw = (i) => words[i]?.w.toLowerCase() ?? "";
  const timeAt = (i, loose = false, pm = false) => {
    if (lw(i) === "at") { i++; loose = true; }
    if (/^[ap]\.?m\.?$/.test(lw(i + 1))) { const t = readTime(`${lw(i)}${lw(i + 1)}`); if (t) return [t, i + 1]; }
    const t = readTime(lw(i), loose, pm);
    return t ? [t, i] : null;
  };
  const dayAt = (i) => {
    if (lw(i) === "on") i++;
    for (let k = Math.min(4, words.length - i); k >= 1; k--) {
      const when = readWhen(normWhen(words.slice(i, i + k).map((x) => x.w).join(" ")));
      if (when) return [when, i + k - 1];
    }
    return null;
  };
  let when, end;
  const t0 = lw(0) === "tonight" ? null : timeAt(0);
  if (t0) {
    const d = dayAt(t0[1] + 1);
    if (d && !d[0].at) [when, end] = [{ d: d[0].d, at: t0[0] }, d[1]];
    else [when, end] = [readWhen(t0[0]), t0[1]];
  } else {
    const d = dayAt(0);
    if (!d) return { text, due: null };
    [when, end] = [{ ...d[0] }, d[1]];
    const t = timeAt(end + 1, true, (when.at ?? "") >= "12:00");
    if (t) [when.at, end] = [t[0], t[1]];
  }
  const rest = (text.slice(0, head.index) + " " + text.slice(words[end].end)).replace(/\s+/g, " ").trim();
  return { text: rest, due: when.at ? `${dayKey(when.d)} ${when.at}` : dayKey(when.d) };
}

export const PHRASES = ["today", "tonight", "tomorrow", "morning", "noon", "afternoon", "evening", "end of day", "this weekend", "end of week", "next week",
  "next mon", "next tue", "next wed", "next thu", "next fri", "next sat", "next sun", "end of month", "next month",
  "in 30 minutes", "in 1 hour", "in 2 hours", "in 3 hours", "in 1 day", "in 2 days", "in 3 days", "in 1 week", "in 2 weeks", "in 1 month"];

export const TIMES = () => { const out = []; for (let h = 7; h <= 22; h++) for (const m of [0, 30]) out.push(FMT.h12 ? fmtTime(`${pad(h)}:${pad(m)}`) : `${h}:${pad(m)}`); return out; };

export function suggest(value, projects) {
  const last = /(\S*)$/.exec(value)[1];
  const lower = last.toLowerCase();
  const now = new Date();
  const dayHint = (d) => `${DAYS[d.getDay()][0].toUpperCase()}${DAYS[d.getDay()].slice(1)} ${fmtDate(d)}`;
  const timeList = (want) => {
    const ampm = /^(\d{1,2})(a|p)/i.exec(want);
    if (ampm) return [`${ampm[1]}${ampm[2].toLowerCase()}m`, `${ampm[1]}:30${ampm[2].toLowerCase()}m`];
    return TIMES().filter((x) => !want || x.startsWith(want) || pad(+x.split(":")[0]) === want.padStart(2, "0").slice(0, 2) && x.startsWith(String(+want)));
  };
  if (lower.startsWith("#")) {
    const want = lower.slice(1);
    return projects.filter((p) => !want || p.key.toLowerCase().startsWith(want) || p.name.toLowerCase().startsWith(want)).slice(0, 7)
      .map((p) => ({ insert: `#${p.key}`, label: p.name, hint: p.key !== p.name ? p.key : "", color: p.color }));
  }
  const hintOf = (word) => {
    const r = readWhen(word, now);
    if (!r) return null;
    const diff = Math.round((r.d - startOf(now)) / 86400000);
    return `${diff === 0 ? "today" : diff === 1 ? "tomorrow" : dayHint(r.d)}${r.at ? ` ${fmtTime(r.at)}` : ""}`;
  };
  const ph = /(?:^|\s)@([a-z]+(?:\s+[a-z0-9]*){1,3})$/i.exec(value);
  if (ph && !lower.startsWith("@")) {
    const typed = ph[1].toLowerCase().replace(/\s+/g, " "), n = /^in (\d+) ?[a-z]*$/.exec(typed)?.[1];
    const list = n ? ["minutes", "hours", "days", "weeks", "months"].map((u) => `in ${n} ${+n === 1 ? u.slice(0, -1) : u}`) : PHRASES;
    const got = list.filter((p) => p.startsWith(typed) && p !== typed).map((p) => ({ p, hint: hintOf(normWhen(p)) })).filter((x) => x.hint).slice(0, 7)
      .map(({ p, hint }) => ({ insert: p.slice(typed.length - last.length), label: p, hint }));
    if (got.length) return got;
  }
  if (lower.startsWith("@")) {
    const want = lower.slice(1), out = [];
    const offer = (words) => words.filter((w) => w.startsWith(want)).map((w) => ({ w, hint: hintOf(w) })).filter((x) => x.hint).slice(0, 7)
      .map(({ w, hint }) => ({ insert: `@${w}`, label: w, hint }));
    if (/^\d/.test(want)) {
      if (/[/.-]/.test(want) && !/^\d{1,2}:/.test(want)) {
        for (let k = 0; k < 400 && out.length < 7; k++) { const d = plusDays(now, k); const md = fmtDate(d); if (md.startsWith(want.replace(/[/.-]/g, FMT.sep)) && !out.some((x) => x.label === md)) out.push({ insert: `@${md}`, label: md, hint: dayHint(d) }); }
        return out;
      }
      const dm = /^(\d{1,2})([a-z]*)$/.exec(want);
      if (dm && dm[2]) return offer(MONTHS.map((x) => `${dm[1]}${x}`));
      const mins = (x) => { const t = readTime(x); return t ? +t.slice(0, 2) * 60 + +t.slice(3) : 0; };
      const nowMin = now.getHours() * 60 + now.getMinutes();
      return timeList(want).slice(0, 7).map((x) => ({ insert: `@${x}`, label: x, hint: mins(x) <= nowMin ? "tomorrow" : "today" }));
    }
    if (/^in\d*[a-z]*$/.test(want) && want.startsWith("i")) {
      const n = /^in(\d+)/.exec(want)?.[1];
      const matchWord = (word, label) => offer([word]).map((x) => ({ ...x, label }));
      if (n) {
        const u = want.slice(2 + n.length);
        if (!u || "minutes".startsWith(u) || "mins".startsWith(u)) return matchWord(`in${n}m`, `in ${n} minute${+n === 1 ? "" : "s"}`);
        if ("hours".startsWith(u) || "hrs".startsWith(u)) return matchWord(`in${n}h`, `in ${n} hour${+n === 1 ? "" : "s"}`);
        if ("days".startsWith(u)) return matchWord(`in${n}d`, `in ${n} day${+n === 1 ? "" : "s"}`);
        if ("weeks".startsWith(u) || "wks".startsWith(u)) return matchWord(`in${n}w`, `in ${n} week${+n === 1 ? "" : "s"}`);
        if ("months".startsWith(u)) return matchWord(`in${n}mo`, `in ${n} month${+n === 1 ? "" : "s"}`);
      }
      return ["minute", "hour", "day", "week", "month"].map((u) => matchWord(`in1${u === "month" ? "mo" : u[0]}`, `in 1 ${u}`)[0]).filter(Boolean);
    }
    return offer(PHRASES.map(normWhen));
  }
  return [];
}
