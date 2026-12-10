/**
 * Point d'entrée public du module colis.
 * Les autres parties de l'application n'importent que depuis ce fichier.
 */
export { CARRIERS, trackingUrl } from './carriers.js';
export { PARCEL_STATUSES, PARCEL_STATUS, isParcelStatus, parcelStatusLabel } from './status.js';
export { normalizeParcelInput, parcelTitle, isParcelLate } from './model.js';
export { addParcel, findParcel, removeParcel, setParcelStatus, updateParcel } from './store.js';
