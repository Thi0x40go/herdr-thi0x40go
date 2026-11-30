import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

export function renderMarkdownBlock(markdownText, t, customColors) {
  if (!markdownText) return div();
  const lines = markdownText.split("\n");
  const colors = customColors ?? {
    text: t.foreground,
    accent: t.accent,
    muted: t.muted,
    codeBg: t.raised,
    codeBorder: t.border,
    codeText: t.accent,
  };

  const renderTextPieces = (str, isHeader = false) => {
    const tokens = str.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
    if (tokens.length === 1 && !tokens[0].startsWith("`") && !tokens[0].startsWith("**")) {
      return div().w_full().text_size(12).line_height("18px").text_color(isHeader ? colors.accent : colors.text)
        .whitespace_normal().child(str);
    }
    return h_flex().w_full().flex_wrap().gap_x(2).gap_y(1).items_baseline()
      .children(tokens.map((tok) => {
        if (tok.startsWith("`") && tok.endsWith("`") && tok.length >= 2) {
          return div().font_family("JetBrains Mono").text_size(11).px(4).py(0.5).rounded(4)
            .bg(colors.codeBg).border_1().border_color(colors.codeBorder).text_color(colors.codeText).whitespace_normal().child(tok.slice(1, -1));
        }
        if (tok.startsWith("**") && tok.endsWith("**") && tok.length >= 4) {
          return div().font_bold().text_size(12).text_color(colors.accent).whitespace_normal().child(tok.slice(2, -2));
        }
        return div().text_size(12).line_height("18px").text_color(isHeader ? colors.accent : colors.text).whitespace_normal().child(tok);
      }));
  };

  return v_flex().w_full().gap(6).children(lines.map((l) => {
    const trimmed = l.trim();
    if (!trimmed) return div().h(4);

    if (trimmed.startsWith("# ")) {
      return div().w_full().mt(6).mb(2).font_bold().text_size(13.5).text_color(colors.text).whitespace_normal().child(trimmed.slice(2));
    }
    if (trimmed.startsWith("## ")) {
      return div().w_full().mt(4).mb(2).font_bold().text_size(12.5).text_color(colors.text).whitespace_normal().child(trimmed.slice(3));
    }
    if (trimmed.startsWith("### ")) {
      return div().w_full().mt(3).mb(1).font_semibold().text_size(12).text_color(colors.accent).whitespace_normal().child(trimmed.slice(4));
    }

    const labelMatch = /^\*\*([^*]+)\*\*:?\s*(.*)$/.exec(trimmed);
    if (labelMatch) {
      const label = labelMatch[1].trim();
      const rest = labelMatch[2].trim();
      if (!rest) {
        return div().w_full().mt(4).mb(1).font_bold().text_size(12).text_color(colors.accent).whitespace_normal().child(label);
      }
      return h_flex().w_full().gap(6).items_start()
        .child(div().font_bold().text_size(12).text_color(colors.accent).flex_none().child(label.endsWith(":") ? label : label + ":"))
        .child(
          div().flex_1().min_w(0).child(renderTextPieces(rest))
        );
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      return h_flex().w_full().gap(6).items_start().pl(2)
        .child(div().size(5).mt(6).rounded(9999).bg(colors.accent).flex_none())
        .child(
          div().flex_1().min_w(0).child(renderTextPieces(trimmed.slice(2)))
        );
    }

    const numMatch = /^(\d+)\.\s+(.*)$/.exec(trimmed);
    if (numMatch) {
      return h_flex().w_full().gap(6).items_start().pl(2)
        .child(div().text_size(11).font_family("JetBrains Mono").font_bold().text_color(colors.muted).flex_none().child(numMatch[1] + "."))
        .child(
          div().flex_1().min_w(0).child(renderTextPieces(numMatch[2]))
        );
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const cells = trimmed.split("|").slice(1, -1).map((c) => c.trim());
      if (cells.every((c) => /^[-:]+$/.test(c))) {
        return div().w_full().h(1).bg(colors.codeBorder).my(2);
      }
      return h_flex().w_full().gap(4).px(4).py(1).rounded(3).bg(colors.codeBg).border_1().border_color(colors.codeBorder)
        .children(cells.map((cell) =>
          div().flex_1().min_w(0).text_size(10.5).font_family("JetBrains Mono").truncate().text_color(colors.text).child(cell)
        ));
    }

    return div().w_full().child(renderTextPieces(l));
  }));
}
