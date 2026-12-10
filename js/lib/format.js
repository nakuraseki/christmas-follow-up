/**
 * Formate un montant en euros (« 1 234,50 € »).
 * @param {number|string} amount
 * @returns {string}
 */
export function formatEuro(amount) {
  return (Number(amount) || 0).toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  });
}

/**
 * Formate une date AAAA-MM-JJ en « 24 déc. ».
 * @param {string} iso
 * @returns {string}
 */
export function formatShortDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/**
 * Formate une date AAAA-MM-JJ en « mer. 24 déc. » (jour de la semaine inclus).
 * @param {string} iso
 * @returns {string}
 */
export function formatLongDate(iso) {
  if (!iso) return '';
  return new Date(`${iso}T12:00`).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Échappe le texte avant de l'insérer dans du HTML.
 * À utiliser pour toute donnée saisie par l'utilisateur.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}
