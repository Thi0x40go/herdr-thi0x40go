import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input } from "gpui-base";
import { spaces, shared } from "herdr";
import { parseCards } from "../cards.js";

export function renderCardFilterModal(todos, t, cx) {
  if (!todos.showCardFilterModal) return div();

  const allCards = todos.getAllProjectCards();
  const query = (todos.modalCardFilter ?? todos.modalCardSearchInput.value()).trim().toLowerCase().replace(/^#/, "");

  const filteredCards = allCards.filter((c) => {
    if (!query) return true;
    if (c.name.toLowerCase().includes(query)) return true;
    if (c.space?.name?.toLowerCase().includes(query)) return true;
    return false;
  });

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

  const currentSpaceGroup = filteredCards.filter((c) => c.space?.isCurrent);
  const otherSpaceGroup = filteredCards.filter((c) => c.space && !c.space.isCurrent);
  const noSpaceGroup = filteredCards.filter((c) => !c.space);

  const isAllSelected = filteredCards.length > 0 && filteredCards.every((c) => todos.modalSelectedCards.has(c.name));
  const selectedCount = todos.modalSelectedCards.size;
  const selectedTasksCount = allCards
    .filter((c) => todos.modalSelectedCards.has(c.name))
    .reduce((acc, c) => acc + c.open, 0);

  const toggleCard = (cardName) => {
    if (todos.modalSelectedCards.has(cardName)) {
      todos.modalSelectedCards.delete(cardName);
    } else {
      todos.modalSelectedCards.add(cardName);
    }
    cx.notify();
  };

  const cardRow = (c) => {
    const isSelected = todos.modalSelectedCards.has(c.name);
    return h_flex()
      .id(`modal-card-row-${c.name}`)
      .min_h(36)
      .px(10)
      .py(6)
      .gap(10)
      .items_center()
      .rounded(7)
      .cursor_pointer()
      .bg(isSelected ? t.accent + "18" : "#00000000")
      .border_1()
      .border_color(isSelected ? t.accent + "44" : "#00000000")
      .hover((s) => s.bg(isSelected ? t.accent + "26" : t.hover))
      .on_click((_e, _cx) => toggleCard(c.name))
      .child(
        div()
          .size(16)
          .rounded(5)
          .border_1()
          .border_color(isSelected ? t.accent : t.muted)
          .bg(isSelected ? t.accent : t.raised)
          .flex()
          .items_center()
          .justify_center()
          .when(isSelected, (el) =>
            el.child(svg("mods/workspace-chrome/check.svg").size(10).text_color("#ffffff"))
          )
      )
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(8)
          .items_center()
          .child(
            div()
              .text_size(13)
              .font_bold()
              .text_color(isSelected ? t.foreground : t.ansi6)
              .child(`#${c.name}`)
          )
          .child(
            div()
              .text_size(11)
              .text_color(t.dim)
              .child(`${c.open} ${c.open === 1 ? "aberta" : "abertas"}${c.done > 0 ? ` · ${c.done} conc.` : ""}`)
          )
      )
      .child(
        c.space?.isCurrent
          ? h_flex()
              .px(7)
              .py(2)
              .gap(5)
              .items_center()
              .rounded(5)
              .bg(t.accent + "22")
              .border_1()
              .border_color(t.accent + "55")
              .child(div().size(6).rounded(3).bg(t.accent))
              .child(div().text_size(10.5).font_semibold().text_color(t.accent).child(`Space atual (${c.space.name})`))
          : c.space
          ? h_flex()
              .px(7)
              .py(2)
              .gap(5)
              .items_center()
              .rounded(5)
              .bg(t.ansi4 + "1a")
              .border_1()
              .border_color(t.ansi4 + "44")
              .child(div().size(6).rounded(3).bg(t.ansi4))
              .child(div().text_size(10.5).font_medium().text_color(t.ansi4).child(`Space: ${c.space.name}`))
          : h_flex()
              .px(7)
              .py(2)
              .gap(5)
              .items_center()
              .rounded(5)
              .bg(t.raised)
              .border_1()
              .border_color(t.border)
              .child(div().size(6).rounded(3).bg(t.dim))
              .child(div().text_size(10.5).text_color(t.dim).child("Sem Space"))
      )
      // Botão de exclusão para cards sem tarefas abertas (não estão em uso)
      .when(c.open === 0, (el) =>
        el.child(
          todos.deleteCardArmed === c.name
            ? h_flex()
                .id(`btn-confirm-del-${c.name}`)
                .h(24)
                .px(6)
                .gap(4)
                .rounded(4)
                .items_center()
                .bg(t.ansi1 + "25")
                .border_1()
                .border_color(t.ansi1)
                .cursor_pointer()
                .hover((s) => s.bg(t.ansi1 + "40"))
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  todos.deleteUnusedCard(c.name, cx);
                })
                .child(svg("mods/todos/assets/trash.svg").size(11).text_color(t.ansi1))
                .child(div().text_size(10.5).font_bold().text_color(t.ansi1).child("Excluir?"))
                .child(
                  div()
                    .size(14)
                    .rounded(3)
                    .flex()
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .hover((s) => s.bg(t.raised))
                    .on_click((_e2, cx2) => {
                      cx2.stop_propagation();
                      todos.deleteCardArmed = null;
                      cx2.notify();
                    })
                    .child(svg("mods/workspace-chrome/x.svg").size(9).text_color(t.dim))
                )
            : div()
                .id(`btn-del-${c.name}`)
                .size(24)
                .rounded(5)
                .flex()
                .items_center()
                .justify_center()
                .cursor_pointer()
                .hover((s) => s.bg(t.ansi1 + "20"))
                .tooltip("Excluir card não utilizado")
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  todos.deleteCardArmed = c.name;
                  cx.notify();
                  cx.spawn(async (cx2) => {
                    await cx2.sleep(4000);
                    if (todos.deleteCardArmed === c.name) {
                      todos.deleteCardArmed = null;
                      cx2.notify();
                    }
                  });
                })
                .child(svg("mods/todos/assets/trash.svg").size(12).text_color(t.dim))
        )
      );
  };

  const sectionHeader = (title, count) =>
    h_flex()
      .pt(10)
      .pb(4)
      .px(6)
      .gap(6)
      .items_center()
      .child(div().text_size(11).font_bold().text_color(t.muted).child(title.toUpperCase()))
      .child(div().text_size(10).text_color(t.dim).child(`(${count})`))
      .child(div().flex_1().h(1).bg(t.border));

  const btn = (id, text, primary, action, icon = null) =>
    h_flex()
      .id(id)
      .h(30)
      .px(12)
      .items_center()
      .gap(5)
      .rounded(6)
      .border_1()
      .border_color(primary ? t.accent : t.border)
      .bg(primary ? t.accent : t.raised)
      .text_color(primary ? "#ffffff" : t.foreground)
      .text_size(12)
      .font_medium()
      .cursor_pointer()
      .hover((s) => s.opacity(0.88))
      .on_click(action)
      .when(Boolean(icon), (el) => el.child(svg(icon).size(11).text_color(primary ? "#ffffff" : t.muted)))
      .child(text);

  return div()
    .id("card-filter-modal-drawer")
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
        .child(
          h_flex()
            .id("btn-card-filter-back")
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
            .tooltip("Fechar e voltar para a lista (Esc)")
            .on_click((_e, cx) => todos.closeCardFilterModal(cx))
            .child(svg("mods/workspace-chrome/chevron-left.svg").size(13).text_color(t.accent))
            .child(div().text_size(12).font_semibold().text_color(t.accent).child("Voltar")),
        )
        .child(div().w(1).h(16).bg(t.border))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(svg("mods/todos/assets/tag.svg").size(14).text_color(t.accent))
            .child(div().font_semibold().text_size(13).child("Gerenciador de Cards / Visualização")),
        )
        .child(div().flex_1())
        .child(
          div()
            .id("btn-close-filter-modal-x")
            .size(24)
            .rounded(5)
            .flex()
            .items_center()
            .justify_center()
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => todos.closeCardFilterModal(cx))
            .child(svg("mods/workspace-chrome/x.svg").size(12).text_color(t.muted)),
        ),
    )
    // Controls & Search Bar
    .child(
      v_flex()
        .p(12)
        .pb(6)
        .gap(8)
        .flex_none()
        .border_b(1)
        .border_color(t.border)
        // Search input
        .child(
          h_flex()
            .h(34)
            .px(10)
            .rounded(7)
            .border_1()
            .border_color(t.border)
            .bg(t.raised)
            .items_center()
            .gap(6)
            .child(svg("mods/todos/assets/tag.svg").size(13).text_color(t.dim))
            .child(
              Input.new(todos.modalCardSearchInput)
                .flex_1()
                .h_full()
                .text_size(12.5)
                .text_color(t.foreground),
            )
            .when(Boolean(query), (el) =>
              el.child(
                div()
                  .size(18)
                  .rounded(4)
                  .cursor_pointer()
                  .flex()
                  .items_center()
                  .justify_center()
                  .hover((s) => s.bg(t.hover))
                  .on_click((_e, cx) => {
                    todos.modalCardFilter = "";
                    todos.modalCardSearchInput.set_value("");
                    todos.modalCardSearchInput.focus();
                    cx.notify();
                  })
                  .child(svg("mods/workspace-chrome/x.svg").size(10).text_color(t.muted)),
              ),
            ),
        )
        // Action pills
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .flex_wrap()
            .child(
              h_flex()
                .id("btn-modal-select-all")
                .h(24)
                .px(8)
                .rounded(5)
                .gap(4)
                .items_center()
                .cursor_pointer()
                .bg(isAllSelected ? t.accent + "28" : t.raised)
                .border_1()
                .border_color(isAllSelected ? t.accent : t.border)
                .hover((s) => s.border_color(t.accent))
                .on_click((_e, cx) => {
                  if (isAllSelected) {
                    filteredCards.forEach((c) => todos.modalSelectedCards.delete(c.name));
                  } else {
                    filteredCards.forEach((c) => todos.modalSelectedCards.add(c.name));
                  }
                  cx.notify();
                })
                .child(svg("mods/workspace-chrome/check.svg").size(10).text_color(isAllSelected ? t.accent : t.muted))
                .child(
                  div()
                    .text_size(11)
                    .font_medium()
                    .text_color(isAllSelected ? t.accent : t.foreground)
                    .child(isAllSelected ? "Desmarcar visíveis" : "Selecionar todos visíveis"),
                ),
            )
            .child(
              h_flex()
                .id("btn-modal-space-only")
                .h(24)
                .px(8)
                .rounded(5)
                .gap(4)
                .items_center()
                .cursor_pointer()
                .bg(t.raised)
                .border_1()
                .border_color(t.border)
                .hover((s) => s.border_color(t.accent))
                .on_click((_e, cx) => {
                  todos.modalSelectedCards = new Set(spaceLinkedCards);
                  cx.notify();
                })
                .child(svg("mods/todos/assets/star.svg").size(10).text_color(t.accent))
                .child(div().text_size(11).font_medium().text_color(t.foreground).child("Apenas Cards deste Space")),
            )
            .when(selectedCount > 0, (el) =>
              el.child(
                h_flex()
                  .id("btn-modal-clear-all")
                  .h(24)
                  .px(8)
                  .rounded(5)
                  .gap(4)
                  .items_center()
                  .cursor_pointer()
                  .bg(t.raised)
                  .border_1()
                  .border_color(t.border)
                  .hover((s) => s.border_color(t.ansi1))
                  .on_click((_e, cx) => {
                    todos.modalSelectedCards.clear();
                    cx.notify();
                  })
                  .child(div().text_size(11).font_medium().text_color(t.dim).child("Limpar seleção")),
              ),
            ),
        ),
    )
    // Card List
    .child(
      v_flex()
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(10)
        .gap(3)
        .when(filteredCards.length === 0, (el) =>
          el.child(
            v_flex()
              .size_full()
              .items_center()
              .justify_center()
              .py(30)
              .gap(6)
              .child(div().font_medium().text_size(13).text_color(t.muted).child("Nenhum card encontrado"))
              .child(div().text_size(11).text_color(t.dim).child(`Nenhum resultado para "${query}"`)),
          ),
        )
        .when(currentSpaceGroup.length > 0, (el) =>
          el
            .child(sectionHeader(`Cards vinculados a este Space (${activeSpace?.name || "Space"})`, currentSpaceGroup.length))
            .children(currentSpaceGroup.map(cardRow)),
        )
        .when(otherSpaceGroup.length > 0, (el) =>
          el
            .child(sectionHeader("Outros Cards com Space atribuído", otherSpaceGroup.length))
            .children(otherSpaceGroup.map(cardRow)),
        )
        .when(noSpaceGroup.length > 0, (el) =>
          el
            .child(sectionHeader("Cards sem Space atribuído (avulsos / backlog)", noSpaceGroup.length))
            .children(noSpaceGroup.map(cardRow)),
        ),
    )
    // Footer
    .child(
      h_flex()
        .h(48)
        .px(14)
        .items_center()
        .justify_between()
        .border_t(1)
        .border_color(t.border)
        .bg(t.raised + "44")
        .flex_none()
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(selectedCount > 0 ? t.accent : t.muted)
                .child(`${selectedCount} ${selectedCount === 1 ? "card selecionado" : "cards selecionados"}`),
            )
            .child(
              div()
                .text_size(11)
                .text_color(t.dim)
                .child(`(${selectedTasksCount} tarefas abertas)`),
            ),
        )
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(
              btn("btn-modal-reset-space", "Redefinir para o Space", false, (_e, cx) => todos.resetCardFilterToSpace(cx), "mods/todos/assets/star.svg"),
            )
            .child(
              btn("btn-modal-cancel", "Cancelar", false, (_e, cx) => todos.closeCardFilterModal(cx)),
            )
            .child(
              btn("btn-modal-apply", "✓ Visualizar Cards", true, (_e, cx) => todos.applyCardFilterModal(cx)),
            ),
        ),
    );
}
