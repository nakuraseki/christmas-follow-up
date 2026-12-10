/**
 * Petits outils pour manipuler la page.
 */

/** Raccourci pour document.querySelector. */
export const $ = (selector) => document.querySelector(selector);

/**
 * Remplit une liste déroulante.
 * @param {HTMLSelectElement} select
 * @param {Array<{value: string, label: string}>} options
 * @param {string} [selected] valeur à sélectionner
 */
export function fillSelect(select, options, selected) {
  select.innerHTML = '';
  for (const { value, label } of options) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
  if (selected !== undefined) select.value = String(selected);
}
