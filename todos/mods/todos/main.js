// To-dos across every project, shared with agents: the right panel's "To-do" (a
// child of the panel-body stack; over9k-tabs has its button).
// Each project's list is ~/.local/share/over9k/todos/<slug>.md (DATA_DIR; as todo.sh,
// $XDG_DATA_HOME/over9k/todos when that's set): a
// "<!-- folder: … -->" line, then "- [ ] text" / "- [x] text" lines, with
// "<!-- due: 2026-11-04 15:00 -->" (or a date alone) and "<!-- done: 2026-11-03 -->"
// after the text. The `todo` command (todo.sh) reads and writes the same files,
// so what an agent adds shows here at once (watchFolder), and back.
// In a space on another computer, the project you're in is that computer's: its
// list, TODO.md and new agents are there (read every 5s; HERE, loadThere).
// Shown: today's date; a chip per project with open to-dos (its colour, as the
// sidebar's: a hash of its folder's name) and "All"; one list, the project
// you're in first, then by due time; each to-do with its project and when it's
// due (red once past); "Done today". Adding: to the project you're in, or
// "#name" for another; "@today" / "@fri" / "@nextweek" / "@in2h" / "@12nov" / "@4/11"
// (day and month in the computer's order; every form is listed above readWhen), with a time
// ("@14:30", "@fri 9am") or not. A circle ticks; double-click edits; × deletes.
// Ticked ones from before today stay in the file (`todo clear` removes them).
// A project's own TODO.md (read only for suggestions, "From TODO.md") gets
// its line crossed out when that to-do is ticked here or by `todo done`
// (todo-cross.py, next to this file; needs python3, else nothing is crossed out),
// and back in when unticked.
// Optional: shared "projects.names" / "projects.pinned" / "projects.auto" (the
// over9k sidebar writes them) add renamed and listed projects to "#" matches.
// The agent button by an open to-do or a TODO.md suggestion (on hover) lists the
// installed agents; one picked starts in that project's space (opened if it
// isn't) on that one to-do only, told to tick it with `todo done "<text>"` when
// it's finished. A suggestion goes on the list first.
// Two tabs: All (your pinned projects, the sidebar's list, and the project
// you're in) and the project you're in (following you as you move).
// On the project tab, Shift, Cmd/Meta or Ctrl + click picks to-dos (Shift:
// every one from the last picked); a bar then marks them done, sends them to
// an agent or deletes them together.
// Log and Sync are per project: the header's two tags switch them for the
// project you're in (hover names it). A project with neither
// switch set follows Options › To-do (shared "sidebar.options": todoLog,
// todoSync), as `todo` does (its todo-defaults file).

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { agentTask } from "./agent-name.js";
import { theme, exec, home, appHome, spaces, focused, shared, readTextFile, writeTextFile, watchFolder, knownAgents, run, notify, panes, hc, agents, setShared, openOverlay } from "herdr";
import { MARK, hue, prioCol, normalizeCard, parseCards, cardsMatch, getTaskCard } from "./cards.js";
import { pad, dayKey, today, loadFormat, fmtDate, fmtTime, readDayMonth, parseLine, parse, line, serialize, fileItems, dueWords, doneWords, overdue, dueKey, takeDue, suggest } from "./parser.js";
import { renderMarkdownBlock } from "./components/markdown.js";
import { renderCreateModal } from "./components/create-modal.js";
import { renderCardFilterModal } from "./components/filter-modal.js";
import { renderDetailModal } from "./components/detail-modal.js";

// Python 3 runs as "python3", else "python" (as on Windows): found once.
let PY = null;
const python = (args) => (PY ??= exec("python3", ["-c", "1"]).then((r) => (r?.code === 0 ? "python3" : "python"), () => "python"))
  .then((p) => exec(p, args));

// Where the lists live: the same folder todo.sh uses. Resolved once at start
// (dataDir), from $XDG_DATA_HOME when the user's environment sets it.
const DATA_DIR = ".local/share/herdr/todos"; // under home
const XDG_DIR = 'printf %s "${XDG_DATA_HOME:+$XDG_DATA_HOME/herdr/todos}"';
let dataDir = null;
const DIR = () => dataDir ?? `${home()}/${DATA_DIR}`;
// Crosses a to-do out of (or back into) a project's own TODO.md.
const CROSS = () => `${appHome()}/mods/todos/todo-cross.py`;
// The project you're in when its space is on another computer: its list, its
// TODO.md and its agents are that computer's (findHere sets it).
const HERE = { folder: null, machine: null };
let TodosInstance = null;
const mOfCache = new Map();
const mOf = (folder) => {
  if (!folder) return null;
  const clean = folder.replace(/\/+$/, "");
  if (mOfCache.has(clean)) return mOfCache.get(clean);

  let res = null;
  if (HERE.folder && HERE.folder.replace(/\/+$/, "") === clean && HERE.machine) {
    res = HERE.machine;
  } else {
    const spList = typeof spaces === "function" ? spaces() : [];
    const sp = spList?.find((s) => (s.folder ?? "").replace(/\/+$/, "") === clean && s.machine);
    if (sp?.machine) {
      res = sp.machine;
    } else {
      const lists = TodosInstance?.lists;
      if (lists) {
        for (const k in lists) {
          const l = lists[k];
          if (l?.machine && (l.folder ?? "").replace(/\/+$/, "") === clean) {
            res = l.machine;
            break;
          }
        }
      }
    }
  }
  mOfCache.set(clean, res);
  return res;
};
const onM = (m) => (m ? { on: m } : {});
// A list there is keyed "@<machine>:<slug>"; this computer's by its slug alone.
const keyOf = (folder, m = null) => {
  if (!folder) return "";
  if (folder.startsWith("@")) return folder;
  const machine = m ?? mOf(folder);
  return machine ? `@${machine}:${slugOf(folder)}` : slugOf(folder);
};
const machineOf = (key) => (key && key.startsWith("@") ? key.slice(1, key.indexOf(":")) : null);
// There, the list is read and written with sh (todo.sh's folder): a write only
// when the file still holds what was read ($3; $4 set: it was there), else 3.
const THERE_DIR = 'd="${XDG_DATA_HOME:-$HOME/.local/share}/herdr/todos"';
const THERE_READ = `${THERE_DIR}; cat "$d/$1.md" 2>/dev/null`;
const REMOTE_READ_ALL = `d="\${XDG_DATA_HOME:-\$HOME/.local/share}/herdr/todos"
[ -d "\$d" ] || exit 0
for f in "\$d"/*.md; do
  [ -f "\$f" ] || continue
  name=\$(basename "\$f")
  echo "---HERDR_TODO_FILE:\$name---"
  cat "\$f"
  echo ""
  echo "---HERDR_TODO_END---"
done`;
const THERE_WRITE = `${THERE_DIR}; f="$d/$1.md"; mkdir -p "$d" || exit 1
if [ -e "$f" ]; then [ "$(cat "$f")" = "$(printf %s "$3")" ] || exit 3; elif [ -n "$4" ]; then exit 3; fi
printf %s "$2" > "$f.tmp" && mv "$f.tmp" "$f"`;
// todo-cross.py on the computer the folder is on (there: its text, run with -c).
let crossText = null;
const cross = async (folder, ...args) => {
  const m = mOf(folder);
  if (!m) return python(["-I", CROSS(), folder, ...args]).catch(() => null);
  crossText ??= await readTextFile(CROSS()).catch(() => null);
  if (!crossText) return null;
  return exec("python3", ["-I", "-c", crossText, folder, ...args], onM(m)).catch(() => null);
};
// Sync on: what's added, edited or deleted here goes into the project's TODO.md too.
const toFile = (folder, ...args) => (SYNCED.has(folder) ? cross(folder, ...args) : null);
// Each project's switches, kept in its list file ("<!-- log: off -->",
// "<!-- sync: on -->"; `todo log|sync on|off` writes the same): Log, whether
// agents add what's asked for (on unless off); Sync, whether the project's
// TODO.md follows what's added, edited or deleted here (off unless on).
const SYNCED = new Set(); // folders with Sync on
const slugOf = (folder) => folder.replace(/\/+$/, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ITEM = /^- \[( |x)\] (.*)$/;
// A click that picks rather than acts, as in the over9k sidebar.
// Log and Sync for a project that never set them: Options › To-do.
const defOpts = () => { const o = shared("sidebar.options") ?? {}; return { log: o.todoLog !== false, sync: o.todoSync === true }; };
const multi = (e) => Boolean(e?.modifiers && (e.modifiers.shift || e.modifiers.platform || e.modifiers.control));
const stamp = () => `${today()} ${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export default class Todos extends View {
  init(_props, cx) {
    TodosInstance = this;
    cx.spawn(async (cx) => { await loadFormat(); cx.notify(); });
    this.lists = {}; // slug -> { folder, items, raw }
    this.here = null;
    this.hereFrom = null;
    // The tabs: "all" (your pinned projects, and the one you're in) or "here"
    // (only the project you're in, following you). this.filter is worked out
    // from it on each render: here's slug, or null for All.
    try { this.mode = localStorage.getItem("todos.mode") === "all" ? "all" : "here"; } catch { this.mode = "here"; }
    this.filter = null;
    this.editing = null; // { slug, i }
    this.hover = null;
    this.input = InputState.new({ placeholder: "Add a to-do (#project @when)" });
    this.typed = "";
    this.sugAt = 0;
    this.sugOff = null; // the text Esc hid suggestions for
    this.input.on("change", (_e, cx) => { this.typed = this.input.value(); this.sugAt = 0; cx.notify(); });
    this.input.on("submit", (_e, cx) => { if (this.sugs?.length) this.accept(cx); else this.add(this.input.value(), cx); });
    this.editInput = InputState.new({});
    this.editInput.on("submit", (_e, cx) => this.saveEdit(cx));
    this.editInput.on("blur", (_e, cx) => this.saveEdit(cx));
    cx.spawn(async (cx) => {
      dataDir = (await exec("sh", ["-c", XDG_DIR]).catch(() => null))?.stdout.trim() || null;
      await exec("mkdir", ["-p", DIR()]).catch(() => null);
      await this.load(cx);
      for (;;) {
        await watchFolder(DIR()).catch(() => cx.sleep(5000));
        await this.load(cx);
      }
    });
    this.currentSpaceId = null;
    cx.timer.every(1000, (cx) => this.findHere(cx));
    // Lists on remote computers: poll every 5s.
    cx.timer.every(5000, (cx) => {
      if (this._syncingRemotes) return;
      this._syncingRemotes = true;
      cx.spawn(async (cx2) => {
        try {
          await this.loadRemoteLists(cx2);
        } finally {
          this._syncingRemotes = false;
        }
      });
    });
    cx.timer.every(60000, (cx) => { this.checkRule(cx); cx.notify(); }); // "today", overdue, TODO.md re-read, the rule
    this.ruleOk = true; // agents have the to-do rule (CLAUDE.md); off: a hint offers to set it up
    this.checkRule(cx);
    this.startFor = null; // the to-do whose agent choices show
    this.agentChoices = [];
    cx.spawn(async (cx) => { this.agentChoices = (await knownAgents().catch(() => [])).filter((a) => a.installed); cx.notify(); });
    this.sel = new Map(); // "slug:i" -> its text (a pick whose text moved is dropped)
    this.anchor = null; // the last one picked, for Shift
    this.fromFile = {}; // folder -> { file, items }
    this.fileAt = {}; // folder -> when it was last read (ms)
    this.fileStale = {}; // folder -> its list changed since TODO.md was read
    this.expanded = new Set();
    this.groupFilter = null;
    this.queueItems = [];
    cx.spawn(async (cx) => { await this.loadQueue(cx); });
    cx.timer.every(10000, (cx) => this.loadQueue(cx));
    cx.timer.every(20000, (cx) => this.runQueueCron(cx));
    this.subFor = null;
    this.subInput = InputState.new({ placeholder: "Add a subtask..." });
    this.subInput.on("submit", (_e, cx) => this.saveSub(cx));
    this.subInput.on("blur", (_e, cx) => { if (this.subFor) { const k = this.subFor; this.subFor = null; this.closeAction(k, cx); } });

    this.createPrio = null;
    this.createGroup = "";
    this.showDrawer = false;
    this.pendingUrls = [];
    this.pendingSubs = [];
    this.descInput = InputState.new({ placeholder: "Markdown description / specs..." });
    this.groupInput = InputState.new({ placeholder: "CARD-XXXX" });
    this.urlNameInput = InputState.new({ placeholder: "Label (MR, Card)" });
    this.urlLinkInput = InputState.new({ placeholder: "https://..." });
    this.subDraftInput = InputState.new({ placeholder: "Subtask title..." });
    this.linkFor = null;
    this.linkNameInput = InputState.new({ placeholder: "Label" });
    this.linkUrlInput = InputState.new({ placeholder: "https://..." });
    this.tagFor = null;
    this.tagInput = InputState.new({ placeholder: "tag..." });
    this.descFor = null;
    this.taskDescInput = InputState.new({ placeholder: "Description markdown..." });

    // Modal de Detalhes Completo
    this.detailTask = null; // { slug, i }
    this.modalTitleInput = InputState.new({ placeholder: "Task title..." });
    this.modalDescInput = InputState.new({ placeholder: "Markdown description / specs..." });
    this.modalEditingTitle = false;
    this.modalEditingDesc = false;
    this.modalDescTextarea = TextareaState.new({
      value: "",
      placeholder: "Add markdown description, specs, or acceptance criteria...",
      rows: 10
    });
    this.modalGroupInput = InputState.new({ placeholder: "CARD-XXXX..." });
    this.modalRepoInput = InputState.new({ placeholder: "Nome do repositório ou caminho..." });
    this.modalSubInput = InputState.new({ placeholder: "Adicionar subtarefa..." });
    this.modalTagInput = InputState.new({ placeholder: "Adicionar tag..." });
    this.modalLinkNameInput = InputState.new({ placeholder: "Rótulo (MR, PRD...)" });
    this.modalLinkUrlInput = InputState.new({ placeholder: "https://..." });
    this.modalDeleteArmed = false;

    this.modalTitleInput.on("submit", (_e, cx) => this.saveModalTitle(cx));
    this.modalDescInput.on("submit", (_e, cx) => this.saveModalDesc(cx));
    this.modalGroupInput.on("submit", (_e, cx) => this.saveModalGroup(cx));
    this.modalRepoInput.on("submit", (_e, cx) => this.saveModalRepo(cx));
    this.modalSubInput.on("submit", (_e, cx) => this.saveModalSub(cx));
    this.modalTagInput.on("submit", (_e, cx) => this.saveModalTag(cx));

    // Modal de Criar Tarefa Completo
    this.showCreateModal = false;
    this.createTitleInput = InputState.new({ placeholder: "O que precisa ser feito?" });
    this.createProjectInput = InputState.new({ placeholder: "Nome do projeto..." });
    this.createGroupInput = InputState.new({ placeholder: "CARD-XXXX (opcional)" });
    this.createGroupDropdownOpen = false;
    this.createDescTextarea = TextareaState.new({
      value: "",
      placeholder: "Escreva especificações, detalhes, logs ou notas em Markdown...",
      rows: 8
    });
    this.createPrioSelected = null;
    this.createInitialSubs = [];
    this.createSubInput = InputState.new({ placeholder: "Adicionar subtarefa inicial..." });

    this.createTitleInput.on("submit", (_e, cx) => this.submitCreateModal(cx));
    this.createGroupInput.on("change", (_e, cx) => {
      this.createGroupDropdownOpen = true;
      cx.notify();
    });
    this.createGroupInput.on("focus", (_e, cx) => {
      this.createGroupDropdownOpen = true;
      cx.notify();
    });
    this.createGroupInput.on("submit", (_e, cx) => {
      this.createGroupDropdownOpen = false;
      this.submitCreateModal(cx);
    });
    this.createSubInput.on("submit", (_e, cx) => {
      const val = this.createSubInput.value().trim();
      if (val) {
        this.createInitialSubs.push(val);
        this.createSubInput.set_value("");
        cx.notify();
      }
    });
    this.modalLinkUrlInput.on("submit", (_e, cx) => this.saveModalLink(cx));

    // Filtro e Visualização Customizada de Cards
    this.customCardFilter = null; // null = segue os cards do Space ativo; Array de cards = filtro customizado
    this.showCardFilterModal = false;
    this.modalCardFilter = "";
    this.modalCardSearchInput = InputState.new({ placeholder: "Buscar por nome do card, projeto ou space..." });
    this.modalCardSearchInput.on("change", (_e, cx) => {
      this.modalCardFilter = this.modalCardSearchInput.value().trim().toLowerCase().replace(/^#/, "");
      cx.notify();
    });
    this.modalSelectedCards = new Set();
    this.deleteCardArmed = null;
  }

  getAllProjectCards() {
    const sc = shared("spaces.cards") ?? {};
    const spList = spaces() ?? [];
    const activeSpace = spList.find((s) => s.active);

    // Mapeamento de Card -> Space
    const cardToSpace = new Map();
    if (sc.spaces) {
      for (const [sId, cardVal] of Object.entries(sc.spaces)) {
        if (!cardVal || cardVal === "none") continue;
        const sObj = spList.find((s) => s.id === sId || s.id.split("/").pop() === sId || (s.machine && `${s.machine}/${sId}` === s.id));
        const sName = sObj?.name || sId;
        const isCurrent = activeSpace?.id === sId || activeSpace?.id?.split("/").pop() === sId;
        const cList = parseCards(cardVal);
        for (const c of cList) {
          cardToSpace.set(c, { id: sId, name: sName, isCurrent });
        }
      }
    }
    if (sc.folders) {
      for (const [fPath, cardVal] of Object.entries(sc.folders)) {
        if (!cardVal || cardVal === "none") continue;
        const sObj = spList.find((s) => (s.folder ?? "").replace(/\/+$/, "") === fPath.replace(/\/+$/, ""));
        const sName = sObj?.name || fPath.split("/").pop();
        const isCurrent = activeSpace && (activeSpace.folder ?? "").replace(/\/+$/, "") === fPath.replace(/\/+$/, "");
        const cList = parseCards(cardVal);
        for (const c of cList) {
          if (!cardToSpace.has(c)) {
            cardToSpace.set(c, { id: sObj?.id || fPath, name: sName, isCurrent });
          }
        }
      }
    }

    // Coleta todas as tarefas de todas as listas
    const allItems = Object.values(this.lists).flatMap((l) => l.items ?? []);
    const cardStats = new Map();

    const registerCard = (c, isDone) => {
      const norm = normalizeCard(c);
      if (!norm) return;
      let stat = cardStats.get(norm);
      if (!stat) {
        stat = { name: norm, open: 0, done: 0, space: cardToSpace.get(norm) || null };
        cardStats.set(norm, stat);
      }
      if (isDone) stat.done += 1;
      else stat.open += 1;
    };

    for (const item of allItems) {
      if (item.group) registerCard(item.group, item.done);
      const inText = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(item.text);
      if (inText) registerCard(`${inText[1]}-${inText[2]}`, item.done);
    }

    // Também garante que os cards explicitamente cadastrados no spaces.cards apareçam
    for (const [c, sInfo] of cardToSpace.entries()) {
      if (!cardStats.has(c)) {
        cardStats.set(c, { name: c, open: 0, done: 0, space: sInfo });
      } else {
        cardStats.get(c).space = sInfo;
      }
    }

    return [...cardStats.values()].sort((a, b) => {
      const aCur = a.space?.isCurrent ? 1 : 0;
      const bCur = b.space?.isCurrent ? 1 : 0;
      if (aCur !== bCur) return bCur - aCur;

      const aHasSp = a.space ? 1 : 0;
      const bHasSp = b.space ? 1 : 0;
      if (aHasSp !== bHasSp) return bHasSp - aHasSp;

      if (b.open !== a.open) return b.open - a.open;
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
  }

  openCardFilterModal(cx) {
    this.showCardFilterModal = true;
    this.modalCardFilter = "";
    this.modalCardSearchInput.set_value("");
    this.modalCardSearchInput.focus();

    const activeSpace = spaces().find((s) => s.active);
    const sc = shared("spaces.cards") ?? {};
    const detectCard = (name) => {
      if (!name) return "";
      const m = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(name);
      return m ? `${m[1].toUpperCase()}-${m[2]}` : "";
    };
    const rawActiveId = activeSpace?.id ? activeSpace.id.split("/").pop() : null;
    const explicit = sc.spaces?.[activeSpace?.id] || (rawActiveId ? sc.spaces?.[rawActiveId] : null);
    const spaceLinkedCards = parseCards(explicit && explicit !== "none" ? explicit : (detectCard(activeSpace?.name) || ""));

    const initial = this.customCardFilter !== null ? this.customCardFilter : spaceLinkedCards;
    this.modalSelectedCards = new Set(initial);
    cx.notify();
  }

  closeCardFilterModal(cx) {
    this.showCardFilterModal = false;
    cx.notify();
  }

  applyCardFilterModal(cx) {
    const selected = [...this.modalSelectedCards];
    if (selected.length === 0) {
      this.customCardFilter = null;
    } else {
      this.customCardFilter = selected;
    }
    this.showCardFilterModal = false;
    cx.notify();
  }

  resetCardFilterToSpace(cx) {
    this.customCardFilter = null;
    this.showCardFilterModal = false;
    cx.notify();
  }

  deleteUnusedCard(cardName, cx) {
    const norm = normalizeCard(cardName);
    if (!norm) return;

    // 1. Remove de spaces.cards (memória e disco)
    const sc = shared("spaces.cards") ?? { spaces: {}, folders: {} };
    const updatedSc = {
      spaces: { ...(sc.spaces ?? {}) },
      folders: { ...(sc.folders ?? {}) },
    };

    const stripFromMap = (map) => {
      for (const [key, val] of Object.entries(map)) {
        if (!val || val === "none") continue;
        const list = parseCards(val).filter((c) => c !== norm);
        map[key] = list.length > 0 ? list.join(", ") : "none";
      }
    };

    stripFromMap(updatedSc.spaces);
    stripFromMap(updatedSc.folders);
    setShared("spaces.cards", updatedSc);

    cx.spawn(async (_cx) => {
      try {
        const jsonStr = JSON.stringify(updatedSc, null, 2);
        await exec("python3", [
          "-c",
          "import sys, os; p = os.path.expanduser('~/.local/share/herdr/spaces-cards.json'); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w', encoding='utf-8').write(sys.argv[1])",
          jsonStr,
        ]);
        for (const m of (typeof machines === "function" ? machines().map((x) => x.name).filter(Boolean) : [])) {
          await exec("python3", [
            "-c",
            "import sys, os; p = os.path.expanduser('~/.local/share/herdr/spaces-cards.json'); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w', encoding='utf-8').write(sys.argv[1])",
            jsonStr,
          ], onM(m)).catch(() => null);
        }
      } catch (e) {
        console.error("Failed to persist spaces-cards.json:", e);
      }
    });

    // 2. Remove tag do grupo de tarefas concluídas/antigas em this.lists
    const processedFolders = new Set();
    for (const [slug, l] of Object.entries(this.lists)) {
      if (processedFolders.has(l.folder)) continue;
      const hasCard = l.items?.some((it) => normalizeCard(it.group) === norm);
      if (hasCard) {
        processedFolders.add(l.folder);
        this.change(slug, (items) => {
          return items.map((it) => {
            if (normalizeCard(it.group) === norm) {
              return { ...it, group: null };
            }
            return it;
          });
        }, cx);
      }
    }

    // 3. Atualiza estado da seleção e filtros
    this.modalSelectedCards.delete(norm);
    if (this.customCardFilter) {
      this.customCardFilter = this.customCardFilter.filter((c) => c !== norm);
      if (this.customCardFilter.length === 0) this.customCardFilter = null;
    }
    this.deleteCardArmed = null;
    cx.notify();
  }

  cyclePrio(cx) {
    const seq = [null, "Critical", "High", "Medium", "Low"];
    const idx = seq.indexOf(this.createPrio);
    this.createPrio = seq[(idx + 1) % seq.length];
    cx.notify();
  }

  addPendingUrl(cx) {
    const url = this.urlLinkInput.value().trim();
    if (!url) return;
    const name = this.urlNameInput.value().trim() || "link";
    this.pendingUrls.push({ name, url });
    this.urlLinkInput.set_value("");
    this.urlNameInput.set_value("");
    cx.notify();
  }

  removePendingUrl(idx, cx) {
    this.pendingUrls = this.pendingUrls.filter((_, i) => i !== idx);
    cx.notify();
  }

  addPendingSub(cx) {
    const text = this.subDraftInput.value().trim();
    if (!text) return;
    this.pendingSubs.push(text);
    this.subDraftInput.set_value("");
    cx.notify();
  }

  removePendingSub(idx, cx) {
    this.pendingSubs = this.pendingSubs.filter((_, i) => i !== idx);
    cx.notify();
  }

  closeAction(key, cx) {
    if (key) {
      const [slug, iStr] = key.split(":");
      const idx = Number(iStr);
      const it = this.lists[slug]?.items?.[idx];
      const hasDetails = Boolean(it?.subtasks?.length || it?.description || it?.urls?.length || it?.tags?.length);
      if (!hasDetails) {
        this.expanded.delete(key);
      }
    }
    cx.notify();
  }

  saveTaskLink(cx) {
    const k = this.linkFor;
    const url = this.linkUrlInput.value().trim();
    if (!k || !url) { this.linkFor = null; return this.closeAction(k, cx); }
    const name = this.linkNameInput.value().trim() || "link";
    const [slug, iStr] = k.split(":");
    const idx = Number(iStr);
    this.linkUrlInput.set_value("");
    this.linkNameInput.set_value("");
    this.linkFor = null;
    this.change(slug, (items) => items.map((it, j) => {
      if (j === idx) {
        const urls = [...(it.urls ?? []), { name, url }];
        const meta = { ...(it.meta ?? {}), urls };
        return { ...it, urls, meta };
      }
      return it;
    }), cx);
  }

  cycleTaskPrio(key, cx) {
    const [slug, iStr] = key.split(":");
    const idx = Number(iStr);
    const seq = [null, "Critical", "High", "Medium", "Low"];
    this.change(slug, (items) => items.map((it, j) => {
      if (j === idx) {
        let cur = it.priority ?? null;
        if (cur === "P0") cur = "Critical";
        else if (cur === "P1") cur = "High";
        else if (cur === "P2") cur = "Medium";
        else if (cur === "P3") cur = "Low";
        const curIdx = seq.indexOf(cur);
        const next = seq[(curIdx + 1) % seq.length];
        const meta = { ...(it.meta ?? {}), priority: next };
        return { ...it, priority: next, meta };
      }
      return it;
    }), cx);
  }

  saveTaskTag(cx) {
    const k = this.tagFor;
    const tag = this.tagInput.value().trim().replace(/^#/, "");
    if (!k || !tag) { this.tagFor = null; return this.closeAction(k, cx); }
    const [slug, iStr] = k.split(":");
    const idx = Number(iStr);
    this.tagInput.set_value("");
    this.tagFor = null;
    this.change(slug, (items) => items.map((it, j) => {
      if (j === idx) {
        const tags = [...(it.tags ?? []).filter((t) => t !== tag), tag];
        const meta = { ...(it.meta ?? {}), tags };
        return { ...it, tags, meta };
      }
      return it;
    }), cx);
  }

  removeTaskTag(key, tag, cx) {
    const [slug, iStr] = key.split(":");
    const idx = Number(iStr);
    this.change(slug, (items) => items.map((it, j) => {
      if (j === idx) {
        const tags = (it.tags ?? []).filter((t) => t !== tag);
        const meta = { ...(it.meta ?? {}), tags };
        if (!tags.length && !it.description && !it.urls?.length && !it.subtasks?.length) {
          this.expanded.delete(key);
        }
        return { ...it, tags, meta };
      }
      return it;
    }), cx);
  }

  saveTaskDesc(cx) {
    const k = this.descFor;
    if (!k) return;
    const desc = this.taskDescInput.value().trim();
    const [slug, iStr] = k.split(":");
    const idx = Number(iStr);
    this.descFor = null;
    this.change(slug, (items) => items.map((it, j) => (j === idx ? { ...it, description: desc } : it)), cx);
  }

  toggleExpand(key, cx) {
    if (this.expanded.has(key)) this.expanded.delete(key);
    else this.expanded.add(key);
    cx.notify();
  }

  saveSub(cx) {
    const k = this.subFor;
    const text = this.subInput.value().trim();
    if (!k || !text) { this.subFor = null; return this.closeAction(k, cx); }
    const [slug, iStr] = k.split(":");
    const idx = Number(iStr);
    this.subInput.set_value("");
    this.subFor = null;
    this.change(slug, (items) => items.map((it, j) => {
      if (j === idx) {
        const subtasks = [...(it.subtasks ?? []), { done: false, text, doneOn: null }];
        return { ...it, subtasks };
      }
      return it;
    }), cx);
  }

  async load(cx) {
    const r = await exec("ls", ["-1", DIR()]).catch(() => null);
    const lists = {};
    for (const f of (r?.stdout ?? "").split("\n").filter((x) => x.endsWith(".md"))) {
      const raw = await readTextFile(`${DIR()}/${f}`).catch(() => null);
      if (raw == null) continue;
      const { folder, items, skipped, opts } = parse(raw);
      if (folder) lists[f.slice(0, -3)] = { folder, items, skipped, opts, raw };
    }
    // A list that changed: its TODO.md is read again before suggesting from it
    // (an agent's edit reaches TODO.md a moment after the list).
    for (const [slug, l] of Object.entries(lists)) if (this.lists?.[slug]?.raw !== l.raw) { this.fileAt[l.folder] = 0; this.fileStale[l.folder] = true; }
    for (const [k, l] of Object.entries(this.lists ?? {})) if (l.machine) lists[k] = l;
    this.lists = lists;
    SYNCED.clear();
    for (const l of Object.values(lists)) if (l.opts?.sync) SYNCED.add(l.folder);
    await this.loadRemoteLists(cx);
    cx.notify();
  }

  async loadRemoteLists(cx) {
    if (this._syncingRemotes) return;
    this._syncingRemotes = true;
    try {
      const remotes = [...new Set([
      ...(typeof machines === "function" ? machines().map((m) => m.name).filter(Boolean) : []),
      ...(typeof spaces === "function" ? spaces().map((s) => s.machine).filter(Boolean) : []),
      ...(HERE.machine ? [HERE.machine] : []),
    ])];
    if (!remotes.length) return;

    let changed = false;
    for (const m of remotes) {
      const res = await exec("sh", ["-c", REMOTE_READ_ALL], onM(m)).catch(() => null);
      if (res?.code !== 0 || !res?.stdout) continue;
      const parts = res.stdout.split("---HERDR_TODO_FILE:");
      for (const part of parts) {
        if (!part.trim()) continue;
        const endHeader = part.indexOf("---");
        if (endHeader === -1) continue;
        const fileName = part.slice(0, endHeader).trim();
        if (!fileName.endsWith(".md")) continue;
        const slug = fileName.slice(0, -3);
        const endContent = part.indexOf("---HERDR_TODO_END---", endHeader + 3);
        const raw = (endContent !== -1 ? part.slice(endHeader + 3, endContent) : part.slice(endHeader + 3)).replace(/^\r?\n/, "");
        const key = `@${m}:${slug}`;
        if (this.lists[key]?.raw === raw) continue;
        const p = parse(raw);
        if (p?.folder) {
          const listObj = { ...p, raw, machine: m, slug };
          this.lists[key] = listObj;
          if (!this.lists[slug]) {
            this.lists[slug] = listObj;
          }
          if (p.opts?.sync) SYNCED.add(p.folder); else SYNCED.delete(p.folder);
          changed = true;
        }
      }
    }
    if (changed) cx.notify();
    } finally {
      this._syncingRemotes = false;
    }
  }

  // The list of the project you're in, when that's on another computer
  async loadThere(cx) {
    const m = HERE.machine, folder = HERE.folder, key = m && keyOf(folder);
    const raw = m ? (await exec("sh", ["-c", THERE_READ, "sh", slugOf(folder)], onM(m)).catch(() => null))?.stdout || null : null;
    if (m !== HERE.machine || folder !== HERE.folder) return; // moved on meanwhile
    const was = key && this.lists[key];
    if (!key || raw === (was?.raw ?? null)) return cx.notify();
    const p = raw && parse(raw);
    if (p?.folder) {
      const listObj = { ...p, raw, machine: m, slug: slugOf(folder) };
      this.lists[key] = listObj;
      if (!this.lists[slugOf(folder)]) this.lists[slugOf(folder)] = listObj;
      this.fileAt[p.folder] = 0; this.fileStale[p.folder] = true;
      if (p.opts?.sync) SYNCED.add(p.folder); else SYNCED.delete(p.folder);
    } else {
      delete this.lists[key];
    }
    await this.loadRemoteLists(cx);
    cx.notify();
  }

  // The project you're in: the focused terminal's folder (else the shown
  // space's), as a repo's main checkout (worktrees share it), as `todo` decides.
  // A project's Log or Sync switch (its list file is made if there's none).
  setOpt(folder, key, on, cx) {
    const slug = keyOf(folder), l = this.lists[slug];
    cx.spawn(async (cx) => this.write(slug, folder, l?.items ?? [], cx, l?.skipped ?? [], { ...(l?.opts ?? defOpts()), [key]: on, set: { ...(l?.opts?.set ?? {}), [key]: true } }));
  }

  // Whether agents know about the lists: the rule in Claude Code's CLAUDE.md.
  checkRule(cx) {
    readTextFile(`${home()}/.claude/CLAUDE.md`).then((text) => {
      const ok = (text ?? "").includes("<!-- herdr:todo -->") || (text ?? "").includes("<!-- over9k:todo -->");
      if (ok !== this.ruleOk) { this.ruleOk = ok; cx.notify(); }
    }).catch(() => { if (this.ruleOk) { this.ruleOk = false; cx.notify(); } });
  }

  // Sets agents up: the rule, the `todo` command and Claude Code's hook
  // (setup.sh: this mod's own copy, else Over9k Options').
  setUpAgents(cx) {
    const mods = `${appHome().replace(/\\/g, "/")}/mods`;
    cx.spawn(async (cx) => {
      let r = await exec("sh", [`${mods}/todos/setup.sh`, "todo", "on", mods]).catch(() => null);
      if (r?.code === 127 || r == null || /No such file|can't open/i.test(r?.stderr ?? "")) r = await exec("sh", [`${mods}/over9k-options/setup.sh`, "todo", "on", mods]).catch(() => null);
      notify(r?.code === 0
        ? { title: "Agents can use the to-do lists", body: "New agents get the rule and the todo command (~/.local/bin).", level: "info" }
        : { title: "Couldn't set up agents", body: (r?.stderr ?? "").trim() || "Needs sh (Git Bash on Windows).", level: "warning" });
      this.checkRule(cx);
    });
  }

  findHere(cx) {
    const f = focused(), s = spaces().find((x) => x.active);
    if (f?.agent || (f?.terminal && agents().some((a) => a.address === f.terminal))) this.lastAgent = f.agent ?? f.terminal;

    // Detect space switch: automatically select linked card (starred group)
    const spaceId = s?.id ?? null;
    if (spaceId !== this.currentSpaceId) {
      this.currentSpaceId = spaceId;
      const sc = shared("spaces.cards") ?? {};
      const detectCard = (name) => {
        if (!name) return null;
        const m = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(name);
        return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
      };
      const rawId = spaceId ? spaceId.split("/").pop() : null;
      const explicit = sc.spaces?.[spaceId] || (rawId ? sc.spaces?.[rawId] : null);
      const linked = (explicit && explicit !== "none" ? explicit : null) || detectCard(s?.name) || null;
      this.groupFilter = linked || null;
      cx.notify();
    }

    // A space on another computer: the project is worked out there, and its home
    // (printed second) counts as no project, as home does here.
    const m = s?.machine ?? null;
    const from = (f?.cwd || s?.folder || (m ? "" : home())).replace(/\/+$/, "");
    if (`${m}|${from}` === this.hereFrom) return;
    this.hereFrom = `${m}|${from}`;
    cx.spawn(async (cx) => {
      const r = from ? await exec("sh", ["-c", 'c=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null); case "$c" in */.git) echo "${c%/.git}" ;; *) git -C "$1" rev-parse --show-toplevel 2>/dev/null || echo "$1" ;; esac; printf "%s\\n" "$HOME"', "sh", from], onM(m)).catch(() => null) : null;
      if (this.hereFrom !== `${m}|${from}`) return; // moved on meanwhile
      const [top, theirHome] = (r?.stdout ?? "").split("\n");
      let here = (top?.trim() || from).replace(/\/+$/, "") || null;
      if (m && (!here || here === (theirHome ?? "").trim().replace(/\/+$/, ""))) here = null;
      if (here === this.here && m === HERE.machine) return;
      this.here = here;
      HERE.folder = m ? here : null;
      HERE.machine = m && here ? m : null;
      await this.loadThere(cx);
      cx.notify();
    });
  }

  name(folder) {
    if (folder === home()) return "~";
    return (shared("projects.names") ?? {})[folder] || folder.split("/").pop();
  }
  color(folder, t) {
    return folder === home() ? t.muted : hue(folder.split("/").pop());
  }

  async write(slug, folder, items, cx, skipped = this.lists[slug]?.skipped ?? [], opts = this.lists[slug]?.opts ?? defOpts()) {
    const path = `${DIR()}/${slug}.md`, old = this.lists[slug]?.raw ?? null;
    const text = serialize(folder, items, skipped, opts);
    const m = machineOf(slug) || this.lists[slug]?.machine || mOf(folder);
    if (m) {
      const realSlug = slug.startsWith("@") ? slug.slice(slug.indexOf(":") + 1) : slugOf(folder);
      const r = await exec("sh", ["-c", THERE_WRITE, "sh", realSlug, text, old ?? "", old != null ? "1" : ""], onM(m)).catch(() => null);
      if (r?.code !== 0) return this.loadThere(cx); // changed there meanwhile: show theirs
      const key = `@${m}:${realSlug}`;
      const listObj = { folder, items, skipped, opts, raw: text, machine: m, slug: realSlug };
      this.lists[key] = listObj;
      this.lists[realSlug] = listObj;
      this.lists[slug] = listObj;
      if (opts.sync) SYNCED.add(folder); else SYNCED.delete(folder);
      return cx.notify();
    }
    try {
      await writeTextFile(path, text, old);
      this.lists[slug] = { folder, items, skipped, opts, raw: text };
      if (opts.sync) SYNCED.add(folder); else SYNCED.delete(folder);
    } catch {
      await this.load(cx); // an agent changed it meanwhile: show theirs
    }
    cx.notify();
  }

  // "#name" picks the project (a listed one with to-dos, a space's, or a
  // known project's name), else the one you're in.
  projectFor(tag) {
    const want = tag.toLowerCase();
    const known = [...Object.values(this.lists).map((l) => l.folder), ...(typeof spaces === "function" ? spaces().map((s) => (s.folder ?? "").replace(/\/+$/, "")) : []),
      ...Object.keys(shared("projects.names") ?? {}), ...(shared("projects.pinned") ?? []), ...(shared("projects.auto") ?? [])].filter(Boolean);
    const match = (f) => [this.name(f), f.split("/").pop()].map((x) => x.toLowerCase());
    return known.find((f) => match(f).includes(want)) ?? known.find((f) => match(f).some((x) => x.startsWith(want))) ?? null;
  }

  // The project's TODO.md items (read once per folder, again every 15s).
  readFile(folder, cx) {
    if (!folder || Date.now() - (this.fileAt[folder] ?? 0) < 15000) return;
    this.fileAt[folder] = Date.now();
    this.fromFile[folder] ??= { file: null, items: [] };
    cx.spawn(async (cx) => {
      const r = await exec("sh", ["-c", TODO_FILE, "sh", folder], onM(mOf(folder))).catch(() => null);
      const out = r?.stdout ?? "", nl = out.indexOf("\n");
      const next = nl > 0 ? { file: out.slice(0, nl), items: fileItems(out.slice(nl + 1)) } : { file: null, items: [] };
      const was = this.fileStale[folder];
      this.fileStale[folder] = false;
      if (was || JSON.stringify(next) !== JSON.stringify(this.fromFile[folder])) { this.fromFile[folder] = next; cx.notify(); }
    });
  }

  // TODO.md items not on the list (open, done or hidden): the suggestions.
  suggested(folder) {
    const f = this.fromFile[folder];
    if (!f?.items.length || this.fileStale[folder]) return { file: f?.file, items: [] };
    const l = this.lists[keyOf(folder)];
    const have = new Set([...(l?.items ?? []).map((x) => x.text.toLowerCase()), ...(l?.skipped ?? []).map((x) => x.toLowerCase())]);
    return { file: f.file, items: f.items.filter((x) => !have.has(x.toLowerCase())) };
  }

  take(folder, texts, cx) {
    const slug = keyOf(folder), l = this.lists[slug];
    cx.spawn(async (cx) => this.write(slug, folder, [...(l?.items ?? []), ...texts.map((text) => ({ done: false, text, due: null, doneOn: null }))], cx));
  }

  // All, or only the project you're in (kept for next time); picks are dropped.
  setMode(mode) {
    this.mode = mode;
    try { localStorage.setItem("todos.mode", mode); } catch {}
    this.unpick();
  }

  // A TODO.md suggestion's ×: the line goes from TODO.md itself (gone from here at once).
  dropFromFile(folder, text, cx) {
    const f = this.fromFile[folder];
    if (f) this.fromFile[folder] = { ...f, items: f.items.filter((x) => x !== text) };
    cross(folder, "rm", text);
    this.fileAt[folder] = 0;
    cx.notify();
  }

  skip(folder, text, cx) {
    const slug = keyOf(folder), l = this.lists[slug];
    cx.spawn(async (cx) => this.write(slug, folder, l?.items ?? [], cx, [...(l?.skipped ?? []), text]));
  }

  // A TODO.md suggestion straight to an agent: on the list first, then started.
  startFromFile(a, folder, text, cx, running = null) {
    this.take(folder, [text], cx);
    if (running) this.sendTo(running, { text, folder, due: null });
    else this.startAgent(a, { text, folder, due: null });
  }

  // What an agent is told for to-do `x` (or several).
  taskFor(x) {
    const xs = [x].flat(), when = (y) => (y.due ? ` (due ${dueWords(y.due)})` : "");
    const tick = (y) => `\`todo done "${y.text.replace(/"/g, '\\"')}"\``;
    if (xs.length === 1) return `Work on this one to-do from the project's list, and only this one: ${xs[0].text}${when(xs[0])}\n\nWhen it's finished, tick it: ${tick(xs[0])}.`;
    return `Work on these to-dos from the project's list, and only these:\n\n${xs.map((y, i) => `${i + 1}. ${y.text}${when(y)}`).join("\n")}\n\nTick each one once it's finished: ${xs.map(tick).join(", ")}.`;
  }

  // The picked to-dos as they are now (by their text: an agent may have moved them).
  picked() {
    return [...this.sel].map(([key, text]) => {
      const [slug, i] = [key.slice(0, key.lastIndexOf(":")), +key.slice(key.lastIndexOf(":") + 1)], l = this.lists[slug];
      const x = l?.items[i];
      return x && x.text === text ? { ...x, slug, i, folder: l.folder } : null;
    }).filter(Boolean);
  }

  // Shift+click picks every to-do from the last picked one to this one (as
  // shown); Cmd/Meta or Ctrl+click adds or drops one.
  pick(x, e, cx) {
    const key = `${x.slug}:${x.i}`, order = this.visible ?? [];
    const from = order.findIndex((y) => `${y.slug}:${y.i}` === this.anchor), to = order.findIndex((y) => `${y.slug}:${y.i}` === key);
    if (e?.modifiers?.shift && from >= 0 && to >= 0) {
      if (!(e.modifiers.platform || e.modifiers.control)) this.sel.clear();
      order.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((y) => this.sel.set(`${y.slug}:${y.i}`, y.text));
    } else {
      this.sel.has(key) ? this.sel.delete(key) : this.sel.set(key, x.text);
      this.anchor = key;
    }
    if (!this.sel.size && this.startFor === "sel") this.startFor = null;
    cx.notify();
  }
  unpick() { this.sel.clear(); this.anchor = null; if (this.startFor === "sel") this.startFor = null; this.pickOpen = false; }

  // Ticks the picked ones (or unticks them, when they're all ticked already).
  tickPicked(cx) {
    const xs = this.picked(), on = xs.some((x) => !x.done);
    for (const slug of new Set(xs.map((x) => x.slug))) {
      const at = new Set(xs.filter((x) => x.slug === slug).map((x) => x.i));
      this.change(slug, (items) => items.map((y, j) => (at.has(j) && y.done !== on ? { ...y, done: on, doneOn: on ? stamp() : null } : y)), cx);
    }
    for (const x of xs) if (x.done !== on) { cross(x.folder, on ? "done" : "undo", x.text); this.fileAt[x.folder] = 0; }
    this.unpick();
  }

  deletePicked(cx) {
    const xs = this.picked();
    for (const slug of new Set(xs.map((x) => x.slug))) {
      const at = new Set(xs.filter((x) => x.slug === slug).map((x) => x.i));
      this.change(slug, (items) => items.filter((_, j) => !at.has(j)), cx);
    }
    for (const x of xs) toFile(x.folder, "rm", x.text);
    this.unpick();
  }

  // Agents already running in a project (their pane's folder in it), the one
  // you were last in first.
  runningIn(folder) {
    if (!folder) return [];
    const ps = panes();
    return agents().filter((a) => {
      const c = (ps.find((p) => p.terminal === a.address)?.cwd ?? "").replace(/\/+$/, "");
      return c === folder || c.startsWith(folder + "/");
    }).sort((a, b) => (b.address === this.lastAgent) - (a.address === this.lastAgent));
  }

  // What the sidebar calls an agent: a name given to its tab, else its
  // conversation's (agent-name.js, as over9k), else the program.
  agentName(a) {
    const p = panes().find((x) => x.terminal === a.address);
    const tab = spaces().flatMap((s) => s.tabs ?? []).find((t) => t.id === p?.tab);
    const named = tab && !/^(\d+|tb?[0-9a-z]+)$/.test(tab.name) && tab.name !== a.program?.name ? tab.name : "";
    return named || agentTask(a, p?.cwd) || a.tab_name || a.program?.name || "Agent";
  }

  // To-do `x` to agent `a` that's already running: into its conversation, shown.
  sendTo(a, x) {
    this.startFor = null;
    const xs = [x].flat();
    hc(["send", a.address, this.taskFor(xs)]).catch(() => null);
    run("pane.focus", { terminal: a.address });
    notify({ title: `Sent to ${a.tab_name || a.program?.name || "the agent"}`, body: xs.map((y) => y.text).join("\n"), level: "info" });
  }

  // Starts agent `a` on to-do `x` in its project's space (made if needed).
  // Several to-dos (all of one project): one agent on them all.
  startAgent(a, x) {
    this.startFor = null;
    const xs = [x].flat(), folder = xs[0].folder, task = this.taskFor(xs);
    const first = xs.length > 1 ? `${xs.length} to-dos` : xs[0].text;
    const name = first.length > 28 ? `${first.slice(0, 27)}\u2026` : first;
    const m = mOf(folder);
    const there = spaces().find((s) => (s.machine ?? null) === m && (s.folder ?? "").replace(/\/+$/, "") === folder);
    if (there) run("tab.new", { space: there.id, name, folder, argv: a.run, task });
    else run("space.new", { name: this.name(folder), folder, tab: name, argv: a.run, task, machine: m ?? "" });
    if (there && !there.active) run("space.select", { id: there.id });
    notify({ title: `${a.name} is on it`, body: xs.map((y) => y.text).join("\n"), level: "info" });
  }

  // The picked open to-dos to agents: one already running (when they're all
  // one project's), or a new one per project.
  sendPicked(a, target) {
    const xs = this.picked().filter((x) => !x.done);
    if (!xs.length) return;
    if (target) this.sendTo(target, xs);
    else for (const f of new Set(xs.map((x) => x.folder))) this.startAgent(a, xs.filter((x) => x.folder === f));
    this.unpick();
  }

  // Projects to offer after "#": ones with to-dos, open spaces, listed projects.
  projectChoices(t) {
    if (this._cachedProjectChoices && this._cachedProjectChoicesTheme === t && (Date.now() - (this._cachedProjectChoicesTime || 0) < 500)) {
      return this._cachedProjectChoices;
    }
    const currentSpaces = typeof spaces === "function" ? spaces() : [];
    const pinned = shared("projects.pinned") ?? [];
    const auto = shared("projects.auto") ?? [];
    const names = shared("projects.names") ?? {};
    const h = home();

    const rawFolders = new Set();
    for (const l of Object.values(this.lists)) {
      if (l.folder && l.folder !== h) rawFolders.add(l.folder.replace(/\/+$/, ""));
    }
    for (const s of currentSpaces) {
      if (s.folder && s.folder !== h) rawFolders.add(s.folder.replace(/\/+$/, ""));
    }
    for (const p of pinned) {
      if (p && p !== h) rawFolders.add(p.replace(/\/+$/, ""));
    }
    for (const a of auto) {
      if (a && a !== h) rawFolders.add(a.replace(/\/+$/, ""));
    }

    const cleanHere = (this.here ?? "").replace(/\/+$/, "");

    // Precompute sort keys and metadata once per folder (O(N) instead of O(N log N))
    const decorated = [];
    for (const f of rawFolders) {
      const key = keyOf(f);
      const list = this.lists[key];
      const hasOpen = list?.items ? list.items.some((x) => !x.done) : false;
      const priority = f === cleanHere ? 0 : hasOpen ? 1 : 2;
      const name = names[f] || f.split("/").pop();
      const color = f === h ? t.muted : hue(f.split("/").pop());
      decorated.push({
        folder: f,
        key: f.split("/").pop(),
        name,
        color,
        priority,
      });
    }

    decorated.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));

    const result = decorated.map((d) => ({ key: d.key, name: d.name, color: d.color }));
    this._cachedProjectChoices = result;
    this._cachedProjectChoicesTheme = t;
    this._cachedProjectChoicesTime = Date.now();
    return result;
  }

  accept(cx) {
    const s = this.sugs?.[this.sugAt];
    if (!s) return;
    const value = this.input.value().replace(/\S*$/, "") + s.insert + " ";
    this.input.set_value(value);
    this.input.set_selected_range?.({ start: value.length, end: value.length });
    this.typed = value;
    this.sugAt = 0;
    cx.notify();
  }

  add(typed, cx) {
    let text = typed.trim();
    if (!text) return;
    let folder = this.filter ? this.lists[this.filter]?.folder ?? this.here : this.here;
    const tag = /(?:^|\s)#([\w.-]+)/.exec(text);
    if (tag) { const f = this.projectFor(tag[1]); if (f) { folder = f; text = (text.slice(0, tag.index) + text.slice(tag.index + tag[0].length)).replace(/\s+/g, " ").trim(); } }
    if (!folder) return;

    let priority = this.createPrio;
    const prioM = /(?:^|\s)!(critical|high|medium|med|low|urgent|crit|p0|p1|p2|p3)\b/i.exec(text);
    if (prioM) {
      const p = prioM[1].toLowerCase();
      priority = (p === "p0" || p === "urgent" || p === "critical" || p === "crit") ? "Critical"
               : (p === "p1" || p === "high") ? "High"
               : (p === "p2" || p === "med" || p === "medium") ? "Medium"
               : "Low";
      text = (text.slice(0, prioM.index) + text.slice(prioM.index + prioM[0].length)).replace(/\s+/g, " ").trim();
    }

    let group = (this.groupInput.value().trim() || this.createGroup?.trim() || null);
    if (!group) {
      const activeSpace = spaces().find((s) => s.active);
      const sc = shared("spaces.cards") ?? {};
      const detectCard = (name) => {
        if (!name) return null;
        const m = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(name);
        return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
      };
      const explicit = sc.spaces?.[activeSpace?.id];
      const linkedCard = (explicit && explicit !== "none" ? explicit : null) || detectCard(activeSpace?.name) || null;
      if (linkedCard) group = linkedCard;
    }
    const cardM = /(?:^|\s)(?:#|\[)?(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)(?:\])?/i.exec(text);
    if (cardM) {
      group = `${cardM[1].toUpperCase()}-${cardM[2]}`;
    }

    const { text: rest, due } = takeDue(text);
    if (!rest) return;
    const slug = keyOf(folder), l = this.lists[slug];
    this.input.set_value("");
    this.typed = "";

    const urls = [...(this.pendingUrls ?? [])];
    const subtasks = (this.pendingSubs ?? []).map((st) => ({ done: false, text: st, doneOn: null }));
    const description = this.descInput.value().trim();

    this.createPrio = null;
    this.createGroup = "";
    this.groupInput.set_value("");
    this.pendingUrls = [];
    this.pendingSubs = [];
    this.descInput.set_value("");
    this.showDrawer = false;

    const meta = (group || priority || urls.length) ? { group, priority, urls } : null;
    const newItem = {
      done: false,
      text: rest,
      due,
      doneOn: null,
      group,
      priority,
      meta,
      subtasks,
      urls,
      description
    };

    cx.spawn(async (cx) => this.write(slug, folder, [...(l?.items ?? []), newItem], cx));
    toFile(folder, "add", rest);
  }

  change(slug, fn, cx) {
    const l = this.lists[slug];
    if (!l) return;
    const items = fn(l.items.map((x) => ({ ...x })));
    l.items = items;
    cx.notify();
    cx.spawn(async (cx) => this.write(slug, l.folder, items, cx));
  }

  saveEdit(cx) {
    const e = this.editing;
    if (!e) return;
    this.editing = null;
    const { text, due } = takeDue(this.editInput.value().trim());
    const was = this.lists[e.slug]?.items[e.i], folder = this.lists[e.slug]?.folder;
    if (was && folder && text !== was.text) toFile(folder, ...(text ? ["rename", was.text, text] : ["rm", was.text]));
    this.change(e.slug, (items) => (text ? items.map((x, i) => (i === e.i ? { ...x, text, due: due ?? x.due } : x)) : items.filter((_, i) => i !== e.i)), cx);
  }


  openDetailModal(x, cx) {
    this.detailTask = { slug: x.slug, i: x.i };
    this.modalTitleInput.set_value(x.text || "");
    this.modalDescInput.set_value(x.description || "");
    this.modalEditingTitle = false;
    this.modalEditingDesc = false;
    this.modalDescTextarea.set_value(x.description || "");
    this.modalGroupInput.set_value(x.group || "");
    const curFolder = this.lists[x.slug]?.folder || x.folder;
    const curRepo = x.meta?.repo || (curFolder ? this.name(curFolder) : "");
    this.modalRepoInput.set_value(curRepo);
    this.modalSubInput.set_value("");
    this.modalTagInput.set_value("");
    this.modalLinkNameInput.set_value("");
    this.modalLinkUrlInput.set_value("");
    this.modalDeleteArmed = false;
    cx.notify();
  }

  closeDetailModal(cx) {
    this.detailTask = null;
    this.modalEditingTitle = false;
    this.modalEditingDesc = false;
    this.modalDeleteArmed = false;
    cx.notify();
  }

  async loadQueue(cx) {
    try {
      const qPath = `${DIR()}/queue.json`;
      const raw = await readTextFile(qPath).catch(() => null);
      if (raw) {
        const data = JSON.parse(raw);
        this.queueItems = Array.isArray(data.items) ? data.items : [];
      }
      for (const m of (typeof machines === "function" ? machines().map((x) => x.name).filter(Boolean) : [])) {
        const r = await exec("sh", ["-c", 'cat "$HOME/.local/share/herdr/todos/queue.json" 2>/dev/null'], onM(m)).catch(() => null);
        if (r?.code === 0 && r?.stdout) {
          try {
            const d = JSON.parse(r.stdout);
            if (Array.isArray(d.items) && d.items.length) {
              const existingIds = new Set((this.queueItems ?? []).map((x) => x.id || x.text));
              for (const it of d.items) {
                if (!existingIds.has(it.id || it.text)) {
                  (this.queueItems ??= []).push(it);
                }
              }
            }
          } catch {}
        }
      }
      if (cx) cx.notify();
    } catch {}
  }

  async enqueueTask(task, cx) {
    if (!task) return;
    const activeSpace = spaces().find((s) => s.active);
    const spaceId = activeSpace?.id;
    const spaceName = activeSpace?.name;
    const folder = task.folder || this.lists[task.slug]?.folder || activeSpace?.folder || this.here;

    // Find agent/kiro terminal specifically in this active Space
    const allAgents = (typeof agents === "function" ? agents() : []) || [];
    const ps = (typeof panes === "function" ? panes() : []) || [];
    const spaceTabIds = new Set((activeSpace?.tabs ?? []).map((t) => t.id));

    const spaceAgents = allAgents.filter((a) => {
      const pane = ps.find((p) => p.terminal === a.address);
      if (pane && spaceTabIds.has(pane.tab)) return true;
      if (spaceId && (a.space === spaceId || a.space_id === spaceId)) return true;
      if (spaceName && a.space_name === spaceName) return true;
      return false;
    });

    const spaceTerminals = ps.filter((p) => spaceTabIds.has(p.tab) && p.terminal).map((p) => p.terminal);
    const targetAddr = spaceAgents[0]?.address || spaceTerminals[0] || null;

    const cmdArgs = ["-p", folder, "queue", "add", task.text];
    if (spaceId) cmdArgs.push("--space", spaceId);
    if (spaceName) cmdArgs.push("--space-name", spaceName);
    if (targetAddr) cmdArgs.push("--terminal", targetAddr);
    if (spaceAgents[0]?.program?.name) cmdArgs.push("--agent", spaceAgents[0].program.name);

    await exec("todo", cmdArgs).catch(async () => {
      await python([`${appHome()}/mods/todos/todo_engine.py`, ...cmdArgs]).catch(() => null);
    });
    await this.loadQueue(cx);
    if (cx) cx.notify();
  }

  async dequeueTask(task, cx) {
    if (!task) return;
    const idx = (this.queueItems || []).findIndex((it) => it.text === task.text && it.status === "queued");
    if (idx >= 0) {
      await exec("todo", ["queue", "rm", String(idx + 1)]).catch(async () => {
        await python([`${appHome()}/mods/todos/todo_engine.py`, "queue", "rm", String(idx + 1)]).catch(() => null);
      });
      await this.loadQueue(cx);
      if (cx) cx.notify();
    }
  }

  async runQueueCron(cx) {
    await exec("todo", ["queue", "cron"]).catch(async () => {
      await python([`${appHome()}/mods/todos/todo_engine.py`, "queue", "cron"]).catch(() => null);
    });
    await this.loadQueue(cx);
    if (cx) cx.notify();
  }

  navModalPrev(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const items = this.lists[slug]?.items ?? [];
    if (i > 0) {
      this.openDetailModal({ ...items[i - 1], slug, i: i - 1 }, cx);
    }
  }

  navModalNext(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const items = this.lists[slug]?.items ?? [];
    if (i < items.length - 1) {
      this.openDetailModal({ ...items[i + 1], slug, i: i + 1 }, cx);
    }
  }

  saveModalTitle(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const val = this.modalTitleInput.value().trim();
    if (!val) return;
    this.modalEditingTitle = false;
    const was = this.lists[slug]?.items[i], folder = this.lists[slug]?.folder;
    if (was && folder && val !== was.text) toFile(folder, "rename", was.text, val);
    this.change(slug, (items) => items.map((it, idx) => (idx === i ? { ...it, text: val } : it)), cx);
  }

  saveModalDesc(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const val = (this.modalDescTextarea ? this.modalDescTextarea.value() : this.modalDescInput.value()).trim();
    this.modalEditingDesc = false;
    this.change(slug, (items) => items.map((it, idx) => (idx === i ? { ...it, description: val } : it)), cx);
  }

  saveModalGroup(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const val = this.modalGroupInput.value().trim().toUpperCase().replace(/^#/, "");
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const meta = { ...(it.meta ?? {}), group: val || null };
        return { ...it, group: val || null, meta };
      }
      return it;
    }), cx);
  }

  resolveRepo(input, defaultFolder) {
    const raw = (input || "").trim();
    const def = defaultFolder || this.here || (this.filter ? this.lists[this.filter]?.folder : null) || home();
    if (!raw) {
      return { folder: def, slug: keyOf(def), name: this.name(def) };
    }

    // 1. Direct match on existing loaded lists by name, slug or folder basename
    for (const [s, l] of Object.entries(this.lists)) {
      const pName = this.name(l.folder);
      const base = l.folder.split("/").pop();
      if (pName.toLowerCase() === raw.toLowerCase() || base.toLowerCase() === raw.toLowerCase() || s.toLowerCase() === raw.toLowerCase()) {
        return { folder: l.folder, slug: s, name: pName };
      }
    }

    // 2. Direct match on known space folders or shared project names
    const knownFolders = [...new Set([
      ...Object.values(this.lists).map((l) => l.folder),
      ...spaces().map((s) => (s.folder ?? "").replace(/\/+$/, "")),
      ...Object.keys(shared("projects.names") ?? {}),
      ...(shared("projects.pinned") ?? []),
      ...(shared("projects.auto") ?? [])
    ])].filter((f) => Boolean(f) && f !== home());

    for (const f of knownFolders) {
      const pName = this.name(f);
      const base = f.split("/").pop();
      if (pName.toLowerCase() === raw.toLowerCase() || base.toLowerCase() === raw.toLowerCase() || f.toLowerCase() === raw.toLowerCase()) {
        return { folder: f, slug: keyOf(f), name: pName };
      }
    }

    // 3. Path input: expanded if starts with ~ or /
    let cleanPath = raw;
    if (cleanPath.startsWith("~/")) cleanPath = `${home()}/${cleanPath.slice(2)}`;
    else if (cleanPath === "~") cleanPath = home();

    if (cleanPath.startsWith("/")) {
      const cleanFolder = cleanPath.replace(/\/+$/, "");
      return { folder: cleanFolder, slug: keyOf(cleanFolder), name: this.name(cleanFolder) };
    }

    // 4. Check if any existing list folder ends with /raw
    for (const [s, l] of Object.entries(this.lists)) {
      if (l.folder.endsWith("/" + raw)) {
        return { folder: l.folder, slug: s, name: this.name(l.folder) };
      }
    }

    // Fallback: ~/Projects/<raw>
    const fallback = `${home()}/Projects/${raw}`;
    return { folder: fallback, slug: keyOf(fallback), name: raw };
  }

  setModalRepo(newRepoInput, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const item = this.lists[slug]?.items?.[i];
    if (!item) return;

    const oldFolder = this.lists[slug]?.folder;
    const resolved = this.resolveRepo(newRepoInput, oldFolder);
    const targetSlug = resolved.slug;
    const targetFolder = resolved.folder;
    const targetName = resolved.name;

    const nextMeta = { ...(item.meta ?? {}), repo: targetName };
    const updatedItem = { ...item, meta: nextMeta };

    if (targetSlug === slug) {
      this.modalRepoInput.set_value(targetName);
      this.change(slug, (items) => items.map((it, idx) => (idx === i ? updatedItem : it)), cx);
      return;
    }

    // Move task to target list
    const oldItems = (this.lists[slug]?.items ?? []).filter((_, idx) => idx !== i);
    const targetList = this.lists[targetSlug] ?? { folder: targetFolder, items: [], skipped: [], opts: defOpts() };
    const targetItems = [...(targetList.items ?? []), updatedItem];

    if (this.lists[slug]) this.lists[slug].items = oldItems;
    targetList.items = targetItems;
    this.lists[targetSlug] = targetList;

    this.detailTask = { slug: targetSlug, i: targetItems.length - 1 };
    this.modalRepoInput.set_value(targetName);
    cx.notify();

    cx.spawn(async (cx) => {
      await this.write(slug, oldFolder, oldItems, cx);
      await this.write(targetSlug, targetFolder, targetItems, cx);
      if (oldFolder) toFile(oldFolder, "rm", item.text);
      if (targetFolder) toFile(targetFolder, "add", item.text);
    });
  }

  saveModalRepo(cx) {
    const val = this.modalRepoInput.value().trim();
    this.setModalRepo(val, cx);
  }

  setModalPrio(prio, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const meta = { ...(it.meta ?? {}), priority: prio };
        return { ...it, priority: prio, meta };
      }
      return it;
    }), cx);
  }

  saveModalSub(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const text = this.modalSubInput.value().trim();
    if (!text) return;
    this.modalSubInput.set_value("");
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const subtasks = [...(it.subtasks ?? []), { done: false, text, doneOn: null }];
        return { ...it, subtasks };
      }
      return it;
    }), cx);
  }

  toggleModalSub(subIdx, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const nextSubs = it.subtasks.map((sub, sj) => (sj === subIdx ? { ...sub, done: !sub.done, doneOn: sub.done ? null : stamp() } : sub));
        return { ...it, subtasks: nextSubs };
      }
      return it;
    }), cx);
  }

  deleteModalSub(subIdx, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const nextSubs = it.subtasks.filter((_, sj) => sj !== subIdx);
        return { ...it, subtasks: nextSubs };
      }
      return it;
    }), cx);
  }

  saveModalLink(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const url = this.modalLinkUrlInput.value().trim();
    if (!url) return;
    const name = this.modalLinkNameInput.value().trim() || "link";
    this.modalLinkUrlInput.set_value("");
    this.modalLinkNameInput.set_value("");
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const urls = [...(it.urls ?? []), { name, url }];
        const meta = { ...(it.meta ?? {}), urls };
        return { ...it, urls, meta };
      }
      return it;
    }), cx);
  }

  deleteModalLink(linkIdx, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const urls = (it.urls ?? []).filter((_, uj) => uj !== linkIdx);
        const meta = { ...(it.meta ?? {}), urls };
        return { ...it, urls, meta };
      }
      return it;
    }), cx);
  }

  saveModalTag(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const tag = this.modalTagInput.value().trim().replace(/^#/, "");
    if (!tag) return;
    this.modalTagInput.set_value("");
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const tags = [...(it.tags ?? []).filter((t) => t !== tag), tag];
        const meta = { ...(it.meta ?? {}), tags };
        return { ...it, tags, meta };
      }
      return it;
    }), cx);
  }

  deleteModalTag(tag, cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    this.change(slug, (items) => items.map((it, idx) => {
      if (idx === i) {
        const tags = (it.tags ?? []).filter((t) => t !== tag);
        const meta = { ...(it.meta ?? {}), tags };
        return { ...it, tags, meta };
      }
      return it;
    }), cx);
  }

  toggleModalTaskDone(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const item = this.lists[slug]?.items[i];
    const folder = this.lists[slug]?.folder;
    if (!item) return;
    this.change(slug, (items) => items.map((y, j) => (j === i ? { ...y, done: !y.done, doneOn: y.done ? null : stamp() } : y)), cx);
    if (folder) {
      cross(folder, item.done ? "undo" : "done", item.text);
      this.fileAt[folder] = 0;
    }
  }

  deleteModalTask(cx) {
    if (!this.detailTask) return;
    const { slug, i } = this.detailTask;
    const item = this.lists[slug]?.items[i];
    const folder = this.lists[slug]?.folder;
    this.closeDetailModal(cx);
    this.change(slug, (items) => items.filter((_, j) => j !== i), cx);
    if (folder && item) toFile(folder, "rm", item.text);
  }


  renderMarkdownBlock(markdownText, t, customColors) {
    return renderMarkdownBlock(markdownText, t, customColors);
  }

  openCreateModal(cx) {
    this.showCreateModal = true;
    this.detailTask = null;

    // Projeto padrão: o atual do filtro ou do space ativo
    let currentProjectName = "orchestrator";
    if (this.filter && this.lists[this.filter]) {
      currentProjectName = this.name(this.lists[this.filter].folder) || this.filter;
    } else if (this.here) {
      currentProjectName = this.name(this.here);
    } else {
      const firstSlug = Object.keys(this.lists)[0];
      if (firstSlug && this.lists[firstSlug]) {
        currentProjectName = this.name(this.lists[firstSlug].folder) || firstSlug;
      }
    }
    this.createProjectInput.set_value(currentProjectName);

    // Card padrão: o primeiro card vinculado ao space ativo
    const activeSpace = spaces().find((s) => s.active);
    const sc = shared("spaces.cards") ?? {};
    const detectCard = (name) => {
      if (!name) return "";
      const m = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(name);
      return m ? `${m[1].toUpperCase()}-${m[2]}` : "";
    };
    const explicit = sc.spaces?.[activeSpace?.id];
    const linkedCards = parseCards(explicit && explicit !== "none" ? explicit : (detectCard(activeSpace?.name) || ""));
    const defaultCard = linkedCards[0] || "";
    this.createGroupInput.set_value(defaultCard);

    this.createTitleInput.set_value("");
    this.createDescTextarea.set_value("");
    this.createPrioSelected = null;
    this.createInitialSubs = [];
    this.createSubInput.set_value("");
    this.createGroupDropdownOpen = false;

    this.createTitleInput.focus();
    cx.timer.after(200, () => this.createTitleInput.focus());
    cx.notify();
  }

  closeCreateModal(cx) {
    this.showCreateModal = false;
    this.createGroupDropdownOpen = false;
    cx.notify();
  }

  submitCreateModal(cx) {
    const title = this.createTitleInput.value().trim();
    if (!title) return;

    const projectName = this.createProjectInput.value().trim();
    const resolved = this.resolveRepo(projectName);
    const targetSlug = resolved.slug;
    const targetFolder = resolved.folder;
    const targetName = resolved.name;

    const group = normalizeCard(this.createGroupInput.value().trim()) || null;
    const priority = this.createPrioSelected || null;
    const description = this.createDescTextarea.value().trim();
    const subtasks = this.createInitialSubs.map((text) => ({ done: false, text, doneOn: null }));

    const meta = (group || priority || targetName) ? { ...(group ? { group } : {}), ...(priority ? { priority } : {}), repo: targetName } : null;
    const newItem = {
      done: false,
      text: title,
      due: null,
      doneOn: null,
      group,
      priority,
      meta,
      subtasks,
      urls: [],
      description,
    };

    const l = this.lists[targetSlug] ?? { folder: targetFolder, items: [] };
    const nextItems = [...(l.items ?? []), newItem];
    l.items = nextItems;
    this.lists[targetSlug] = l;

    this.showCreateModal = false;
    cx.notify();

    cx.spawn(async (cx) => this.write(targetSlug, targetFolder, nextItems, cx));
    toFile(targetFolder, "add", title);
  }

  renderCreateModal(t, cx) {
    return renderCreateModal(this, t, cx);
  }

  renderCardFilterModal(t, cx) {
    return renderCardFilterModal(this, t, cx);
  }

  renderDetailModal(t, cx) {
    return renderDetailModal(this, t, cx);
  }

  render(cx) {
    mOfCache.clear();
    const t = theme();
    const hereSlug = this.here && keyOf(this.here);
    // Only pinned projects (the sidebar's list), and the one you're in.
    // All: the projects Over9k's sidebar pins, and the one you're in; without
    // that sidebar (this panel on its own), every project's list.
    const pinList = shared("projects.pinned");
    const pinned = new Set((pinList ?? []).map((f) => f.replace(/\/+$/, "")));
    const hereOk = Boolean(this.here && this.here !== home());
    const inScope = (l) => !Array.isArray(pinList) || pinned.has(l.folder) || (hereOk && l.folder === this.here);
    this.filter = this.mode === "here" && hereOk ? hereSlug : null;
    const all = Object.entries(this.lists).filter(([, l]) => inScope(l)).flatMap(([slug, l]) => l.items.map((x, i) => ({ ...x, slug, i, folder: l.folder })));
    const activeSpace = spaces().find((s) => s.active);
    const sc = shared("spaces.cards") ?? {};
    const rawId = activeSpace?.id ? activeSpace.id.split("/").pop() : null;
    const explicitSpace = sc.spaces?.[activeSpace?.id] || (rawId ? sc.spaces?.[rawId] : null);
    let linkedCards = [];
    if (explicitSpace && explicitSpace !== "none") {
      linkedCards = parseCards(explicitSpace);
    }

    // Filtro efetivo: customizado pelo seletor ou padrão vinculado ao Space
    const effectiveCards = this.customCardFilter !== null ? this.customCardFilter : linkedCards;

    // Strict Card scope: display tasks belonging to the active Space's assigned Card(s) or custom filter
    const cardItems = effectiveCards.length > 0 ? all.filter((x) => {
      const matched = getTaskCard(x, effectiveCards);
      if (matched) {
        x._matchedCard = matched;
        return true;
      }
      return false;
    }) : [];
    const open = cardItems.filter((x) => !x.done);
    const doneToday = cardItems.filter((x) => x.done).sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? ""));
    const dueKey = (x) => (x.due ? x.due.padEnd(16, " ") : "~");

    // Grouping & Card-scoped indexing:
    // When multiple cards are viewed, group open tasks by card and index 1..N per card!
    const cardGroups = [];
    let allGroupedOpen = [];
    if (effectiveCards.length > 1) {
      for (const card of effectiveCards) {
        const groupTasks = open.filter((x) => x._matchedCard === card || cardsMatch(x.group, card));
        groupTasks.sort((a, b) => (b.slug === hereSlug) - (a.slug === hereSlug) || dueKey(a).localeCompare(dueKey(b)) || a.slug.localeCompare(b.slug) || a.i - b.i);
        groupTasks.forEach((t, idx) => {
          t.displayIndex = idx + 1;
          t.cardGroup = card;
        });
        cardGroups.push({ card, tasks: groupTasks });
        allGroupedOpen = allGroupedOpen.concat(groupTasks);
      }
    } else {
      open.sort((a, b) => (b.slug === hereSlug) - (a.slug === hereSlug) || dueKey(a).localeCompare(dueKey(b)) || a.slug.localeCompare(b.slug) || a.i - b.i);
      open.forEach((t, idx) => {
        t.displayIndex = idx + 1;
        t.cardGroup = effectiveCards[0] || null;
      });
      allGroupedOpen = open;
    }
    const list = allGroupedOpen;
    const done = doneToday;
    this.visible = [...list, ...done.slice(0, this.doneShown ?? 5)];
    const picks = this.picked();
    if (picks.length !== this.sel.size) { this.sel = new Map(picks.map((x) => [`${x.slug}:${x.i}`, x.text])); if (!picks.length) this.unpick(); }
    const now = new Date();
    const focusFolder = this.filter ? this.lists[this.filter]?.folder ?? this.here : this.here;
    if (focusFolder) this.readFile(focusFolder, cx);
    const fromFile = focusFolder ? this.suggested(focusFolder) : { items: [] };
    this.sugs = this.typed && this.typed !== this.sugOff ? suggest(this.typed, this.projectChoices(t)) : [];
    if (this.sugAt >= this.sugs.length) this.sugAt = 0;

    // A filter tab, as the sidebar's All / Agents: plain text, the picked one
    // shaded; a project's name in its colour, its count, and a small Log and
    // Sync icon when they're on.
    const chip = (key, label, n, color, on, fn, folder, isStar) => {
      const o = folder ? this.lists[keyOf(folder)]?.opts ?? defOpts() : null;
      return h_flex().id(`chip-${key}`).h(26).px(9).gap(5).flex_none().items_center().rounded(9999).cursor_pointer()
        .border_1().border_color(on ? t.accent : t.border)
        .text_color(on ? t.foreground : t.muted).bg(on ? t.raised : t.background)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { fn(); this.unpick(); cx.notify(); })
        .when(Boolean(isStar), (el) =>
          el.child(svg("mods/todos/assets/star.svg").size(11).flex_none().text_color(on ? t.accent : (color ?? t.accent)))
        )
        .child(div().font_semibold().text_color(color ?? (on ? t.foreground : t.muted)).child(label))
        .when(n != null, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(n))))
        .when(Boolean(o?.log), (el) => el.child(svg("mods/todos/assets/log.svg").size(11).flex_none().text_color(t.dim)))
        .when(Boolean(o?.sync), (el) => el.child(svg("mods/todos/assets/sync.svg").size(11).flex_none().text_color(t.dim)));
    };

    // A to-do, as the sidebar's agent rows: its circle, the text on one line
    // (all of it on hover, or double-click to edit), and on the right when it's
    // due or was done; on hover, the agent and delete buttons.
    const row = (x) => {
      const key = `${x.slug}:${x.i}`, editing = this.editing?.slug === x.slug && this.editing.i === x.i, c = this.color(x.folder, t);
      const on = this.sel.get(key) === x.text, hovered = this.hover === key;
      const meta = x.done ? (x.doneOn ? doneWords(x.doneOn) : "") : x.due ? dueWords(x.due) : "";
      const prioColor = x.priority ? prioCol(x.priority) : t.dim;
      const subDone = x.subtasks?.filter(s => s.done).length ?? 0;
      const subTotal = x.subtasks?.length ?? 0;
      const isExp = this.expanded?.has(key);
      const hasSubtasks = subTotal > 0;
      const repoName = x.meta?.repo || (x.folder ? this.name(x.folder) : "");
      const hasGroup = Boolean(x.group) && !x.text.toUpperCase().includes(x.group);
      const hasInfo = Boolean(x.priority || hasGroup || repoName || hasSubtasks || meta);

      return h_flex().id(`todo-${key}`).min_h(38).px(10).py(5).gap(8).items_start().rounded(8)
        .when(on, (el) => el.bg(t.accent + "38")).hover((s) => s.bg(on ? t.accent + "38" : t.hover))
        .on_click((e, cx) => { if (multi(e) && !editing && this.filter) this.pick(x, e, cx); })
        .on_hover((on, cx) => { this.hover = on ? key : this.hover === key ? null : this.hover; cx.notify(); })
        // Checkbox pai (alinhado no topo da tarefa)
        .child(div().id(`tick-${key}`).size(16).mt(2).flex_none().rounded(6).border(1.5).cursor_pointer().border_color(x.done ? t.ansi2 : c)
          .when(x.done, (el) => el.bg(t.ansi2).flex().items_center().justify_center().child(svg("mods/workspace-chrome/check.svg").size(10).text_color(t.background)))
          .on_click((e, cx) => {
            if (multi(e) && this.filter) return;
            this.change(x.slug, (items) => items.map((y, j) => (j === x.i ? { ...y, done: !y.done, doneOn: y.done ? null : stamp() } : y)), cx);
            cross(x.folder, x.done ? "undo" : "done", x.text);
            this.fileAt[x.folder] = 0;
          }))
        // Conteúdo em 2 linhas responsivo
        .child(
          v_flex().flex_1().min_w(0).gap(3)
            // Linha 1: Número da tarefa (#X), Texto e Ações de hover
            .child(
              h_flex().w_full().items_center().gap(6)
                // Número da tarefa (#1, #2, #15...)
                .child(
                  div().id(`num-${key}`).flex_none().text_size(10.5).font_family("JetBrains Mono").font_semibold()
                    .text_color(x.done ? t.dim : t.muted)
                    .child(`#${x.displayIndex ?? (x.i + 1)}`)
                )
                // Texto da tarefa - SEMPRE truncate, sem tremor no hover! Clique abre modal de detalhes
                .child(editing
                  ? Input.new(this.editInput).flex_1().h(26).px(8).rounded(6).border_1().border_color(t.accent).bg(t.background).text_size(13).text_color(t.foreground)
                  : div().id(`text-${key}`).flex_1().min_w(0).text_size(13).line_height("18px").text_color(x.done ? t.dim : t.foreground).when(x.done, (el) => el.line_through())
                    .truncate().cursor_pointer()
                    .tooltip(x.text.length > 40 ? x.text : "Clique para ver detalhes")
                    .on_click((e, cx) => {
                      if (e.click_count === 2 && !multi(e)) {
                        this.editing = { slug: x.slug, i: x.i };
                        this.editInput.set_value(x.text + (x.due ? ` @${fmtDate(new Date(`${x.due.split(" ")[0]}T00:00:00`))}${x.due.includes(" ") ? ` ${fmtTime(x.due.split(" ")[1])}` : ""}` : ""));
                        this.editInput.focus();
                        cx.notify();
                      } else if (!multi(e)) {
                        this.openDetailModal(x, cx);
                      }
                    })
                    .child(x.text))
                // Acoes discretas no hover
                .when(hovered && !editing, (el) => el.child(
                  h_flex().id(`actions-${key}`).gap(2).items_center().flex_none()
                    .child(div().id(`act-modal-${key}`).size(20).flex().items_center().justify_center().rounded(5).cursor_pointer()
                      .hover((s) => s.bg(t.accent + "22")).tooltip("Ver detalhes da tarefa (↗)")
                      .on_click((_e, cx) => this.openDetailModal(x, cx))
                      .child(svg("mods/todos/assets/arrow-up-right.svg").size(12).text_color(t.accent)))
                    .when(this.agentChoices.length > 0 && !x.done, (el) => el.child(
                      div().id(`start-${key}`).size(20).flex().items_center().justify_center().rounded(5).cursor_pointer()
                        .when(this.startFor === key, (el) => el.bg(t.selected))
                        .hover((s) => s.bg(t.raised)).tooltip("Executar agente")
                        .on_click((_e, cx) => { this.pickOpen = false; this.startFor = this.startFor === key ? null : key; cx.notify(); })
                        .child(svg("mods/todos/assets/bot.svg").size(11).text_color(t.muted))
                    ))
                    .child(div().id(`del-${key}`).size(20).flex().items_center().justify_center().rounded(5).cursor_pointer()
                      .hover((s) => s.bg(t.raised)).tooltip("Excluir tarefa")
                      .on_click((_e, cx) => {
                        this.change(x.slug, (items) => items.filter((_, j) => j !== x.i), cx);
                        toFile(x.folder, "rm", x.text);
                      })
                      .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted)))
                ))
            )
            // Linha 2: Informações distribuídas embaixo em pills responsivas
            .when(hasInfo && !editing, (infoRow) => infoRow.child(
              h_flex().w_full().items_center().gap(5).flex_wrap().pt(1)
                // Prioridade do pai
                .when(Boolean(x.priority), (el) => el.child(
                  div().px(6).py(1).rounded(9999).border_1().border_color(prioColor + "44").bg(prioColor + "14")
                    .text_size(9.5).font_semibold().text_color(prioColor).cursor_pointer()
                    .hover((st) => st.bg(prioColor + "28"))
                    .tooltip(`Prioridade: ${x.priority} (clique para alternar)`)
                    .on_click((_e, cx) => this.cycleTaskPrio(key, cx))
                    .child(x.priority)
                ))
                // Card / Grupo
                .when(Boolean(hasGroup), (el) => el.child(
                  div().px(6).py(1).rounded(9999).bg(t.ansi6 + "18").border_1().border_color(t.ansi6 + "44")
                    .text_size(9.5).font_semibold().text_color(t.ansi6).child(`#${x.group}`)
                ))
                // Repositório / Projeto pill
                .when(Boolean(repoName), (el) => el.child(
                  div().id(`repo-${key}`).px(6).py(1).rounded(9999)
                    .border_1().border_color(c + "44").bg(c + "18")
                    .text_size(9.5).font_semibold().text_color(c)
                    .tooltip(`Repositório: ${repoName} (${x.folder || ""})`)
                    .child(repoName)
                ))
                // Accordion chevron badge de subtasks
                .when(hasSubtasks, (el) => el.child(
                  h_flex().id(`exp-${key}`).h(18).px(5).gap(3).items_center().rounded(5).bg(t.raised).cursor_pointer()
                    .border_1().border_color(t.border)
                    .hover((st) => st.bg(t.hover).border_color(t.accent))
                    .tooltip(isExp ? "Recolher subtarefas" : "Expandir subtarefas")
                    .on_click((_e, cx) => { cx.stop_propagation(); this.toggleExpand(key, cx); })
                    .child(svg(`mods/workspace-chrome/chevron-${isExp ? "down" : "right"}.svg`).size(7).text_color(t.muted))
                    .child(div().text_size(9.5).font_semibold().text_color(subDone === subTotal ? t.ansi2 : t.muted).child(`${subDone}/${subTotal}`))
                ))
                // Metadados (data / vencimento)
                .when(Boolean(meta), (el) => el.child(
                  div().flex_none().text_size(10).text_color(!x.done && overdue(x.due) ? t.ansi1 : t.dim).child(meta)
                ))
            ))
        );
    };
    // A section, as the sidebar's Parked: a chevron that folds it, its name and
    // count, and an action on the right.
    const section = (id, label, n, open, toggleFn, right) => h_flex().id(`sec-${id}`).h(26).flex_none().mt(6).px(8).gap(7).items_center()
      .text_size(11).text_color(t.dim).rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { toggleFn(); cx.notify(); })
      .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
      .child(div().child(label)).child(div().text_color(t.muted).child(String(n)))
      .child(div().flex_1())
      .when(Boolean(right) && open, (el) => el.child(right));
    // Under a to-do whose ▶ was clicked: an agent per button.
    // Under a to-do whose agent button was clicked, two choices: Send to this
    // agent (the one you were last in, else the latest one in that project), or
    // New agent, of the kind the pill shows (click it to pick; kept for next time).
    const icon = (a, size = 13) => (a?.icon ? (a.tint ? svg(a.icon).size(size).flex_none().text_color(t.foreground) : image(a.icon).w(size).h(size).flex_none())
      : svg("mods/todos/assets/bot.svg").size(size).flex_none().text_color(t.muted));
    const option = (id, fn, kids) => h_flex().id(id).h(26).px(7).gap(7).items_center().rounded(5).cursor_pointer()
      .text_size(12).text_color(t.foreground).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { fn(cx); cx.notify(); }).children(kids);
    // Under a to-do whose agent button was clicked: Current conversation, each
    // agent already running in that project by the name the sidebar gives it
    // (its icon and status dot), then New conversation, of the kind its pill
    // shows (click the pill to pick; kept for next time).
    const starter = (x, go) => {
      const running = this.runningIn(x.folder).slice(0, 4), make = go ?? ((a) => this.startAgent(a, x));
      const pick = this.agentChoices.find((a) => a.key === this.newPick) ?? this.agentChoices[0];
      const label = (text) => div().px(7).pt(4).pb(1).text_size(10.5).text_color(t.dim).child(text);
      const kind = (a) => this.agentChoices.find((c) => c.key === a.program?.key || c.key === a.app);
      return v_flex().relative().ml(30).mr(6).mb(6).p(3).gap(1).rounded(8).border_1().border_color(t.border).bg(t.popover)
        // × closes it (as does the agent button again).
        .child(div().id("starter-close").absolute().top(4).right(4).size(18).flex().items_center().justify_center().rounded(4).cursor_pointer()
          .hover((s) => s.bg(t.hover)).tooltip("Close")
          .on_click((_e, cx) => { this.startFor = null; this.pickOpen = false; cx.notify(); })
          .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted)))
        .when(running.length > 0, (el) => el.child(label(running.length > 1 ? "Current conversations" : "Current conversation"))
          .children(running.map((r) => option(`send-${r.address}`, (cx) => (go ? go(null, cx, r) : this.sendTo(r, x)), [
            icon(kind(r), 13),
            div().flex_1().min_w(0).truncate().child(this.agentName(r)),
            div().size(6).flex_none().rounded(3).bg(t[r.status] ?? t.idle),
          ]))))
        .when(Boolean(pick), (el) => el.child(label("Nova conversa"))
          .child(option("new", (cx) => make(pick, cx), [
            div().size(13).flex_none().flex().items_center().justify_center().text_size(14).text_color(t.muted).child("+"),
            div().flex_1().child("Iniciar nova conversa"),
            h_flex().id("new-pick").h(20).px(6).gap(4).flex_none().items_center().rounded(5).border_1().border_color(this.pickOpen ? t.accent : t.border)
              .text_size(11).text_color(t.muted).hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => { cx.stop_propagation(); this.pickOpen = !this.pickOpen; cx.notify(); })
              .child(icon(pick, 11)).child(pick?.name ?? "").child(svg(`mods/workspace-chrome/chevron-${this.pickOpen ? "right" : "down"}.svg`).size(8)),
          ])))
        .when(Boolean(this.pickOpen), (el) => el.child(v_flex().ml(20).pt(1).border_t_1().border_color(t.border)
          .children(this.agentChoices.map((a) => option(`pick-${a.key}`, () => { this.newPick = a.key; this.pickOpen = false; }, [
            icon(a, 12), div().flex_1().text_size(11.5).child(a.name),
            ...(a.key === pick?.key ? [svg("mods/workspace-chrome/check.svg").size(10).flex_none().text_color(t.accent)] : []),
          ])))));
    };
    // The picked ones, as a bar under the add box: how many, then plain labelled
    // actions (as the sidebar's buttons: no borders, shaded on hover): Mark done
    // (Mark not done when all are), Send to agent (open ones; the agent card
    // under the bar), Delete (click twice), Cancel.
    const pickBar = () => {
      const open = picks.filter((x) => !x.done), folders = new Set(open.map((x) => x.folder));
      const allDone = picks.every((x) => x.done);
      const act = (id, icon, label, fn, color, share) => h_flex().id(id).h(24).px(6).gap(5).items_center().rounded(5).cursor_pointer().text_size(12)
        .flex_none()
        .text_color(color ?? t.muted).hover((s) => s.bg(t.hover).text_color(color ?? t.foreground))
        .on_click((_e, cx) => { fn(cx); cx.notify(); })
        .when(Boolean(icon), (el) => el.child(svg(icon).size(12).flex_none())).child(label);
      const many = folders.size > 1, target = many ? null : this.runningIn([...folders][0])[0];
      return v_flex().px(8).pb(4).gap(4)
        // Top: how many, and Cancel on the right; below: the three actions.
        .child(v_flex().px(6).py(4).gap(2).rounded(8).bg(t.accent + "26")
          .child(h_flex().h(24).items_center()
            .child(div().flex_1().min_w(0).px(4).text_size(12).text_color(t.foreground).child(`${picks.length} selected`))
            .child(act("pick-clear", null, "Cancel", () => this.unpick(), t.dim)))
          .child(h_flex().flex_wrap().justify_between().gap(2).items_center()
          .child(act("pick-tick", "mods/workspace-chrome/check.svg", allDone ? "Mark not done" : "Mark done", (cx) => this.tickPicked(cx), null, true))
          .when(open.length > 0 && this.agentChoices.length > 0, (el) => el.child(act("pick-send", "mods/todos/assets/bot.svg", "Send to agent", () => { this.pickOpen = false; this.startFor = this.startFor === "sel" ? null : "sel"; }, null, true)))
          .child(act("pick-del", "mods/workspace-chrome/x.svg", this.delArmed ? `Delete ${picks.length}? Click again` : "Delete", (cx) => {
            if (this.delArmed) { this.delArmed = false; return this.deletePicked(cx); }
            this.delArmed = true; cx.spawn(async (cx) => { await cx.sleep(3000); this.delArmed = false; cx.notify(); });
          }, this.delArmed ? t.ansi1 : null, true))))
        .when(this.startFor === "sel" && open.length > 0, (el) => el.child(
          starter({ ...open[0], folder: many ? null : open[0].folder }, (a, _cx, to) => this.sendPicked(a, to)).ml(0).mr(0).mb(0)))
        .when(this.startFor === "sel" && many, (el) => el.child(div().px(4).text_size(11).text_color(t.dim).child(`A new agent in each of the ${folders.size} projects`)));
    };
    const detailsBlock = (x) => {
      const key = `${x.slug}:${x.i}`;
      const subtasks = x.subtasks ?? [];
      const adding = this.subFor === key;
      if (!subtasks.length && !adding) {
        this.expanded.delete(key);
        return null;
      }
      return v_flex().id(`details-${key}`).ml(34).mr(10).mb(6).p(8).gap(6).rounded(8).border_l(2).border_color(t.accent).bg(t.raised + "22")
        // Subtasks list
        .children(subtasks.map((s, si) =>
          h_flex().id(`sub-${key}-${si}`).min_h(24).px(6).py(2).gap(8).items_center().rounded(5).hover((st) => st.bg(t.hover))
            .child(div().id(`subtick-${key}-${si}`).size(13).flex_none().rounded(4).border_1().cursor_pointer().border_color(s.done ? t.ansi2 : t.muted)
              .when(s.done, (b) => b.bg(t.ansi2).flex().items_center().justify_center().child(svg("mods/workspace-chrome/check.svg").size(8).text_color(t.background)))
              // Número da subtask (#15.1, #15.2...)
            .child(div().flex_none().text_size(9.5).font_family("JetBrains Mono").text_color(t.dim).child(`#${x.displayIndex ?? (x.i + 1)}.${si + 1}`))
            .on_click((_e, cx) => {
                this.change(x.slug, (items) => items.map((it, j) => {
                  if (j === x.i) {
                    const nextSubs = it.subtasks.map((sub, sj) => (sj === si ? { ...sub, done: !sub.done, doneOn: sub.done ? null : stamp() } : sub));
                    return { ...it, subtasks: nextSubs };
                  }
                  return it;
                }), cx);
              }))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(s.done ? t.dim : t.foreground).when(s.done, (b) => b.line_through()).child(s.text))
            .child(div().size(16).flex_none().flex().items_center().justify_center().rounded(3).cursor_pointer()
              .hover((st) => st.bg(t.raised)).on_click((_e, cx) => {
                this.change(x.slug, (items) => items.map((it, j) => {
                  if (j === x.i) {
                    const nextSubs = it.subtasks.filter((_, sj) => sj !== si);
                    if (!nextSubs.length) this.expanded.delete(key);
                    return { ...it, subtasks: nextSubs };
                  }
                  return it;
                }), cx);
              })
              .child(svg("mods/workspace-chrome/x.svg").size(9).text_color(t.muted)))
        ))
        // Inline subtask adder
        .when(adding, (el) => el.child(
          h_flex().gap(6).items_center().pt(2)
            .child(Input.new(this.subInput).flex_1().h(24).px(7).rounded(5).border_1().border_color(t.accent).bg(t.background).text_size(11.5).text_color(t.foreground))
            .child(div().h(24).px(8).rounded(5).bg(t.accent + "22").border_1().border_color(t.accent).cursor_pointer()
              .hover((st) => st.bg(t.accent + "44")).flex().items_center().justify_center()
              .on_click((_e, cx) => this.saveSub(cx))
              .child(div().text_size(11).font_semibold().text_color(t.accent).child("Save")))
            .child(div().size(18).cursor_pointer().flex().items_center().justify_center()
              .on_click((_e, cx) => { this.subFor = null; this.closeAction(key, cx); })
              .child(svg("mods/workspace-chrome/x.svg").size(9).text_color(t.muted)))
        ))
        // Accordion footer: quick add subtask and link to open modal
        .child(
          h_flex().gap(8).items_center().pt(2)
            .when(!adding, (b) => b.child(
              div().cursor_pointer().text_size(11).text_color(t.accent).hover((st) => st.underline())
                .on_click((_e, cx) => {
                  this.subFor = key;
                  this.subInput.set_value("");
                  this.subInput.focus();
                  cx.notify();
                })
                .child("+ Subtarefa")
            ))
            .child(div().flex_1())
            .child(
              div().cursor_pointer().text_size(11).text_color(t.muted).hover((st) => st.text_color(t.foreground))
                .on_click((_e, cx) => this.openDetailModal(x, cx))
                .child("Ver detalhes completos na modal ↗")
            )
        );
    };
    const withStarter = (x) => {
      const key = `${x.slug}:${x.i}`;
      const isExp = this.expanded?.has(key);
      const res = [row(x)];
      if (this.startFor === key) res.push(starter(x));
      if (isExp) {
        const d = detailsBlock(x);
        if (d) res.push(d);
      }
      return res;
    };

    const renderCardGroup = (grp) => {
      return v_flex()
        .id(`card-group-${grp.card}`)
        .w_full()
        .pt(6)
        .pb(2)
        .child(
          h_flex()
            .h(28)
            .px(8)
            .gap(6)
            .items_center()
            .rounded(6)
            .bg(t.raised + "55")
            .border_1()
            .border_color(t.border)
            .child(svg("mods/todos/assets/tag.svg").size(12).text_color(t.ansi6))
            .child(
              div()
                .font_bold()
                .text_size(12)
                .text_color(t.ansi6)
                .child(`#${grp.card}`)
            )
            .child(
              div()
                .text_size(10.5)
                .text_color(t.dim)
                .child(`(${grp.tasks.length} ${grp.tasks.length === 1 ? "tarefa" : "tarefas"})`)
            )
            .child(div().flex_1())
            .child(
              h_flex()
                .h(20)
                .px(6)
                .gap(3)
                .items_center()
                .rounded(4)
                .bg(t.background)
                .border_1()
                .border_color(t.border)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  this.openCreateModal(cx);
                  this.createGroupInput.set_value(grp.card);
                })
                .child(svg("mods/workspace-chrome/plus.svg").size(9).text_color(t.muted))
                .child(div().text_size(10).font_medium().text_color(t.muted).child("Nova"))
            )
        )
        .children(
          grp.tasks.length > 0
            ? grp.tasks.flatMap(withStarter)
            : [
                div()
                  .px(10)
                  .py(6)
                  .text_size(11.5)
                  .text_color(t.dim)
                  .child(`Nenhuma tarefa aberta para #${grp.card}`),
              ]
        );
    };

    // A project switch in the header: Log and Sync toggle buttons in standard size
    const toggle = (id, label, icon, on, tip, fn) => h_flex().id(`switch-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6).cursor_pointer()
      .border_1()
      .when(on, (el) => el.bg(t.accent + "18").border_color(t.accent + "55").text_color(t.accent))
      .when(!on, (el) => el.bg(t.raised).border_color(t.border).text_color(t.muted))
      .hover((s) => s.bg(t.hover).text_color(on ? t.accent : t.foreground).border_color(on ? t.accent : t.border))
      .tooltip(`${tip} (${on ? "ativo" : "inativo"}: clique para ${on ? "desativar" : "ativar"})`)
      .on_click((_e, cx) => { fn(cx); cx.notify(); })
      .child(svg(icon).size(12).flex_none().text_color(on ? t.accent : t.muted))
      .child(div().text_size(11.5).font_medium().child(label))
      .child(div().size(5).rounded(9999).bg(on ? t.accent : t.border));
    const more = (id, label, fn) => div().id(id).px(5).py(2).rounded(4).cursor_pointer().text_size(11).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => { fn(); cx.notify(); }).child(label);
    return div().relative().size_full().overflow_hidden()
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.showCardFilterModal) {
            this.closeCardFilterModal(cx);
            cx.stop_propagation();
            return;
          }
          if (this.showCreateModal) {
            this.closeCreateModal(cx);
            cx.stop_propagation();
            return;
          }
          if (this.detailTask) {
            this.closeDetailModal(cx);
            cx.stop_propagation();
            return;
          }
        }
        if (e.key === "n" && (e.modifiers.control || e.modifiers.platform)) {
          this.openCreateModal(cx);
          cx.stop_propagation();
          return;
        }
      })
      .child(
        v_flex().size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(
          h_flex().items_center().gap(8)
            .child(div().font_semibold().text_size(13).child("To-do"))
            .when(Boolean(this.customCardFilter !== null), (b) =>
              b.child(
                h_flex().id("btn-space-card-custom-badge").h(24).px(8).rounded(6).cursor_pointer().items_center().gap(5)
                  .bg(t.ansi4 + "22").border_1().border_color(t.ansi4 + "66")
                  .hover((s) => s.bg(t.ansi4 + "38"))
                  .tooltip("Filtro de cards ativo (clique para gerenciar)")
                  .on_click((_e, cx) => this.openCardFilterModal(cx))
                  .child(svg("mods/todos/assets/tag.svg").size(11).text_color(t.ansi4))
                  .child(div().text_size(11.5).font_bold().text_color(t.ansi4).child(`Visualizando ${effectiveCards.length} ${effectiveCards.length === 1 ? "Card" : "Cards"}`))
                  .child(svg("mods/todos/assets/arrow-up.svg").size(9).text_color(t.ansi4))
              )
            )
            .when(this.customCardFilter === null && linkedCards.length > 0, (b) =>
              b.child(
                h_flex()
                  .gap(5)
                  .items_center()
                  .children(
                    linkedCards.map((c) =>
                      h_flex().id(`btn-space-card-badge-${c}`).h(24).px(8).rounded(6).cursor_pointer().items_center().gap(5)
                        .bg(t.accent + "1f").border_1().border_color(t.accent + "55")
                        .hover((s) => s.bg(t.accent + "33").border_color(t.accent))
                        .tooltip(`Card atribuído: #${c} (clique para gerenciar cards)`)
                        .on_click((_e, cx) => this.openCardFilterModal(cx))
                        .child(svg("mods/todos/assets/star.svg").size(11).text_color(t.accent))
                        .child(div().text_size(11.5).font_bold().text_color(t.accent).child(`#${c}`))
                        .child(svg("mods/todos/assets/arrow-up.svg").size(9).text_color(t.accent + "aa"))
                    )
                  )
              )
            )
            .when(this.customCardFilter === null && linkedCards.length === 0, (b) =>
              b.child(
                h_flex().id("btn-space-card-empty-badge").h(24).px(8).rounded(6).cursor_pointer().items_center().gap(5)
                  .bg(t.ansi3 + "1f").border_1().border_color(t.ansi3 + "55")
                  .hover((s) => s.bg(t.ansi3 + "33"))
                  .tooltip("Clique para gerenciar e vincular Cards")
                  .on_click((_e, cx) => this.openCardFilterModal(cx))
                  .child(svg("mods/todos/assets/tag.svg").size(11).text_color(t.ansi3))
                  .child(div().text_size(11.5).font_semibold().text_color(t.ansi3).child("Sem Card"))
                  .child(svg("mods/todos/assets/arrow-up.svg").size(9).text_color(t.ansi3))
              )
            )
            .when(effectiveCards.length > 0, (b) =>
              b.child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(`${open.length} ${open.length === 1 ? "aberta" : "abertas"}`))
            )
        )
        .child(div().flex_1())
        .when((this.queueItems?.filter((it) => it.status === "queued")?.length ?? 0) > 0, (b) => {
          const qCount = this.queueItems.filter((it) => it.status === "queued").length;
          return b.child(
            h_flex().id("btn-header-queue").h(26).px(8).gap(4).rounded(6).cursor_pointer().items_center().justify_center()
              .bg(t.ansi3 + "1c").border_1().border_color(t.ansi3 + "66")
              .hover((s) => s.bg(t.ansi3 + "33"))
              .tooltip(`Fila: ${qCount} tarefa(s) aguardando agente livre. Clique para processar agora.`)
              .on_click(async (_e, cx) => {
                await this.runQueueCron(cx);
              })
              .child(svg("mods/todos/assets/sync.svg").size(11).text_color(t.ansi3))
              .child(div().text_size(11).font_bold().text_color(t.ansi3).child(`Fila: ${qCount}`))
          );
        })
        .child(
          h_flex().id("btn-open-create-task").h(26).px(9).gap(5).rounded(6).cursor_pointer().items_center().justify_center()
            .bg(t.accent).hover((s) => s.opacity(0.88))
            .tooltip("Adicionar nova tarefa (Ctrl+N)")
            .on_click((_e, cx) => this.openCreateModal(cx))
            .child(svg("mods/workspace-chrome/plus.svg").size(11).text_color("#ffffff"))
            .child(div().text_size(11.5).font_semibold().text_color("#ffffff").child("Nova Tarefa"))
        )
        // Log and Sync for the project you're in (whichever tab shows).
        .when(hereOk, (el) => {
          const l = this.lists[hereSlug] ?? { folder: this.here, opts: defOpts() }, o = l.opts;
          const logTip = `Log: os agentes registram automaticamente o que você pedir na lista de tarefas${o.sync ? " e no TODO.md" : ""}`;
          const syncTip = `Sync: sincroniza as tarefas automaticamente em tempo real com o arquivo TODO.md do projeto`;
          return el.child(toggle("log", "Log", "mods/todos/assets/log.svg", o.log, logTip, (cx) => this.setOpt(l.folder, "log", !o.log, cx)))
            .child(toggle("link", "Sync", "mods/todos/assets/sync.svg", o.sync, syncTip, (cx) => this.setOpt(l.folder, "sync", !o.sync, cx)));
        }))
      .when(picks.length > 0, (el) => el.child(pickBar()))
      // Custom Card Filter Notification Banner
      .when(Boolean(this.customCardFilter !== null), (el) =>
        el.child(
          h_flex()
            .h(30)
            .px(12)
            .gap(8)
            .items_center()
            .bg(t.ansi4 + "15")
            .border_b(1)
            .border_color(t.ansi4 + "33")
            .child(svg("mods/todos/assets/tag.svg").size(11).text_color(t.ansi4))
            .child(
              div()
                .text_size(11)
                .text_color(t.foreground)
                .child(`Filtro customizado ativo (${effectiveCards.length} ${effectiveCards.length === 1 ? "card" : "cards"})`),
            )
            .child(div().flex_1())
            .child(
              h_flex()
                .h(22)
                .px(7)
                .gap(4)
                .rounded(4)
                .cursor_pointer()
                .items_center()
                .bg(t.accent + "22")
                .border_1()
                .border_color(t.accent + "55")
                .hover((s) => s.bg(t.accent + "38"))
                .tooltip(`Restaurar visualização dos cards vinculados ao Space ${activeSpace?.name || ""}`)
                .on_click((_e, cx) => this.resetCardFilterToSpace(cx))
                .child(svg("mods/todos/assets/star.svg").size(9).text_color(t.accent))
                .child(div().text_size(10.5).font_semibold().text_color(t.accent).child(`← Voltar para o Space (${activeSpace?.name || "Space"})`)),
            ),
        ),
      )
      // Agents don't know about the lists yet: one click sets them up.
      .when(!this.ruleOk, (el) => el.child(h_flex().id("todo-setup").mx(8).mb(4).px(10).py(6).gap(8).items_center().rounded(8).cursor_pointer()
        .bg(t.accent + "1f").hover((s) => s.bg(t.accent + "33")).text_size(12).text_color(t.foreground)
        .on_click((_e, cx) => this.setUpAgents(cx))
        .child(svg("mods/todos/assets/bot.svg").size(13).flex_none().text_color(t.accent))
        .child(div().flex_1().min_w(0).child("Permitir que agentes mantenham estas tarefas"))
        .child(div().flex_none().text_size(11.5).text_color(t.accent).child("Configurar"))))
      .child(
        v_flex().id("todo-scroll").flex_1().min_h(0).overflow_y_scrollbar().px(8).pb(8)
          // 1. If NO card is effective: require assigning or selecting a card!
          .when(effectiveCards.length === 0, (el) =>
            el.child(
              v_flex().id("todo-unassigned-card-prompt").size_full().items_center().justify_center().py(48).px(20).gap(12)
                .child(
                  div().size(44).rounded(22).bg(t.ansi3 + "1f").border_1().border_color(t.ansi3 + "55")
                    .flex().items_center().justify_center()
                    .child(svg("mods/todos/assets/tag.svg").size(20).text_color(t.ansi3))
                )
                .child(div().font_bold().text_size(14).text_color(t.foreground).child("Nenhum Card / Grupo selecionado"))
                .child(
                  div().text_size(12).text_color(t.muted).text_center().max_w(340)
                    .child("Vincule um Card ao Space ou use o gerenciador de cards para visualizar tarefas de qualquer grupo do projeto.")
                )
                .child(
                  h_flex().gap(8)
                    .child(
                      h_flex().id("btn-prompt-assign-card").h(32).px(12).rounded(7).cursor_pointer().items_center().gap(5)
                        .bg(t.accent).hover((s) => s.opacity(0.88))
                        .on_click((_e, _cx) => {
                          const s = spaces().find((x) => x.active);
                          if (s) {
                            openOverlay({ mod: "space-card", kind: "dialog", width: 460, height: 420, props: { space: s.id, folder: s.folder } });
                          }
                        })
                        .child(svg("mods/todos/assets/star.svg").size(12).text_color("#ffffff"))
                        .child(div().text_size(12).font_semibold().text_color("#ffffff").child("Vincular ao Space")),
                    )
                    .child(
                      h_flex().id("btn-prompt-browse-cards").h(32).px(12).rounded(7).cursor_pointer().items_center().gap(5)
                        .bg(t.raised).border_1().border_color(t.border).hover((s) => s.bg(t.hover))
                        .on_click((_e, cx) => this.openCardFilterModal(cx))
                        .child(svg("mods/todos/assets/tag.svg").size(12).text_color(t.ansi4))
                        .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Buscar outros Cards")),
                    ),
                )
            )
          )
          // 2. If card(s) are effective:
          .when(effectiveCards.length > 0, (el) =>
            el
              .when(effectiveCards.length > 1, (groupEl) =>
                groupEl.children(cardGroups.map(renderCardGroup))
              )
              .when(effectiveCards.length === 1, (singleEl) =>
                singleEl.children(list.flatMap(withStarter))
              )
              .when(!list.length && !done.length, (emptyEl) =>
                emptyEl.child(
                  v_flex().size_full().items_center().justify_center().py(36).px(16).gap(10)
                    .child(
                      div().size(40).rounded(20).bg(t.raised).border_1().border_color(t.border)
                        .flex().items_center().justify_center()
                        .child(svg("mods/todos/assets/star.svg").size(18).text_color(t.accent))
                    )
                    .child(div().font_semibold().text_size(13).text_color(t.foreground).child(`Nenhuma tarefa para ${effectiveCards.map(c => "#" + c).join(", ")}`))
                    .child(div().text_size(11.5).text_color(t.dim).child("Crie a primeira tarefa deste Card"))
                    .child(
                      h_flex().h(28).px(12).rounded(6).cursor_pointer().items_center().gap(5)
                        .bg(t.accent + "22").border_1().border_color(t.accent + "55")
                        .hover((s) => s.bg(t.accent + "33"))
                        .on_click((_e, cx) => this.openCreateModal(cx))
                        .child(svg("mods/workspace-chrome/plus.svg").size(11).text_color(t.accent))
                        .child(div().text_size(11.5).font_semibold().text_color(t.accent).child(`+ Nova Tarefa em #${effectiveCards[0]}`))
                    )
                )
              )
              .when(!list.length && done.length > 0, (emptyEl) =>
                emptyEl.child(
                  div().px(8).py(10).text_size(12).text_color(t.dim).child(`Todas as tarefas de ${effectiveCards.map(c => "#" + c).join(", ")} foram concluídas!`)
                )
              )
              .when(fromFile.items.length > 0, (fileEl) => fileEl
                .child(section("file", `Do arquivo ${fromFile.file}`, fromFile.items.length, !this.fileFolded, () => { this.fileFolded = !this.fileFolded; },
                  div().id("take-all").px(5).rounded(4).cursor_pointer().hover((x) => x.bg(t.raised).text_color(t.foreground)).child("Adicionar todas")
                    .on_click((_e, cx) => { cx.stop_propagation(); this.take(focusFolder, fromFile.items, cx); })))
                .children(this.fileFolded ? [] : fromFile.items.flatMap((text, i) => [h_flex().id(`file-${i}`).min_h(30).px(8).gap(8).items_center().rounded(8).hover((x) => x.bg(t.hover))
                  .on_hover((on, cx) => { const k = `file:${i}`; this.hover = on ? k : this.hover === k ? null : this.hover; cx.notify(); })
                  .child(div().id(`take-${i}`).size(14).flex_none().rounded(7).border_1().border_color(t.input).cursor_pointer()
                    .flex().items_center().justify_center().hover((x) => x.border_color(this.color(focusFolder, t)))
                    .child(svg("mods/workspace-chrome/plus.svg").size(9).text_color(t.muted))
                    .on_click((_e, cx) => this.take(focusFolder, [text], cx)))
                  .child(div().flex_1().min_w(0).text_size(13).line_height("18px").text_color(t.muted).when(this.hover !== `file:${i}`, (fel) => fel.truncate()).when(this.hover === `file:${i}`, (fel) => fel.whitespace_normal().py(5)).child(text))
                  .when((this.hover === `file:${i}` || this.startFor === `file:${i}`) && this.agentChoices.length > 0, (fel) => fel.child(div().id(`fstart-${i}`).size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
                    .when(this.startFor === `file:${i}`, (fel2) => fel2.bg(t.selected))
                    .hover((x) => x.bg(t.raised)).on_click((_e, cx) => { this.pickOpen = false; this.startFor = this.startFor === `file:${i}` ? null : `file:${i}`; cx.notify(); })
                    .child(svg("mods/todos/assets/bot.svg").size(12).text_color(t.muted))))
                  .when(this.hover === `file:${i}`, (fel) => fel.child(div().id(`skip-${i}`).size(18).flex_none().flex().items_center().justify_center().rounded(4).cursor_pointer()
                    .hover((x) => x.bg(t.raised)).tooltip(`Remover de ${fromFile.file ?? "TODO.md"}`).on_click((_e, cx) => this.dropFromFile(focusFolder, text, cx))
                    .child(svg("mods/workspace-chrome/x.svg").size(11).text_color(t.muted)))),
                  ...(this.startFor === `file:${i}` ? [starter({ text, folder: focusFolder }, (a, cx, running) => this.startFromFile(a, focusFolder, text, cx, running))] : [])])))
              .when(done.length > 0, (doneEl) => doneEl
                .child(section("done", "Concluídas", done.length, !this.doneFolded, () => { this.doneFolded = !this.doneFolded; },
                  div().id("done-clear").px(5).rounded(4).cursor_pointer().text_color(this.clearArmed ? t.ansi1 : t.dim).hover((s) => s.bg(t.raised).text_color(t.foreground))
                    .on_click((_e, cx) => {
                      cx.stop_propagation();
                      if (!this.clearArmed) { this.clearArmed = true; cx.spawn(async (cx) => { await cx.sleep(3000); this.clearArmed = false; cx.notify(); }); }
                      else { this.clearArmed = false; for (const slug of new Set(done.map((x) => x.slug))) this.change(slug, (items) => items.filter((y) => !y.done), cx); }
                      cx.notify();
                    })
                    .child(this.clearArmed ? `Limpar ${done.length}?` : "Limpar")))
                .children(this.doneFolded ? [] : done.slice(0, this.doneShown ?? 5).map(row))
                .when(!this.doneFolded && done.length > 5, (doneEl2) => doneEl2.child(h_flex().mx(4).mt(2).gap(2)
                  .when(done.length > (this.doneShown ?? 5), (moreEl) => moreEl.child(more("done-more", `Mostrar mais ${Math.min(10, done.length - (this.doneShown ?? 5))}`, () => { this.doneShown = (this.doneShown ?? 5) + 10; })))
                  .when((this.doneShown ?? 5) > 5, (lessEl) => lessEl.child(more("done-less", "Mostrar menos", () => { this.doneShown = 5; }))))))
          )
        )
      )
      .when(Boolean(this.showCardFilterModal), (el) => el.child(this.renderCardFilterModal(t, cx)))
      .when(Boolean(this.showCreateModal), (el) => el.child(this.renderCreateModal(t, cx)))
      .when(Boolean(!this.showCreateModal && !this.showCardFilterModal && this.detailTask && this.lists[this.detailTask.slug]?.items?.[this.detailTask.i]), (el) => el.child(this.renderDetailModal(t, cx)));
  }
}
