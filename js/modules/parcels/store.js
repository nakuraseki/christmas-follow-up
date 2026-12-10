/**
 * Opérations sur une liste de colis.
 *
 * Toutes les fonctions reçoivent un « conteneur » : n'importe quel objet qui a un tableau `parcels`
 * (dans l'application Noël, c'est l'objet des données). Elles le modifient directement.
 *
 * Le module ne sait rien des cadeaux. Quand un statut change, setParcelStatus() le dit dans son résultat,
 * et c'est à l'application d'en tirer les conséquences (voir js/domain/shipping.js).
 */
import { defaultId, normalizeParcelInput } from './model.js';
import { isParcelStatus } from './status.js';

/** Trouve un colis par identifiant (undefined s'il n'existe pas). */
export function findParcel(container, id) {
  return container.parcels.find((p) => p.id === id);
}

/** Ajoute un colis et le renvoie. */
export function addParcel(container, input, makeId = defaultId) {
  const parcel = { id: makeId(), ...normalizeParcelInput(input) };
  container.parcels.push(parcel);
  return parcel;
}

/** Modifie les champs d'un colis (statut compris). Renvoie le colis, ou undefined s'il n'existe pas. */
export function updateParcel(container, id, input) {
  const parcel = findParcel(container, id);
  if (parcel) Object.assign(parcel, normalizeParcelInput({ ...parcel, ...input }));
  return parcel;
}

/** Supprime un colis. */
export function removeParcel(container, id) {
  container.parcels = container.parcels.filter((p) => p.id !== id);
}

/**
 * Change le statut d'un colis.
 * @returns {{id: number, from: string, to: string}|null} le changement effectué,
 *          ou null si rien n'a changé (colis inconnu, statut invalide ou identique)
 */
export function setParcelStatus(container, id, status) {
  const parcel = findParcel(container, id);
  if (!parcel || !isParcelStatus(status) || parcel.status === status) return null;
  const from = parcel.status;
  parcel.status = status;
  return { id, from, to: status };
}
