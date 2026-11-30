import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, Textarea } from "gpui-base";
import { exec } from "herdr";
import { overdue } from "../parser.js";
import { renderMarkdownBlock } from "./markdown.js";

export function renderDetailModal(todos, t, cx) {
  if (!todos.detailTask) return div();
  const cur = todos.getDetailTask();
  if (!cur) {
    todos.detailTask = null;
    return null;
  }
  const { slug, i, task, folder } = cur;
  const key = `${slug}:${i}`;
  const prios = [
    { id: "Critical", label: "Crítica", col: "#ef4444" },
    { id: "High", label: "Alta", col: "#f59e0b" },
    { id: "Medium", label: "Média", col: "#3b82f6" },
    { id: "Low", label: "Baixa", col: "#64748b" },
    { id: null, label: "Nenhuma", col: t.dim },
  ];
  const subtasks = task.subtasks ?? [];
  const subDone = subtasks.filter((s) => s.done).length;
  const subTotal = subtasks.length;
  const pct = subTotal > 0 ? Math.round((subDone / subTotal) * 100) : 0;

  const visTasks = todos._currentVisibleTasks ?? [];
  const visIdx = visTasks.findIndex((x) => x.slug === slug && x.text === task.text);
  const hasVis = visIdx >= 0;
  const canPrev = hasVis ? visIdx > 0 : i > 0;
  const canNext = hasVis ? visIdx < visTasks.length - 1 : i < (todos.lists[slug]?.items ?? []).length - 1;
  const numDisplay = hasVis ? `#${visTasks[visIdx]?.displayIndex ?? (visIdx + 1)}` : `#${i + 1}`;
  const posDisplay = hasVis ? `${visIdx + 1}/${visTasks.length}` : `${i + 1}/${(todos.lists[slug]?.items ?? []).length}`;

  return div()
    .id("detail-modal-drawer")
    .absolute()
    .inset_0()
    .bg(t.background)
    .rounded(10)
    .border_1()
    .border_color(t.border)
    .shadow_lg()
    .overflow_hidden()
    .flex()
    .flex_col()
    // Header
    .child(
      h_flex()
        .h(46)
        .px(14)
        .items_center()
        .border_b(1)
        .border_color(t.border)
        .gap(10)
        .flex_none()
        // Highlighted Back button (primary way to close/return)
        .child(
          h_flex()
            .id("btn-modal-back")
            .h(28)
            .px(10)
            .rounded(6)
            .cursor_pointer()
            .items_center()
            .gap(5)
            .bg(t.accent + "22")
            .border_1()
            .border_color(t.accent + "55")
            .hover((s) => s.bg(t.accent + "38").border_color(t.accent))
            .tooltip("Voltar para a lista (Esc)")
            .on_click((_e, cx) => todos.closeDetailModal(cx))
            .child(svg("mods/workspace-chrome/chevron-left.svg").size(13).text_color(t.accent))
            .child(div().text_size(12).font_semibold().text_color(t.accent).child("Voltar")),
        )
        .child(div().w(1).h(16).bg(t.border))
        .child(div().font_semibold().text_size(12.5).child(`Tarefa ${numDisplay}`))
        .when(Boolean(folder || task.meta?.repo), (el) =>
          el.child(
            h_flex()
              .id("modal-header-repo-pill")
              .px(8)
              .py(1.5)
              .rounded(9999)
              .bg(todos.color(folder, t) + "22")
              .border_1()
              .border_color(todos.color(folder, t) + "44")
              .items_center()
              .gap(5)
              .tooltip(`Repositório: ${folder || ""}`)
              .child(div().size(6).rounded(9999).bg(todos.color(folder, t)))
              .child(
                div()
                  .text_size(10.5)
                  .font_semibold()
                  .text_color(todos.color(folder, t))
                  .child(task.meta?.repo || (folder ? todos.name(folder) : "")),
              ),
          ),
        )
        .child(div().flex_1())
        // Navigation Prev / Next (cleanly on the right)
        .child(
          h_flex()
            .items_center()
            .gap(3)
            .child(
              div()
                .id("btn-modal-prev")
                .size(26)
                .rounded(5)
                .flex()
                .items_center()
                .justify_center()
                .tooltip("Tarefa anterior")
                .when(canPrev, (b) =>
                  b
                    .cursor_pointer()
                    .hover((s) => s.bg(t.raised))
                    .on_click((_e, cx) => todos.navModalPrev(cx))
                    .child(svg("mods/workspace-chrome/chevron-left.svg").size(12).text_color(t.foreground)),
                )
                .when(!canPrev, (b) =>
                  b.opacity(0.3).child(svg("mods/workspace-chrome/chevron-left.svg").size(12).text_color(t.muted)),
                ),
            )
            .child(
              div()
                .text_size(11)
                .font_family("JetBrains Mono")
                .text_color(t.dim)
                .px(4)
                .child(posDisplay),
            )
            .child(
              div()
                .id("btn-modal-next")
                .size(26)
                .rounded(5)
                .flex()
                .items_center()
                .justify_center()
                .tooltip("Próxima tarefa")
                .when(canNext, (b) =>
                  b
                    .cursor_pointer()
                    .hover((s) => s.bg(t.raised))
                    .on_click((_e, cx) => todos.navModalNext(cx))
                    .child(svg("mods/workspace-chrome/chevron-right.svg").size(12).text_color(t.foreground)),
                )
                .when(!canNext, (b) =>
                  b.opacity(0.3).child(svg("mods/workspace-chrome/chevron-right.svg").size(12).text_color(t.muted)),
                ),
            ),
        ),
    )
    // Body (Scrollable with explicit ID)
    .child(
      v_flex()
        .id("modal-body-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(16)
        .gap(16)
        // Title row with main checkbox
        .child(
          h_flex()
            .gap(10)
            .items_start()
            .child(
              div()
                .id("modal-main-tick")
                .size(20)
                .mt(4)
                .rounded(6)
                .border(2)
                .cursor_pointer()
                .border_color(task.done ? t.ansi2 : t.muted)
                .when(task.done, (b) =>
                  b
                    .bg(t.ansi2)
                    .flex()
                    .items_center()
                    .justify_center()
                    .child(svg("mods/workspace-chrome/check.svg").size(12).text_color(t.background)),
                )
                .on_click((_e, cx) => todos.toggleModalTaskDone(cx)),
            )
            .child(
              div()
                .px(5)
                .py(1)
                .rounded(4)
                .bg(t.raised)
                .border_1()
                .border_color(t.border)
                .flex_none()
                .child(
                  div()
                    .text_size(11)
                    .font_family("JetBrains Mono")
                    .font_bold()
                    .text_color(t.accent)
                    .child(`#${i + 1}`),
                ),
            )
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(4)
                // Reading mode: Multi-line wrapped title with hover/click edit trigger
                .when(!todos.modalEditingTitle, (b) =>
                  b.child(
                    h_flex()
                      .w_full()
                      .items_start()
                      .justify_between()
                      .gap(8)
                      .child(
                        div()
                          .id("modal-title-view")
                          .flex_1()
                          .min_w(0)
                          .cursor_pointer()
                          .text_size(14)
                          .font_bold()
                          .line_height("20px")
                          .text_color(task.done ? t.dim : t.foreground)
                          .when(task.done, (st) => st.line_through())
                          .whitespace_normal()
                          .tooltip("Clique para editar o título")
                          .on_click((_e, cx) => {
                            todos.modalEditingTitle = true;
                            todos.modalTitleInput.set_value(task.text || "");
                            cx.notify();
                          })
                          .child(task.text),
                      )
                      .child(
                        div()
                          .id("btn-edit-title")
                          .size(24)
                          .rounded(5)
                          .cursor_pointer()
                          .flex_none()
                          .flex()
                          .items_center()
                          .justify_center()
                          .hover((s) => s.bg(t.raised))
                          .tooltip("Editar título")
                          .on_click((_e, cx) => {
                            todos.modalEditingTitle = true;
                            todos.modalTitleInput.set_value(task.text || "");
                            cx.notify();
                          })
                          .child(svg("mods/todos/assets/edit.svg").size(12).text_color(t.muted)),
                      ),
                  ),
                )
                // Editing mode: Input with Save and Cancel buttons
                .when(todos.modalEditingTitle, (b) =>
                  b.child(
                    h_flex()
                      .w_full()
                      .gap(6)
                      .items_center()
                      .child(
                        Input.new(todos.modalTitleInput)
                          .flex_1()
                          .h(32)
                          .px(8)
                          .rounded(6)
                          .border_1()
                          .border_color(t.accent)
                          .bg(t.background)
                          .text_size(13)
                          .font_medium()
                          .text_color(t.foreground),
                      )
                      .child(
                        div()
                          .h(30)
                          .px(10)
                          .rounded(6)
                          .bg(t.raised)
                          .cursor_pointer()
                          .flex()
                          .items_center()
                          .justify_center()
                          .hover((st) => st.bg(t.hover))
                          .on_click((_e, cx) => {
                            todos.modalEditingTitle = false;
                            cx.notify();
                          })
                          .child(div().text_size(11).text_color(t.muted).child("Cancelar")),
                      )
                      .child(
                        div()
                          .h(30)
                          .px(12)
                          .rounded(6)
                          .bg(t.accent)
                          .cursor_pointer()
                          .flex()
                          .items_center()
                          .justify_center()
                          .hover((st) => st.opacity(0.85))
                          .on_click((_e, cx) => todos.saveModalTitle(cx))
                          .child(div().text_size(11.5).font_semibold().text_color("#ffffff").child("Salvar")),
                      ),
                  ),
                )
                .when(task.done && Boolean(task.doneOn), (b) =>
                  b.child(div().text_size(10.5).text_color(t.dim).child(`Concluída: ${task.doneOn}`)),
                )
                .when(!task.done && Boolean(task.due), (b) =>
                  b.child(
                    div()
                      .text_size(10.5)
                      .text_color(overdue(task.due) ? t.ansi1 : t.dim)
                      .child(`Prazo: ${task.due}`),
                  ),
                ),
            ),
        )
        // Priority selector bar
        .child(
          v_flex()
            .gap(6)
            .child(div().text_size(11).font_semibold().text_color(t.muted).child("PRIORIDADE"))
            .child(
              h_flex()
                .gap(6)
                .flex_wrap()
                .children(
                  prios.map((pr) => {
                    const isCur = String(task.priority || "").toLowerCase() === String(pr.id || "").toLowerCase();
                    return h_flex()
                      .h(26)
                      .px(10)
                      .gap(4)
                      .items_center()
                      .rounded(9999)
                      .cursor_pointer()
                      .border_1()
                      .border_color(isCur ? pr.col : t.border)
                      .bg(isCur ? pr.col + "26" : t.raised + "55")
                      .hover((st) => st.bg(isCur ? pr.col + "33" : t.hover))
                      .on_click((_e, cx) => todos.setModalPrio(pr.id, cx))
                      .child(div().size(7).rounded(9999).bg(pr.col))
                      .child(div().text_size(11).font_semibold().text_color(isCur ? pr.col : t.muted).child(pr.label));
                  }),
                ),
            ),
        )
        // Card / Group row
        .child(
          v_flex()
            .gap(6)
            .child(div().text_size(11).font_semibold().text_color(t.muted).child("CARD / GRUPO"))
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  Input.new(todos.modalGroupInput)
                    .w(180)
                    .h(28)
                    .px(8)
                    .rounded(6)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(12)
                    .text_color(t.foreground),
                )
                .child(
                  div()
                    .h(28)
                    .px(10)
                    .rounded(6)
                    .bg(t.raised)
                    .border_1()
                    .border_color(t.border)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.hover))
                    .on_click((_e, cx) => todos.saveModalGroup(cx))
                    .child(div().text_size(11).text_color(t.foreground).child("Atualizar")),
                )
                .when(Boolean(task.group), (b) =>
                  b.child(
                    div()
                      .px(8)
                      .py(2)
                      .rounded(9999)
                      .bg(t.ansi6 + "22")
                      .border_1()
                      .border_color(t.ansi6 + "44")
                      .text_size(11)
                      .font_semibold()
                      .text_color(t.ansi6)
                      .child(`#${task.group}`),
                  ),
                ),
            ),
        )
        // Repositório / Projeto row & quick-select pills
        .child(
          v_flex()
            .gap(6)
            .child(
              h_flex()
                .justify_between()
                .items_center()
                .child(div().text_size(11).font_semibold().text_color(t.muted).child("REPOSITÓRIO / PROJETO"))
                .child(div().text_size(10.5).text_color(t.dim).child("Nome (ex: evah-v1) ou caminho (vazio = padrão)")),
            )
            .child(
              h_flex()
                .gap(8)
                .items_center()
                .flex_wrap()
                // Pill do repositório atual
                .child(
                  h_flex()
                    .id("modal-current-repo-pill")
                    .h(28)
                    .px(10)
                    .rounded(9999)
                    .items_center()
                    .gap(6)
                    .bg(todos.color(folder, t) + "22")
                    .border_1()
                    .border_color(todos.color(folder, t) + "55")
                    .tooltip(`Caminho: ${folder || "Padrão"}`)
                    .child(div().size(7).rounded(9999).bg(todos.color(folder, t)))
                    .child(
                      div()
                        .text_size(11.5)
                        .font_semibold()
                        .text_color(todos.color(folder, t))
                        .child(task.meta?.repo || (folder ? todos.name(folder) : "Padrão")),
                    ),
                )
                .child(
                  Input.new(todos.modalRepoInput)
                    .w(180)
                    .h(28)
                    .px(8)
                    .rounded(6)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(12)
                    .text_color(t.foreground),
                )
                .child(
                  div()
                    .id("btn-modal-save-repo")
                    .h(28)
                    .px(10)
                    .rounded(6)
                    .bg(t.raised)
                    .border_1()
                    .border_color(t.border)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.hover).border_color(t.accent))
                    .on_click((_e, cx) => todos.saveModalRepo(cx))
                    .child(div().text_size(11).text_color(t.foreground).child("Vincular")),
                )
                .child(
                  div()
                    .id("btn-modal-default-repo")
                    .h(28)
                    .px(8)
                    .rounded(6)
                    .bg(t.raised + "66")
                    .border_1()
                    .border_color(t.border)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.hover))
                    .tooltip("Redefinir para o repositório padrão / atual")
                    .on_click((_e, cx) => todos.setModalRepo("", cx))
                    .child(div().text_size(10.5).text_color(t.muted).child("Padrão")),
                ),
            )
            // Pills dos repositórios disponíveis para troca rápida com 1 clique
            .child(
              h_flex()
                .gap(6)
                .flex_wrap()
                .children(
                  todos.projectChoices(t).map((p) => {
                    const curName = task.meta?.repo || (folder ? todos.name(folder) : "");
                    const isCur = curName.toLowerCase() === p.name.toLowerCase();
                    return h_flex()
                      .id(`repo-pick-${p.name}`)
                      .h(24)
                      .px(8)
                      .rounded(9999)
                      .cursor_pointer()
                      .items_center()
                      .gap(5)
                      .border_1()
                      .border_color(isCur ? p.color : t.border)
                      .bg(isCur ? p.color + "26" : t.raised + "55")
                      .hover((st) => st.bg(isCur ? p.color + "38" : t.hover))
                      .on_click((_e, cx) => todos.setModalRepo(p.name, cx))
                      .child(div().size(6).rounded(9999).bg(p.color))
                      .child(div().text_size(11).font_semibold().text_color(isCur ? p.color : t.muted).child(p.name));
                  }),
                ),
            ),
        )
        // Description section (Markdown View + Textarea Edit)
        .child(
          v_flex()
            .w_full()
            .gap(6)
            .child(
              h_flex()
                .w_full()
                .items_center()
                .justify_between()
                .child(div().text_size(11).font_semibold().text_color(t.muted).child("DESCRIÇÃO & ESPECIFICAÇÕES"))
                .when(Boolean(task.description) && !todos.modalEditingDesc, (b) =>
                  b.child(
                    div()
                      .cursor_pointer()
                      .flex()
                      .items_center()
                      .gap(3)
                      .hover((s) => s.opacity(0.8))
                      .on_click((_e, cx) => {
                        todos.modalEditingDesc = true;
                        todos.modalDescTextarea.set_value(task.description || "");
                        cx.notify();
                      })
                      .child(svg("mods/todos/assets/edit.svg").size(10).text_color(t.accent))
                      .child(div().text_size(11).text_color(t.accent).child("Editar")),
                  ),
                ),
            )
            // Editing mode: Textarea with matching elegant green background
            .when(todos.modalEditingDesc, (b) =>
              b.child(
                v_flex()
                  .w_full()
                  .gap(6)
                  .p(8)
                  .rounded(8)
                  .border_1()
                  .border_color("#ffffff44")
                  .bg("#0c2818")
                  .child(
                    Textarea.new(todos.modalDescTextarea)
                      .w_full()
                      .min_h(220)
                      .h(320)
                      .px(8)
                      .py(6)
                      .rounded(6)
                      .border_1()
                      .border_color("#ffffff38")
                      .bg("#00000040")
                      .text_size(12)
                      .line_height("18px")
                      .text_color("#ffffff"),
                  )
                  .child(
                    h_flex()
                      .w_full()
                      .items_center()
                      .justify_between()
                      .px(2)
                      .child(
                        div()
                          .text_size(10.5)
                          .text_color("#86efac")
                          .child("Markdown (#, -, 1., **bold**, `code`)"),
                      )
                      .child(
                        h_flex()
                          .gap(6)
                          .items_center()
                          .child(
                            div()
                              .h(26)
                              .px(10)
                              .rounded(5)
                              .cursor_pointer()
                              .flex()
                              .items_center()
                              .justify_center()
                              .bg("#ffffff20")
                              .hover((s) => s.bg("#ffffff38"))
                              .on_click((_e, cx) => {
                                todos.modalEditingDesc = false;
                                cx.notify();
                              })
                              .child(div().text_size(11).text_color("#ffffff").child("Cancelar")),
                          )
                          .child(
                            div()
                              .h(26)
                              .px(12)
                              .rounded(5)
                              .bg("#16a34a")
                              .cursor_pointer()
                              .flex()
                              .items_center()
                              .justify_center()
                              .hover((s) => s.bg("#22c55e"))
                              .on_click((_e, cx) => todos.saveModalDesc(cx))
                              .child(div().text_size(11.5).font_semibold().text_color("#ffffff").child("Salvar")),
                          ),
                      ),
                  ),
              ),
            )
            // Reading mode: Formatted Markdown with green bg, white text, and white border
            .when(!todos.modalEditingDesc, (b) =>
              b.child(
                Boolean(task.description)
                  ? div()
                      .id("desc-markdown-box")
                      .w_full()
                      .min_h(220)
                      .max_h(440)
                      .overflow_y_scrollbar()
                      .overflow_x_hidden()
                      .p(12)
                      .rounded(8)
                      .border_1()
                      .border_color("#ffffff44")
                      .bg("#0c2818")
                      .cursor_pointer()
                      .tooltip("Clique para editar a descrição")
                      .on_click((_e, cx) => {
                        todos.modalEditingDesc = true;
                        todos.modalDescTextarea.set_value(task.description || "");
                        cx.notify();
                      })
                      .child(
                        renderMarkdownBlock(task.description, t, {
                          text: "#ffffff",
                          accent: "#4ade80",
                          muted: "#86efac",
                          codeBg: "#ffffff20",
                          codeBorder: "#ffffff40",
                          codeText: "#86efac",
                        }),
                      )
                  : div()
                      .w_full()
                      .h(38)
                      .px(12)
                      .rounded(6)
                      .border_1()
                      .border_dashed()
                      .border_color(t.border)
                      .cursor_pointer()
                      .flex()
                      .items_center()
                      .gap(6)
                      .hover((s) => s.border_color(t.accent).bg(t.raised + "44"))
                      .on_click((_e, cx) => {
                        todos.modalEditingDesc = true;
                        todos.modalDescTextarea.set_value("");
                        cx.notify();
                      })
                      .child(svg("mods/todos/assets/edit.svg").size(11).text_color(t.muted))
                      .child(
                        div()
                          .text_size(11.5)
                          .text_color(t.muted)
                          .child("+ Adicionar descrição / especificações em Markdown..."),
                      ),
              ),
            ),
        )
        // Subtasks section
        .child(
          v_flex()
            .gap(6)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(
                  div()
                    .text_size(11)
                    .font_semibold()
                    .text_color(t.muted)
                    .child(`SUBTAREFAS (${subDone}/${subTotal})`),
                )
                .when(subTotal > 0, (b) =>
                  b.child(div().text_size(10.5).text_color(t.dim).child(`${pct}% concluído`)),
                ),
            )
            // Progress bar
            .when(subTotal > 0, (b) =>
              b.child(
                div()
                  .h(4)
                  .w_full()
                  .rounded(9999)
                  .bg(t.raised)
                  .overflow_hidden()
                  .child(
                    div()
                      .h_full()
                      .w(`${pct}%`)
                      .bg(pct === 100 ? t.ansi2 : t.accent),
                  ),
              ),
            )
            // List of subtasks
            .when(subTotal > 0, (b) =>
              b.child(
                v_flex()
                  .gap(4)
                  .rounded(8)
                  .p(6)
                  .bg(t.raised + "33")
                  .border_1()
                  .border_color(t.border)
                  .children(
                    subtasks.map((s, si) =>
                      h_flex()
                        .id(`modal-sub-${si}`)
                        .min_h(26)
                        .px(6)
                        .py(2)
                        .gap(8)
                        .items_center()
                        .rounded(6)
                        .hover((st) => st.bg(t.hover))
                        .child(
                          div()
                            .size(14)
                            .rounded(4)
                            .border_1()
                            .cursor_pointer()
                            .border_color(s.done ? t.ansi2 : t.muted)
                            .when(s.done, (bx) =>
                              bx
                                .bg(t.ansi2)
                                .flex()
                                .items_center()
                                .justify_center()
                                .child(svg("mods/workspace-chrome/check.svg").size(8).text_color(t.background)),
                            )
                            .on_click((_e, cx) => todos.toggleModalSub(si, cx)),
                        )
                        .child(
                          div()
                            .flex_none()
                            .text_size(10)
                            .font_family("JetBrains Mono")
                            .text_color(t.dim)
                            .child(`#${i + 1}.${si + 1}`),
                        )
                        .child(
                          div()
                            .flex_1()
                            .min_w(0)
                            .truncate()
                            .text_size(12)
                            .text_color(s.done ? t.dim : t.foreground)
                            .when(s.done, (bx) => bx.line_through())
                            .child(s.text),
                        )
                        .child(
                          div()
                            .size(16)
                            .rounded(4)
                            .cursor_pointer()
                            .flex()
                            .items_center()
                            .justify_center()
                            .hover((st) => st.bg(t.raised))
                            .on_click((_e, cx) => todos.deleteModalSub(si, cx))
                            .child(svg("mods/workspace-chrome/x.svg").size(9).text_color(t.muted)),
                        ),
                    ),
                  ),
              ),
            )
            // Add subtask input
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  Input.new(todos.modalSubInput)
                    .flex_1()
                    .h(28)
                    .px(8)
                    .rounded(6)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(12)
                    .text_color(t.foreground),
                )
                .child(
                  div()
                    .h(28)
                    .px(10)
                    .rounded(6)
                    .bg(t.accent + "22")
                    .border_1()
                    .border_color(t.accent)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.accent + "44"))
                    .on_click((_e, cx) => todos.saveModalSub(cx))
                    .child(div().text_size(11.5).font_semibold().text_color(t.accent).child("+ Adicionar")),
                ),
            ),
        )
        // Links & URLs section
        .child(
          v_flex()
            .gap(6)
            .child(div().text_size(11).font_semibold().text_color(t.muted).child("LINKS & REFERÊNCIAS"))
            .when(Boolean(task.urls?.length), (b) =>
              b.child(
                h_flex()
                  .gap(6)
                  .flex_wrap()
                  .children(
                    (task.urls ?? []).map((u, ui) =>
                      h_flex()
                        .h(26)
                        .px(8)
                        .rounded(6)
                        .bg(t.background)
                        .border_1()
                        .border_color(t.border)
                        .gap(5)
                        .items_center()
                        .child(
                          h_flex()
                            .gap(4)
                            .items_center()
                            .cursor_pointer()
                            .on_click((_e, _cx) => {
                              exec("xdg-open", [u.url]).catch(() => null);
                            })
                            .child(svg("mods/todos/assets/link.svg").size(11).text_color(t.ansi4))
                            .child(div().text_size(11.5).text_color(t.ansi4).child(u.name || "link")),
                        )
                        .child(
                          div()
                            .size(14)
                            .rounded(3)
                            .cursor_pointer()
                            .flex()
                            .items_center()
                            .justify_center()
                            .hover((st) => st.text_color(t.ansi1))
                            .on_click((_e, cx) => todos.deleteModalLink(ui, cx))
                            .child(svg("mods/workspace-chrome/x.svg").size(8).text_color(t.muted)),
                        ),
                    ),
                  ),
              ),
            )
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .child(
                  Input.new(todos.modalLinkNameInput)
                    .w(100)
                    .h(26)
                    .px(6)
                    .rounded(5)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(11.5)
                    .text_color(t.foreground),
                )
                .child(
                  Input.new(todos.modalLinkUrlInput)
                    .flex_1()
                    .h(26)
                    .px(6)
                    .rounded(5)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(11.5)
                    .text_color(t.foreground),
                )
                .child(
                  div()
                    .h(26)
                    .px(9)
                    .rounded(5)
                    .bg(t.raised)
                    .border_1()
                    .border_color(t.border)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.hover).border_color(t.accent))
                    .on_click((_e, cx) => todos.saveModalLink(cx))
                    .child(div().text_size(11).text_color(t.accent).child("+ Link")),
                ),
            ),
        )
        // Tags section
        .child(
          v_flex()
            .gap(6)
            .child(div().text_size(11).font_semibold().text_color(t.muted).child("TAGS"))
            .child(
              h_flex()
                .gap(6)
                .flex_wrap()
                .items_center()
                .children(
                  (task.tags ?? []).map((tg) =>
                    h_flex()
                      .h(24)
                      .px(8)
                      .gap(4)
                      .items_center()
                      .rounded(9999)
                      .bg(t.raised)
                      .border_1()
                      .border_color(t.border)
                      .child(div().text_size(11).text_color(t.ansi6).child(`#${tg}`))
                      .child(
                        div()
                          .size(12)
                          .cursor_pointer()
                          .flex()
                          .items_center()
                          .justify_center()
                          .hover((st) => st.text_color(t.ansi1))
                          .on_click((_e, cx) => todos.deleteModalTag(tg, cx))
                          .child(svg("mods/workspace-chrome/x.svg").size(8).text_color(t.muted)),
                      ),
                  ),
                )
                .child(
                  Input.new(todos.modalTagInput)
                    .w(90)
                    .h(24)
                    .px(6)
                    .rounded(4)
                    .border_1()
                    .border_color(t.border)
                    .bg(t.background)
                    .text_size(11)
                    .text_color(t.foreground),
                )
                .child(
                  div()
                    .h(24)
                    .px(8)
                    .rounded(4)
                    .bg(t.raised)
                    .border_1()
                    .border_color(t.border)
                    .cursor_pointer()
                    .flex()
                    .items_center()
                    .justify_center()
                    .hover((st) => st.bg(t.hover))
                    .on_click((_e, cx) => todos.saveModalTag(cx))
                    .child(div().text_size(11).text_color(t.accent).child("+ Tag")),
                ),
            ),
        ),
    )
    // Footer
    .child(
      h_flex()
        .h(48)
        .px(16)
        .items_center()
        .border_t(1)
        .border_color(t.border)
        .bg(t.raised + "44")
        .gap(10)
        .flex_none()
        // Trash Delete Button (Icon with confirmation state)
        .child(
          h_flex()
            .id("btn-modal-delete")
            .h(32)
            .px(8)
            .rounded(6)
            .cursor_pointer()
            .items_center()
            .gap(5)
            .border_1()
            .border_color(todos.modalDeleteArmed ? t.ansi1 : t.border)
            .bg(todos.modalDeleteArmed ? t.ansi1 + "26" : t.background)
            .hover((s) => s.bg(t.ansi1 + "20").border_color(t.ansi1))
            .tooltip(todos.modalDeleteArmed ? "Clique novamente para confirmar a exclusão" : "Excluir tarefa")
            .on_click((_e, cx) => {
              if (!todos.modalDeleteArmed) {
                todos.modalDeleteArmed = true;
                cx.spawn(async (cx) => {
                  await cx.sleep(3000);
                  todos.modalDeleteArmed = false;
                  cx.notify();
                });
              } else {
                todos.deleteModalTask(cx);
              }
              cx.notify();
            })
            .child(svg("mods/todos/assets/trash.svg").size(14).text_color(todos.modalDeleteArmed ? t.ansi1 : t.muted))
            .when(todos.modalDeleteArmed, (b) =>
              b.child(div().text_size(11).font_semibold().text_color(t.ansi1).child("Confirmar?")),
            ),
        )
        // Run Agent Button (Modern styled button)
        .when(todos.agentChoices?.length > 0 && !task.done, (el) =>
          el.child(
            h_flex()
              .id("btn-modal-agent")
              .h(32)
              .px(12)
              .gap(6)
              .rounded(6)
              .cursor_pointer()
              .items_center()
              .justify_center()
              .bg(t.accent + "18")
              .border_1()
              .border_color(t.accent + "55")
              .hover((s) => s.bg(t.accent + "33").border_color(t.accent))
              .tooltip("Iniciar um agente autônomo nesta tarefa")
              .on_click((_e, cx) => {
                todos.closeDetailModal(cx);
                todos.startFor = key;
                cx.notify();
              })
              .child(svg("mods/todos/assets/bot.svg").size(13).text_color(t.accent))
              .child(div().text_size(11.5).font_semibold().text_color(t.accent).child("Executar Agente"))
              .child(svg("mods/workspace-chrome/chevron-right.svg").size(10).text_color(t.accent)),
          ),
        )
        // Queue Button
        .when(!task.done, (el) => {
          const isQueued = (todos.queueItems || []).some((it) => it.text === task.text && it.status === "queued");
          return el.child(
            h_flex()
              .id("btn-modal-queue")
              .h(32)
              .px(12)
              .gap(6)
              .rounded(6)
              .cursor_pointer()
              .items_center()
              .justify_center()
              .bg(isQueued ? t.ansi3 + "1c" : t.raised)
              .border_1()
              .border_color(isQueued ? t.ansi3 + "88" : t.border)
              .hover((s) => s.bg(isQueued ? t.ansi3 + "33" : t.hover))
              .tooltip(
                isQueued
                  ? "Tarefa já está na fila dos agentes. Clique para desenfileirar."
                  : "Adicionar esta tarefa na fila de execução automática (injetada quando um agente estiver idle)",
              )
              .on_click(async (_e, cx) => {
                if (isQueued) {
                  await todos.dequeueTask(task, cx);
                } else {
                  await todos.enqueueTask(task, cx);
                }
              })
              .child(svg("mods/todos/assets/sync.svg").size(12).text_color(isQueued ? t.ansi3 : t.muted))
              .child(
                div()
                  .text_size(11.5)
                  .font_semibold()
                  .text_color(isQueued ? t.ansi3 : t.foreground)
                  .child(isQueued ? "Na Fila" : "Enfileirar"),
              ),
          );
        })
        .child(div().flex_1())
        // Mark as Done / Open
        .child(
          h_flex()
            .h(32)
            .px(14)
            .rounded(6)
            .cursor_pointer()
            .items_center()
            .gap(6)
            .bg(task.done ? t.raised : t.ansi2 + "22")
            .border_1()
            .border_color(task.done ? t.border : t.ansi2)
            .hover((s) => s.bg(task.done ? t.hover : t.ansi2 + "38"))
            .on_click((_e, cx) => todos.toggleModalTaskDone(cx))
            .child(
              svg(task.done ? "mods/todos/assets/sync.svg" : "mods/workspace-chrome/check.svg")
                .size(12)
                .text_color(task.done ? t.muted : t.ansi2),
            )
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(task.done ? t.muted : t.ansi2)
                .child(task.done ? "Reabrir Tarefa" : "Concluir Tarefa"),
            ),
        ),
    );
}
