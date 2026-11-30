// Modal de Criar Nova Tarefa para o Herdr Todos
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, Textarea } from "gpui-base";
import { spaces, shared } from "herdr";
import { parseCards, normalizeCard } from "../cards.js";

export function renderCreateModal(todos, t, cx) {
  if (!todos.showCreateModal) return div();

  const prios = [
    { id: "Critical", label: "Crítica", col: "#ef4444" },
    { id: "High", label: "Alta", col: "#f59e0b" },
    { id: "Medium", label: "Média", col: "#3b82f6" },
    { id: "Low", label: "Baixa", col: "#64748b" },
    { id: null, label: "Nenhuma", col: t.dim },
  ];

  const availableProjects = Object.entries(todos.lists).map(([slug, l]) => ({
    slug,
    name: todos.name(l.folder),
    color: todos.color(l.folder, t),
  })).filter((p) => Boolean(p.name));

  const all = Object.values(todos.lists).flatMap((l) => l.items);
  const sc = shared("spaces.cards") ?? {};
  const cardSet = new Set(all.map((it) => it.group).filter(Boolean));
  if (sc.spaces) {
    Object.values(sc.spaces).forEach((c) => {
      if (c && c !== "none") parseCards(c).forEach((card) => cardSet.add(card));
    });
  }
  const existingCards = [...cardSet].sort();

  const activeSpace = spaces().find((s) => s.active);
  const linkedSpaceCards = parseCards(sc.spaces?.[activeSpace?.id] ?? "");

  const currentProject = todos.createProjectInput.value().trim();
  const currentGroup = todos.createGroupInput.value().trim();

  return div().id("create-modal-drawer").absolute().inset_0().bg(t.background).rounded(10)
    .border_1().border_color(t.border).shadow_lg().overflow_hidden().flex().flex_col()
    // Header
    .child(
      h_flex().h(46).px(14).items_center().border_b(1).border_color(t.border).gap(10).flex_none()
        .child(
          h_flex().id("btn-create-back").h(28).px(10).rounded(6).cursor_pointer().items_center().gap(5)
            .bg(t.accent + "22").border_1().border_color(t.accent + "55")
            .hover((s) => s.bg(t.accent + "38").border_color(t.accent))
            .tooltip("Cancelar e voltar para a lista (Esc)")
            .on_click((_e, cx) => todos.closeCreateModal(cx))
            .child(svg("mods/workspace-chrome/chevron-left.svg").size(13).text_color(t.accent))
            .child(div().text_size(12).font_semibold().text_color(t.accent).child("Voltar")),
        )
        .child(div().w(1).h(16).bg(t.border))
        .child(
          h_flex().gap(6).items_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(13).text_color(t.accent))
            .child(div().font_semibold().text_size(13).child("Criar Nova Tarefa")),
        )
        .child(div().flex_1())
        .child(
          div().px(6).py(2).rounded(5).text_size(11).text_color(t.dim).child("Enter para criar"),
        ),
    )
    // Scrollable Body
    .child(
      v_flex().id("create-modal-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(16).gap(16)
        // 1. Task Title
        .child(
          v_flex().gap(6)
            .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Título da Tarefa *"))
            .child(
              Input.new(todos.createTitleInput).h(36).px(10).rounded(8)
                .border_1().border_color(t.accent).bg(t.raised)
                .text_size(13).font_medium().text_color(t.foreground),
            ),
        )
        // 2. Project Selector
        .child(
          v_flex().gap(6)
            .child(
              h_flex().justify_between().items_center()
                .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Projeto"))
                .child(div().text_size(10.5).text_color(t.dim).child("Clique no projeto abaixo ou digite o nome")),
            )
            .child(
              Input.new(todos.createProjectInput).h(32).px(9).rounded(7)
                .border_1().border_color(t.border).bg(t.raised)
                .text_size(12.5).text_color(t.foreground),
            )
            .child(
              h_flex().gap(6).flex_wrap()
                .children(availableProjects.map((p) => {
                  const isPicked = currentProject.toLowerCase() === p.name.toLowerCase();
                  return h_flex().id(`pick-proj-${p.slug}`).h(24).px(8).rounded(9999).cursor_pointer().items_center().gap(5)
                    .border_1().border_color(isPicked ? p.color : t.border)
                    .bg(isPicked ? p.color + "22" : t.raised + "44")
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => {
                      todos.createProjectInput.set_value(p.name);
                      cx.notify();
                    })
                    .child(div().size(6).rounded(3).bg(p.color))
                    .child(div().text_size(11).font_medium().text_color(isPicked ? t.foreground : t.muted).child(p.name));
                })),
            ),
        )
        // 3. Card / Group & Priority Row
        .child(
          h_flex().gap(12).items_start()
            // Group / Card with Autocomplete Dropdown
            .child(
              v_flex().flex_1().min_w(0).gap(6)
                .child(
                  h_flex().justify_between().items_center()
                    .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Card / Grupo"))
                    .when(todos.createGroupDropdownOpen, (b) =>
                      b.child(
                        h_flex().gap(3).items_center().cursor_pointer()
                          .on_click((_e, cx) => {
                            todos.createGroupDropdownOpen = false;
                            cx.notify();
                          })
                          .child(svg("mods/workspace-chrome/chevron-up.svg").size(10).text_color(t.dim))
                          .child(div().text_size(10.5).text_color(t.dim).hover((s) => s.text_color(t.foreground)).child("Fechar sugestões"))
                      )
                    )
                )
                .when(linkedSpaceCards.length > 1, (b) =>
                  b.child(
                    h_flex().gap(5).items_center().flex_wrap()
                      .child(div().text_size(10.5).text_color(t.dim).child("Cards do Space:"))
                      .children(
                        linkedSpaceCards.map((c) => {
                          const isPicked = normalizeCard(currentGroup) === c;
                          return h_flex().h(22).px(7).rounded(5).cursor_pointer().items_center().gap(3)
                            .bg(isPicked ? t.ansi6 + "28" : t.raised).border_1().border_color(isPicked ? t.ansi6 : t.border)
                            .hover((s) => s.border_color(t.ansi6))
                            .on_click((_e, cx) => {
                              todos.createGroupInput.set_value(c);
                              todos.createGroupDropdownOpen = false;
                              cx.notify();
                            })
                            .child(div().text_size(10.5).font_semibold().text_color(isPicked ? t.ansi6 : t.muted).child(`#${c}`));
                        })
                      )
                  )
                )
                // Input Bar
                .child(
                  h_flex().h(32).px(8).rounded(7).border_1()
                    .border_color(todos.createGroupDropdownOpen ? t.accent : t.border)
                    .bg(t.raised).items_center().gap(5)
                    .child(div().text_size(12).font_semibold().text_color(t.ansi6).child("#"))
                    .child(Input.new(todos.createGroupInput).flex_1().h_full().text_size(12.5).text_color(t.foreground))
                    .when(Boolean(currentGroup), (b) =>
                      b.child(
                        div().id("btn-clear-group").size(18).rounded(4).cursor_pointer().flex().items_center().justify_center()
                          .hover((s) => s.bg(t.hover))
                          .tooltip("Limpar")
                          .on_click((_e, cx) => {
                            todos.createGroupInput.set_value("");
                            todos.createGroupDropdownOpen = true;
                            cx.notify();
                          })
                          .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted))
                      )
                    )
                    .child(
                      div().id("btn-toggle-group-dropdown").size(20).rounded(4).cursor_pointer().flex().items_center().justify_center()
                        .hover((s) => s.bg(t.hover))
                        .tooltip(todos.createGroupDropdownOpen ? "Ocultar sugestões" : "Mostrar sugestões de card")
                        .on_click((_e, cx) => {
                          todos.createGroupDropdownOpen = !todos.createGroupDropdownOpen;
                          cx.notify();
                        })
                        .child(svg(`mods/workspace-chrome/chevron-${todos.createGroupDropdownOpen ? "up" : "down"}.svg`).size(10).text_color(t.muted))
                    )
                )
                // Autocomplete dropdown (only visible when open)
                .when(todos.createGroupDropdownOpen, (el) => {
                  const query = currentGroup.toLowerCase().replace(/^#/, "").trim();
                  const matchingCards = existingCards.filter((c) => !query || c.toLowerCase().includes(query));
                  const exactMatch = existingCards.some((c) => c.toLowerCase() === query);

                  return el.child(
                    v_flex().id("group-autocomplete-menu")
                      .p(4).gap(2).rounded(7).border_1().border_color(t.border).bg(t.popover).shadow_lg()
                      .max_h(140).overflow_y_scrollbar()
                      .when(!exactMatch && query.length > 0, (box) =>
                        box.child(
                          h_flex().id("card-opt-custom").h(28).px(8).rounded(5).cursor_pointer().items_center().gap(6)
                            .bg(t.accent + "18")
                            .hover((s) => s.bg(t.accent + "2c"))
                            .on_click((_e, cx) => {
                              todos.createGroupInput.set_value(normalizeCard(currentGroup));
                              todos.createGroupDropdownOpen = false;
                              cx.notify();
                            })
                            .child(div().text_size(11).font_bold().text_color(t.accent).child("+"))
                            .child(div().text_size(11.5).font_semibold().text_color(t.accent).child(`Usar novo card #${normalizeCard(currentGroup)}`))
                        )
                      )
                      .children(matchingCards.slice(0, 10).map((c) => {
                        const isPicked = currentGroup.toUpperCase() === c.toUpperCase();
                        return h_flex().id(`card-opt-${c}`).h(28).px(8).rounded(5).cursor_pointer().items_center().justify_between()
                          .bg(isPicked ? t.ansi6 + "22" : "#00000000")
                          .hover((s) => s.bg(t.hover))
                          .on_click((_e, cx) => {
                            todos.createGroupInput.set_value(c);
                            todos.createGroupDropdownOpen = false;
                            cx.notify();
                          })
                          .child(
                            h_flex().gap(6).items_center()
                              .child(div().text_size(11).font_bold().text_color(t.ansi6).child("#"))
                              .child(div().text_size(12).font_medium().text_color(isPicked ? t.ansi6 : t.foreground).child(c))
                          )
                          .when(isPicked, (b) =>
                            b.child(div().text_size(11).font_semibold().text_color(t.ansi6).child("✓"))
                          );
                      }))
                      .when(matchingCards.length === 0 && !query, (box) =>
                        box.child(
                          div().px(8).py(6).text_size(11).text_color(t.dim).child("Nenhum card encontrado. Digite um nome.")
                        )
                      )
                  );
                }),
            )
            // Priority
            .child(
              v_flex().flex_none().gap(6)
                .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Prioridade"))
                .child(
                  h_flex().gap(4).items_center()
                    .children(prios.map((p) => {
                      const isPicked = todos.createPrioSelected === p.id;
                      return h_flex().id(`create-prio-${p.label}`).h(30).px(8).rounded(6).cursor_pointer().items_center().gap(5)
                        .border_1().border_color(isPicked ? p.col : t.border)
                        .bg(isPicked ? p.col + "25" : t.raised)
                        .hover((s) => s.bg(t.hover))
                        .on_click((_e, cx) => {
                          todos.createPrioSelected = p.id;
                          cx.notify();
                        })
                        .when(Boolean(p.id), (el) => el.child(div().size(6).rounded(3).bg(p.col)))
                        .child(div().text_size(11).font_medium().text_color(isPicked ? t.foreground : t.muted).child(p.label));
                    })),
                ),
            ),
        )
        // 4. Description (Markdown)
        .child(
          v_flex().gap(6)
            .child(
              h_flex().justify_between().items_center()
                .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Descrição & Detalhes (Markdown)"))
                .child(div().text_size(10.5).text_color(t.dim).child("Suporta formatação Markdown")),
            )
            .child(
              div().w_full().min_h(140).h(180).rounded(8).border_1().border_color("#ffffff44").bg("#0c2818").p(8).overflow_hidden()
                .child(
                  Textarea.new(todos.createDescTextarea)
                    .w_full().h_full().text_size(12.5).text_color("#ffffff"),
                ),
            ),
        )
        // 5. Initial Subtasks
        .child(
          v_flex().gap(6)
            .child(div().text_size(11.5).font_semibold().text_color(t.muted).child("Subtarefas (opcional)"))
            .child(
              h_flex().gap(6).items_center()
                .child(Input.new(todos.createSubInput).flex_1().h(30).px(8).rounded(6).border_1().border_color(t.border).bg(t.raised).text_size(12).text_color(t.foreground))
                .child(
                  h_flex().id("btn-add-create-sub").h(30).px(10).rounded(6).bg(t.raised).border_1().border_color(t.border).cursor_pointer().items_center().justify_center()
                    .hover((s) => s.bg(t.hover))
                    .on_click((_e, cx) => {
                      const val = todos.createSubInput.value().trim();
                      if (val) {
                        todos.createInitialSubs.push(val);
                        todos.createSubInput.set_value("");
                        cx.notify();
                      }
                    })
                    .child(div().text_size(11).font_medium().text_color(t.foreground).child("+ Adicionar")),
                ),
            )
            .when(todos.createInitialSubs.length > 0, (el) =>
              el.child(
                v_flex().gap(4).pt(2)
                  .children(todos.createInitialSubs.map((subText, sIdx) =>
                    h_flex().h(26).px(8).rounded(5).bg(t.raised).items_center().justify_between().gap(8)
                      .child(div().flex_1().truncate().text_size(11.5).text_color(t.foreground).child(`• ${subText}`))
                      .child(
                        div().id(`rm-sub-${sIdx}`).size(18).rounded(4).cursor_pointer().flex().items_center().justify_center()
                          .hover((s) => s.bg(t.hover))
                          .on_click((_e, cx) => {
                            todos.createInitialSubs.splice(sIdx, 1);
                            cx.notify();
                          })
                          .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted)),
                      ),
                  )),
              ),
            ),
        ),
    )
    // Footer
    .child(
      h_flex().h(52).px(16).items_center().border_t(1).border_color(t.border).justify_between().flex_none()
        .child(
          h_flex().id("btn-create-cancel").h(32).px(14).rounded(8).border_1().border_color(t.border).cursor_pointer().items_center().justify_center()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => todos.closeCreateModal(cx))
            .child(div().text_size(12).font_medium().text_color(t.muted).child("Cancelar")),
        )
        .child(
          h_flex().id("btn-create-submit").h(32).px(16).rounded(8).bg(t.accent).cursor_pointer().items_center().justify_center().gap(6)
            .hover((s) => s.opacity(0.88))
            .on_click((_e, cx) => todos.submitCreateModal(cx))
            .child(svg("mods/workspace-chrome/check.svg").size(13).text_color("#ffffff"))
            .child(div().text_size(12.5).font_semibold().text_color("#ffffff").child("Criar Tarefa")),
        ),
    );
}
