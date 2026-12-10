/**
 * Onglet « Commandes » : une carte par commande, avec ses cadeaux répartis par colis (génération du HTML).
 *
 * Toute donnée saisie par l'utilisateur passe par escapeHtml().
 * En mode discret : magasin, montants, noms de cadeaux et numéros de colis sont remplacés par des indications ;
 * la pastille de la personne reste visible ; tout est en lecture seule.
 */
import { ZONE } from '../domain/orders.js';
import { isWrapped, statusLabel } from '../domain/status.js';
import { isThemed, resolveTheme } from '../domain/theme.js';
import { escapeHtml, formatEuro, formatShortDate } from '../lib/format.js';
import { PARCEL_STATUSES, trackingUrl } from '../modules/parcels/index.js';

const plural = (n) => `${n} cadeau${n > 1 ? 'x' : ''}`;

/** Pastille au nom de la personne, dans la couleur de sa colonne. */
function personTag(person) {
  if (!person) return '';
  const style = isThemed(person) ? ` style="--cbg:${resolveTheme(person).bg};--cfg:${resolveTheme(person).fg}"` : '';
  return `<span class="ptag"${style}>${escapeHtml(person.name)}</span>`;
}

/** Ligne d'un cadeau dans une commande. */
function giftRow(gift, people, discreet) {
  const person = people.find((p) => p.id === gift.pid);
  const name = discreet ? '<span class="name ph">🎁 Nom du cadeau</span>' : `<span class="name">${escapeHtml(gift.name)}</span>`;
  const price = discreet ? '<span class="price ph">Prix</span>' : `<span class="price">${gift.price ? formatEuro(gift.price) : ''}</span>`;
  const dragging = discreet ? '' : ' draggable="true"';
  return `<div class="og${isWrapped(gift) ? ' done' : ''}"${dragging} data-act="eg" data-id="${gift.id}">
    <span>${name} ${personTag(person)}</span>
    <span class="right">${price}<span class="pill">${statusLabel(gift.status)}</span>
      <button class="ic" data-act="mv" data-id="${gift.id}" title="Déplacer vers…"${discreet ? ' disabled' : ''}>⇄</button></span>
  </div>`;
}

/** Zone d'un colis (en-tête avec statut et suivi + cadeaux). */
function parcelZone({ parcel, gifts }, index, order, people, discreet) {
  const tracking = trackingUrl(parcel.carrier, parcel.number);
  const detail = [parcel.label, parcel.carrier && parcel.number ? `${parcel.carrier.toUpperCase()} ${parcel.number}` : parcel.number]
    .filter(Boolean)
    .join(' · ');
  const options = PARCEL_STATUSES.map(
    (s) => `<option value="${s.key}"${s.key === parcel.status ? ' selected' : ''}>${s.label}</option>`,
  ).join('');
  const link = !tracking ? '' : discreet
    ? `<button class="ic" data-act="tr" data-id="${gifts[0].id}" title="Suivre le colis">🔗</button>`
    : `<a href="${escapeHtml(tracking)}" target="_blank" rel="noopener" title="Suivre le colis">🔗</a>`;
  const eta = parcel.eta && !discreet ? `<span class="meta">${formatShortDate(parcel.eta)}</span>` : '';
  return `<div class="zone" data-zone="${parcel.id}" data-order="${order.id}">
    <div class="zh"><span>📦 Colis ${index + 1}</span>
      ${detail && !discreet ? `<span class="meta">${escapeHtml(detail)}</span>` : ''}${eta}
      <select data-act="ps" data-id="${parcel.id}" aria-label="Statut du colis"${discreet ? ' disabled' : ''}>${options}</select>
      ${link}<button class="ic" data-act="ek" data-id="${parcel.id}" title="Modifier le colis"${discreet ? ' disabled' : ''}>✏️</button></div>
    ${gifts.map((g) => giftRow(g, people, discreet)).join('')}
  </div>`;
}

/** Carte d'une commande. */
function orderCard(view, people, discreet) {
  const { order, gifts, giftTotal, fees, parcels, unshipped } = view;
  const dis = discreet ? ' disabled' : '';
  const title = discreet ? '🛒 Magasin' : `🛒 ${escapeHtml(order.store || 'Commande sans magasin')}`;
  const amounts = discreet
    ? '<span class="price ph">Montants</span>'
    : `<span class="price">${formatEuro(giftTotal)}</span> <span class="meta">+ ${formatEuro(fees)} de frais</span>`;
  const notes = order.notes && !discreet ? `<div class="meta">${escapeHtml(order.notes)}</div>` : '';
  const unshippedGifts = unshipped.map((g) => giftRow(g, people, discreet)).join('');
  return `<section class="ord" data-order="${order.id}">
    <div class="row"><h3 class="${discreet ? 'ph' : ''}">${title}</h3>
      <button class="ic" data-act="eo" data-id="${order.id}" title="Modifier la commande"${dis}>✏️</button></div>
    <div class="row"><span class="meta">${plural(gifts.length)}</span><span>${amounts}</span></div>
    ${notes}
    ${parcels.map((zone, i) => parcelZone(zone, i, order, people, discreet)).join('')}
    <div class="zone" data-zone="${ZONE.unshipped}" data-order="${order.id}">
      <div class="zh"><span>🛍️ Pas encore expédié</span></div>
      ${unshippedGifts || '<span class="meta">Aucun cadeau</span>'}
    </div>
    <div class="zone new" data-zone="${ZONE.newParcel}" data-order="${order.id}">＋ Déposer ici pour créer un colis</div>
  </section>`;
}

/**
 * HTML de l'onglet.
 * @param {Array<ReturnType<import('../domain/orders.js').orderView>>} views
 */
export function ordersHtml(views, { people, discreet }) {
  if (!views.length) return '<div class="empty">Aucune commande. Crée-en une, puis rattache-y tes cadeaux depuis leur fiche 📦</div>';
  return views.map((view) => orderCard(view, people, discreet)).join('');
}

/** Destinations proposées par « Déplacer vers… » pour un cadeau d'une commande. */
export function moveTargets(view, gift) {
  const targets = view.parcels.map(({ parcel }, i) => ({
    zone: parcel.id,
    label: `📦 Colis ${i + 1}${parcel.number ? ` (${parcel.number})` : ''} · ${PARCEL_STATUSES.find((s) => s.key === parcel.status).label}`,
    here: gift.parcelId === parcel.id,
  }));
  targets.push({ zone: ZONE.unshipped, label: '🛍️ Pas encore expédié', here: !view.parcels.some((z) => z.parcel.id === gift.parcelId) });
  targets.push({ zone: ZONE.newParcel, label: '＋ Nouveau colis', here: false });
  return targets;
}
