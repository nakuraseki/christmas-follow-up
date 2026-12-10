/**
 * JSON avec les clés triées : deux objets de même contenu donnent le même texte,
 * quel que soit l'ordre dans lequel leurs champs ont été créés.
 * @param {unknown} value
 * @returns {string}
 */
export function stableStringify(value) {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

/**
 * Copie profonde d'une donnée JSON.
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}
