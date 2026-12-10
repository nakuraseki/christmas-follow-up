/**
 * Statuts d'un colis. Module indépendant : voir carriers.js.
 */

/** Étapes d'un colis, dans l'ordre. */
export const PARCEL_STATUSES = [
  { key: 'attendu', label: '⏳ Attendu' },
  { key: 'expedie', label: '🚚 Expédié' },
  { key: 'livre', label: '🏠 Livré' },
];

/** Clés des statuts, pour éviter les fautes de frappe. */
export const PARCEL_STATUS = { expected: 'attendu', shipped: 'expedie', delivered: 'livre' };

/** Le texte est un statut de colis valide. */
export function isParcelStatus(key) {
  return PARCEL_STATUSES.some((s) => s.key === key);
}

/** Libellé affiché d'un statut ("⏳ Attendu" si inconnu). */
export function parcelStatusLabel(key) {
  return (PARCEL_STATUSES.find((s) => s.key === key) ?? PARCEL_STATUSES[0]).label;
}
