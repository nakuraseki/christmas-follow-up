/**
 * Commandes : un magasin, des frais, des colis, et dans les colis les cadeaux.
 *
 *   Commande  →  Colis (`parcel.orderId`)  →  Cadeaux (`gift.parcelId`)
 *
 * Règle de cohérence : un cadeau qui est dans un colis est dans la commande de ce colis
 * (`gift.orderId` = commande du colis). Un cadeau peut aussi être dans une commande sans colis
 * (« pas encore expédié »), ou n'être dans aucune commande.
 *
 * Les frais (livraison + autres) appartiennent à la commande : jamais dans le budget d'une personne.
 *
 * Les fonctions modifient `data` ; celles qui déplacent des cadeaux renvoient les identifiants de ceux dont
 * le statut a changé, comme shipping.js.
 */
import { newId } from '../lib/ids.js';
import { addParcel, findParcel, removeParcel } from '../modules/parcels/index.js';
import { applyParcelChoice, assignGift, giftsOf, orderIdOfParcel, parcelOf, pruneEmptyParcels } from './shipping.js';

/** Zones d'une commande autres que ses colis. */
export const ZONE = { unshipped: 'none', newParcel: 'new' };

const money = (value) => Math.max(0, parseFloat(value) || 0);

/** Nettoie la saisie d'une commande. */
export function normalizeOrderInput(input) {
  return {
    store: String(input.store ?? '').trim(),
    shipping: money(input.shipping),
    otherFees: money(input.otherFees),
    notes: String(input.notes ?? '').trim(),
  };
}

export function findOrder(data, id) {
  return data.orders.find((o) => o.id === id);
}

/** Identifiant de commande valide, ou null. */
const validOrderId = (data, orderId) => (orderId != null && findOrder(data, orderId) ? orderId : null);

export function addOrder(data, input, makeId = newId) {
  const order = { id: makeId(), ...normalizeOrderInput(input) };
  data.orders.push(order);
  return order;
}

export function updateOrder(data, id, input) {
  const order = findOrder(data, id);
  if (order) Object.assign(order, normalizeOrderInput(input));
  return order;
}

/** Supprime une commande. Ses colis et ses cadeaux sont conservés, simplement sans commande. */
export function removeOrder(data, id) {
  data.orders = data.orders.filter((o) => o.id !== id);
  for (const parcel of data.parcels) if (parcel.orderId === id) parcel.orderId = null;
  for (const gift of data.items) if (gift.orderId === id) gift.orderId = null;
  pruneEmptyParcels(data); // un colis vide n'a plus de raison d'exister sans commande
}

/** Frais d'une commande (livraison + autres). */
export const orderFees = (order) => order.shipping + order.otherFees;

/** Frais de toutes les commandes. */
export const totalFees = (data) => data.orders.reduce((total, o) => total + orderFees(o), 0);

/** Cadeaux d'une commande. */
export const giftsOfOrder = (data, orderId) => data.items.filter((i) => i.orderId === orderId);

const sumPrices = (gifts) => gifts.reduce((total, g) => total + (Number(g.price) || 0), 0);

/**
 * Ce que l'écran affiche pour une commande : ses colis (avec leurs cadeaux) et ses cadeaux pas encore expédiés.
 * @returns {{order: object, gifts: Array, giftTotal: number, fees: number,
 *            parcels: Array<{parcel: object, gifts: Array}>, unshipped: Array}}
 */
export function orderView(data, order) {
  const gifts = giftsOfOrder(data, order.id);
  return {
    order,
    gifts,
    giftTotal: sumPrices(gifts),
    fees: orderFees(order),
    parcels: data.parcels
      .filter((p) => orderIdOfParcel(data, p) === order.id)
      .map((parcel) => ({ parcel, gifts: giftsOf(data, parcel.id) })),
    unshipped: gifts.filter((g) => !parcelOf(data, g)),
  };
}

/** Ce qui n'est dans aucune commande : colis sans commande, et cadeaux sans commande ni colis. */
export function unorderedView(data) {
  return {
    parcels: data.parcels
      .filter((p) => orderIdOfParcel(data, p) === null)
      .map((parcel) => ({ parcel, gifts: giftsOf(data, parcel.id) })),
    loose: data.items.filter((g) => validOrderId(data, g.orderId) === null && !parcelOf(data, g)),
  };
}

/**
 * Met un cadeau dans une commande (null pour l'en retirer).
 * S'il est dans un colis d'une autre commande, il quitte ce colis.
 * @returns {number[]} cadeaux dont le statut a changé
 */
export function setGiftOrder(data, giftId, orderId) {
  const gift = data.items.find((i) => i.id === giftId);
  if (!gift) return [];
  const target = validOrderId(data, orderId);
  let changed = [];
  const parcel = parcelOf(data, gift);
  if (parcel && orderIdOfParcel(data, parcel) !== target) changed = assignGift(data, giftId, null);
  gift.orderId = target;
  return changed;
}

/**
 * Enregistre les liens d'un cadeau depuis sa fiche : sa commande, puis son colis.
 * Un colis qui n'est pas dans la commande choisie est ignoré (le cadeau n'a alors pas de colis).
 * @returns {number[]} cadeaux dont le statut a changé
 */
export function saveGiftLinks(data, giftId, orderId, parcelChoice, makeId = newId) {
  const changed = new Set(setGiftOrder(data, giftId, orderId));
  const gift = data.items.find((i) => i.id === giftId);
  let choice = parcelChoice;
  if (choice.mode === 'existing') {
    const parcel = findParcel(data, choice.parcelId);
    if (!parcel || orderIdOfParcel(data, parcel) !== (gift.orderId ?? null)) choice = { mode: 'none' };
  }
  applyParcelChoice(data, giftId, choice, makeId).forEach((id) => changed.add(id));
  return [...changed];
}

/** Crée un colis vide dans une commande (il attend ses cadeaux). */
export function addOrderParcel(data, orderId, makeId = newId) {
  const parcel = addParcel(data, {}, makeId);
  parcel.orderId = validOrderId(data, orderId);
  return parcel;
}

/** Supprime un colis : ses cadeaux restent dans la commande, « pas encore expédiés ». */
export function deleteParcel(data, parcelId) {
  const changed = giftsOf(data, parcelId).flatMap((g) => assignGift(data, g.id, null));
  removeParcel(data, parcelId);
  return changed;
}

/** Déplace un colis, avec tous ses cadeaux, dans une autre commande (null : sans commande). */
export function moveParcel(data, parcelId, orderId) {
  const parcel = findParcel(data, parcelId);
  if (!parcel) return;
  parcel.orderId = validOrderId(data, orderId);
  for (const gift of giftsOf(data, parcelId)) gift.orderId = parcel.orderId;
  pruneEmptyParcels(data);
}

/**
 * Déplace un cadeau vers une zone d'une commande (ou de « sans commande » avec orderId null).
 * @param {{orderId: number|null, zone: number|'none'|'new'}} target
 *        zone : identifiant d'un colis, ZONE.unshipped (dans la commande, sans colis) ou ZONE.newParcel
 * @returns {number[]} cadeaux dont le statut a changé
 */
export function moveGift(data, giftId, { orderId, zone }, makeId = newId) {
  const gift = data.items.find((i) => i.id === giftId);
  if (!gift) return [];
  const order = validOrderId(data, orderId);
  if (zone === ZONE.unshipped) {
    const changed = assignGift(data, giftId, null);
    gift.orderId = order;
    return changed;
  }
  if (zone === ZONE.newParcel) {
    const parcel = addOrderParcel(data, order, makeId);
    return assignGift(data, giftId, parcel.id);
  }
  return assignGift(data, giftId, zone); // le cadeau prend la commande du colis
}
