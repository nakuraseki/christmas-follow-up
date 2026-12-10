/**
 * Lien entre les cadeaux et les colis : c'est ici que vivent les règles de l'application Noël
 * qui relient les deux (le module colis, lui, ignore les cadeaux).
 *
 * Règles :
 *  - Quand un colis change de statut, ses cadeaux prennent le statut correspondant, en avant comme en arrière
 *    (Attendu → Commandé, Expédié → Expédié, Livré → Livré). Les cadeaux emballés ne bougent jamais.
 *  - Un cadeau rattaché à un colis prend le statut du colis.
 *  - Un cadeau sorti d'un colis repasse à « Commandé » s'il était expédié ou livré (jamais s'il est emballé).
 *  - Un colis sans cadeau disparaît, sauf s'il appartient à une commande (il attend alors ses cadeaux).
 *  - Un cadeau dans un colis est dans la commande de ce colis (`parcel.orderId`, voir orders.js).
 *
 * Les fonctions modifient `data` et renvoient la liste des identifiants de cadeaux dont le statut a changé,
 * pour que l'écran puisse écrire « 7 cadeaux mis à jour ».
 */
import { LATE_STATUSES, PARCEL_TO_GIFT_STATUS, STATUS } from '../config.js';
import {
  addParcel,
  findParcel,
  isParcelLate,
  removeParcel,
  setParcelStatus,
  updateParcel,
} from '../modules/parcels/index.js';
import { newId } from '../lib/ids.js';

/** Colis d'un cadeau (null s'il n'en a pas). */
export function parcelOf(data, item) {
  return item.parcelId == null ? null : (findParcel(data, item.parcelId) ?? null);
}

/** Cadeaux d'un colis. */
export function giftsOf(data, parcelId) {
  return data.items.filter((i) => i.parcelId === parcelId);
}

/** Livraison en retard : cadeau commandé ou expédié, dont le colis a dépassé sa date estimée sans être livré. */
export function isGiftLate(data, item, today) {
  const parcel = parcelOf(data, item);
  return Boolean(parcel) && LATE_STATUSES.includes(item.status) && isParcelLate(parcel, today);
}

/** Aligne un cadeau sur le statut d'un colis. Renvoie vrai si son statut a changé. */
function alignGift(item, parcelStatus) {
  if (item.status === STATUS.wrapped) return false;
  const target = PARCEL_TO_GIFT_STATUS[parcelStatus];
  if (!target || item.status === target) return false;
  item.status = target;
  return true;
}

/** Aligne tous les cadeaux d'un colis sur son statut. */
export function syncParcelGifts(data, parcelId) {
  const parcel = findParcel(data, parcelId);
  if (!parcel) return [];
  return giftsOf(data, parcelId)
    .filter((gift) => alignGift(gift, parcel.status))
    .map((gift) => gift.id);
}

/** Change le statut d'un colis et aligne ses cadeaux (en avant comme en arrière). */
export function changeParcelStatus(data, parcelId, status) {
  return setParcelStatus(data, parcelId, status) ? syncParcelGifts(data, parcelId) : [];
}

/** Commande d'un colis : son identifiant, ou null (pas de commande, ou commande supprimée). */
export function orderIdOfParcel(data, parcel) {
  return parcel.orderId != null && data.orders.some((o) => o.id === parcel.orderId) ? parcel.orderId : null;
}

/** Supprime les colis vides qui n'appartiennent à aucune commande. */
export function pruneEmptyParcels(data) {
  const used = new Set(data.items.map((i) => i.parcelId));
  for (const parcel of data.parcels.slice()) {
    if (!used.has(parcel.id) && orderIdOfParcel(data, parcel) === null) removeParcel(data, parcel.id);
  }
}

/**
 * Rattache un cadeau à un colis (ou le retire avec null).
 * @returns {number[]} le cadeau, s'il a changé de statut
 */
export function assignGift(data, giftId, parcelId) {
  const gift = data.items.find((i) => i.id === giftId);
  if (!gift) return [];
  const previous = gift.parcelId ?? null;
  const parcel = parcelId == null ? null : (findParcel(data, parcelId) ?? null);
  gift.parcelId = parcel ? parcel.id : null;
  if (parcel) gift.orderId = orderIdOfParcel(data, parcel); // le cadeau est dans la commande de son colis

  let changed = false;
  if (parcel) {
    if (parcel.id !== previous) changed = alignGift(gift, parcel.status);
  } else if (previous !== null && [STATUS.shipped, STATUS.delivered].includes(gift.status)) {
    gift.status = STATUS.ordered;
    changed = true;
  }
  pruneEmptyParcels(data);
  return changed ? [gift.id] : [];
}

/**
 * Applique le choix de colis fait dans la fiche d'un cadeau.
 *
 * @param {object} data
 * @param {number} giftId
 * @param {{mode: 'none'}
 *        | {mode: 'existing', parcelId: number, fields: object}
 *        | {mode: 'new', fields: object}} choice
 *        `fields` : { carrier, number, eta, status } (et label facultatif)
 * @param {() => number} [makeId]
 * @returns {number[]} identifiants des cadeaux dont le statut a changé
 */
export function applyParcelChoice(data, giftId, choice, makeId = newId) {
  const changed = new Set();
  const add = (ids) => ids.forEach((id) => changed.add(id));

  if (choice.mode === 'new') {
    const parcel = addParcel(data, choice.fields, makeId);
    parcel.orderId = data.items.find((i) => i.id === giftId)?.orderId ?? null; // le colis rejoint la commande du cadeau
    add(assignGift(data, giftId, parcel.id));
  } else if (choice.mode === 'existing' && findParcel(data, choice.parcelId)) {
    const { status, ...fields } = choice.fields;
    const parcel = findParcel(data, choice.parcelId);
    updateParcel(data, parcel.id, { ...fields, status: parcel.status }); // infos partagées par tous les cadeaux du colis
    add(changeParcelStatus(data, parcel.id, status)); // d'abord les autres cadeaux…
    add(assignGift(data, giftId, parcel.id)); // …puis celui-ci, au statut final du colis
  } else {
    add(assignGift(data, giftId, null));
  }
  return [...changed];
}
