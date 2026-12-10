/**
 * Thème d'une colonne (fond + texte) et papier cadeau des cadeaux emballés.
 */
import {
  MIN_CONTRAST,
  PAPERS,
  PAPER_PATTERNS,
  PAPER_TO_AVOID,
  THEME_BACKGROUNDS,
  THEME_TEXTS,
} from '../config.js';

const DEFAULT_BACKGROUND = THEME_BACKGROUNDS[0];
const LIGHT_TEXT = '#f6efe0';
const DARK_TEXT = '#111111';

/** Luminance relative d'une couleur #rrggbb (formule WCAG). */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapport de contraste entre deux couleurs (de 1 à 21). */
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Couleur du fond choisi (ou du fond par défaut si inconnu). */
export function backgroundColor(bgKey) {
  return (THEME_BACKGROUNDS.find((b) => b.key === bgKey) ?? DEFAULT_BACKGROUND).color;
}

/** Texte le plus lisible (clair ou foncé) sur un fond donné. */
export function autoTextColor(background) {
  return contrast(background, LIGHT_TEXT) >= contrast(background, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;
}

/**
 * Couleurs effectives d'une personne : { bg, fg }.
 * @param {{bg?: string, fg?: string}} person
 */
export function resolveTheme(person) {
  const bg = backgroundColor(person.bg);
  const chosen = THEME_TEXTS.find((t) => t.key === person.fg && t.key !== 'auto');
  return { bg, fg: chosen ? chosen.color : autoTextColor(bg) };
}

/** La colonne a un thème personnalisé (sinon on garde l'apparence par défaut). */
export function isThemed(person) {
  return Boolean(person.bg || (person.fg && person.fg !== 'auto'));
}

/**
 * Couleurs de texte proposées pour un fond, avec celles qui seraient illisibles désactivées.
 * @returns {Array<{key: string, label: string, color: string, enabled: boolean}>}
 */
export function textOptions(bgKey) {
  const bg = backgroundColor(bgKey);
  return THEME_TEXTS.map((t) => ({
    ...t,
    color: t.color || autoTextColor(bg),
    enabled: t.key === 'auto' || contrast(bg, t.color) >= MIN_CONTRAST,
  }));
}

/** Renvoie la couleur de texte à garder si elle reste lisible (ou inconnue) sur ce fond, sinon "auto". */
export function validTextKey(bgKey, textKey) {
  const option = textOptions(bgKey).find((t) => t.key === textKey);
  return option && option.enabled ? textKey : 'auto';
}

/**
 * Papier cadeau d'un cadeau emballé : choisi de façon stable à partir de son identifiant,
 * en évitant la teinte de la colonne.
 * @returns {{background: string, pattern: string, patternIndex: number}}
 */
export function paperFor(item, person) {
  const base = item.id % PAPERS.length;
  const avoid = PAPER_TO_AVOID[person.bg || ''] ?? 1;
  const index = base === avoid ? (base + 1) % PAPERS.length : base;
  const [background, pattern] = PAPERS[index];
  return { background, pattern, patternIndex: Math.floor(item.id / 7) % PAPER_PATTERNS };
}
