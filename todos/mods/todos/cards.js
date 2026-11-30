// Cards and groups normalization, matching, and colors
import { shared } from "herdr";

export const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

export function hue(name) {
  let h = 0;
  for (const c of (name || "")) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const keys = Object.keys(MARK);
  return MARK[keys[h % keys.length]];
}

export function prioCol(p) {
  if (!p) return "#64748b";
  const norm = String(p).toLowerCase();
  if (norm === "critical" || norm === "p0" || norm === "urgent") return "#ef4444";
  if (norm === "high" || norm === "p1") return "#f59e0b";
  if (norm === "medium" || norm === "p2" || norm === "med") return "#3b82f6";
  if (norm === "low" || norm === "p3") return "#64748b";
  return "#64748b";
}

export function normalizeCard(str) {
  if (!str) return "";
  let c = str.trim().replace(/^#/, "").trim();
  const m = /^([a-zA-Z]{2,8})[-_ ]?([0-9]{2,6})$/i.exec(c);
  if (m) {
    return `${m[1].toUpperCase()}-${m[2]}`;
  }
  return c.toUpperCase();
}

export function parseCards(val) {
  if (!val) return [];
  if (Array.isArray(val)) {
    return [...new Set(val.map(normalizeCard).filter(Boolean))];
  }
  const str = String(val).trim();
  if (str === "none" || !str) return [];
  return [...new Set(str.split(/[,;\s]+/).map(normalizeCard).filter(Boolean))];
}

export function cardsMatch(a, b) {
  if (!a || !b) return false;
  const sa = String(a).trim().toUpperCase().replace(/^#/, "");
  const sb = String(b).trim().toUpperCase().replace(/^#/, "");
  if (sa === sb) return true;

  const normA = normalizeCard(sa);
  const normB = normalizeCard(sb);
  if (normA && normB && normA === normB) return true;

  const digitsA = sa.replace(/\D/g, "");
  const digitsB = sb.replace(/\D/g, "");
  if (digitsA && digitsB && digitsA === digitsB) {
    const isPureDigitsA = /^\d+$/.test(sa);
    const isPureDigitsB = /^\d+$/.test(sb);
    if (isPureDigitsA || isPureDigitsB) return true;
    const prefixA = sa.replace(/[-_ ]?[0-9]+$/, "");
    const prefixB = sb.replace(/[-_ ]?[0-9]+$/, "");
    if (!prefixA || !prefixB || prefixA === prefixB) return true;
  }

  if (sa.endsWith("-" + sb) || sb.endsWith("-" + sa)) return true;

  return false;
}

export function getTaskCard(x, cardList) {
  if (!x || !cardList || !cardList.length) return null;
  for (const card of cardList) {
    if (x.group && cardsMatch(x.group, card)) return card;
    if (cardsMatch(x.text, card)) return card;
    const cardInText = /\b(CARD|EVAH|TASK|PROJ|ISSUE)[-_ ]?([0-9]+)\b/i.exec(x.text);
    if (cardInText && cardsMatch(`${cardInText[1]}-${cardInText[2]}`, card)) return card;
  }
  return null;
}
