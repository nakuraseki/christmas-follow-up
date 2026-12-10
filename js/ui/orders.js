/**
 * Onglet « Commandes » : Commande → Colis → Cadeaux (génération du HTML).
 *
 * Une carte par commande, plus une carte « Sans commande » qui contient tout ce qui n'est rangé nulle part
 * (colis sans commande, cadeaux sans commande ni colis) : tout se range ensuite en glisser-déposer.
 * Dans cet onglet, le statut du colis fait foi : les cadeaux n'affichent pas leur statut.
 *
 * Toute donnée saisie par l'utilisateur passe par escapeHtml().
 * En mode discret : magasin, montants, noms de cadeaux et numéros de colis sont remplacés par des indications ;
 * le prénom de la personne et sa couleur restent visibles ; tout est en lecture seule.
 */
import { STATUS } from '../config.js';
import { ZONE } from '../domain/orders.js';
import { isWrapped } from '../domain/status.js';
import { isThemed, resolveTheme } from '../domain/theme.js';
import { escapeHtml, formatEuro, formatShortDate } from '../lib/format.js';
import { PARCEL_STATUSES, parcelTitle, trackingUrl } from '../modules/parcels/index.js';

const plural = (n) => `${n} cadeau${n > 1 ? 'x' : ''}`;

/** Identifiant de commande dans le HTML : 'null' pour « sans commande ». */
const orderKey = (orderId) => String(orderId ?? 'null');
export const parseOrderKey = (key) => (key === 'null' ? null : Number(key));

const STATUS_ICON = { attendu: '⏳', expedie: '🚚', livre: '🏠' };

/** Ligne d'un cadeau : toute la ligne est aux couleurs de la personne, comme dans sa colonne. */
function giftRow(gift, people, discreet) {
  const person = people.find((p) => p.id === gift.pid);
  const style = person && isThemed(person) ? ` style="--cbg:${resolveTheme(person).bg};--cfg:${resolveTheme(person).fg}"` : '';
  const name = discreet ? '<span class="name ph">🎁 Nom du cadeau</span>' : `<span class="name">${escapeHtml(gift.name)}</span>`;
  const price = discreet ? '<span class="price ph">Prix</span>' : gift.price ? `<span class="price">${formatEuro(gift.price)}</span>` : '';
  return `<div class="og${isThemed(person ?? {}) ? ' themed' : ''}${isWrapped(gift) ? ' done' : ''}"${style}${discreet ? '' : ' draggable="true"'} data-act="eg" data-id="${gift.id}">
    <span>${name}<small class="who">${person ? escapeHtml(person.name) : ''}</small></span>
    <span class="right">${price}<button class="ic" data-act="mv" data-id="${gift.id}" title="Déplacer vers…"${discreet ? ' disabled' : ''}>⇄</button></span>
  </div>`;
}

/** Nom affiché d'un colis : celui qu'on lui a donné, sinon « Colis N ». */
const parcelName = (parcel, index, discreet = false) => (parcel.label && !discreet ? parcel.label : `Colis ${index + 1}`);

/** « UPS 1Z… » : transporteur et numéro, ou chaîne vide s'il n'y a rien à montrer. */
function trackingText(parcel) {
  const text = parcelTitle({ ...parcel, label: '' });
  return text === parcelTitle({}) ? '' : text;
}

/** Un colis : une boîte en carton avec son étiquette (statut, suivi) et ses cadeaux. */
function parcelBox({ parcel, gifts }, index, orderId, people, discreet) {
  const tracking = trackingUrl(parcel.carrier, parcel.number);
  const detail = discreet ? '' : trackingText(parcel);
  const options = PARCEL_STATUSES.map(
    (s) => `<option value="${s.key}"${s.key === parcel.status ? ' selected' : ''}>${s.label}</option>`,
  ).join('');
  const link = !tracking ? '' : discreet
    ? `<button class="ic" data-act="tr" data-id="${parcel.id}" title="Suivre le colis">🔗</button>`
    : `<a href="${escapeHtml(tracking)}" target="_blank" rel="noopener" title="Suivre le colis">🔗</a>`;
  const eta = parcel.eta && !discreet ? `<span class="meta">${formatShortDate(parcel.eta)}</span>` : '';
  const dis = discreet ? ' disabled' : '';
  return `<div class="zone parcel st-${parcel.status}" data-zone="${parcel.id}" data-order="${orderKey(orderId)}" data-parcel="${parcel.id}">
    <div class="zh">
      <span class="grip" title="Glisser le colis vers une autre commande"${discreet ? '' : ' draggable="true"'}>⠿</span>
      <span class="plabel">${STATUS_ICON[parcel.status]} ${escapeHtml(parcelName(parcel, index, discreet))}${detail ? ` <small>${escapeHtml(detail)}</small>` : ''}</span>${eta}
      <select data-act="ps" data-id="${parcel.id}" aria-label="Statut du colis"${dis}>${options}</select>
      ${link}<button class="ic" data-act="mk" data-id="${parcel.id}" title="Déplacer le colis vers…"${dis}>⇄</button>
      <button class="ic" data-act="ek" data-id="${parcel.id}" title="Modifier le colis"${dis}>✏️</button>
    </div>
    ${gifts.map((g) => giftRow(g, people, discreet)).join('') || '<span class="meta empty-parcel">Dépose des cadeaux ici</span>'}
  </div>`;
}

/** Zone des cadeaux pas encore dans un colis. */
function looseZone(gifts, orderId, label, people, discreet) {
  return `<div class="zone" data-zone="${ZONE.unshipped}" data-order="${orderKey(orderId)}">
    <div class="zh"><span>${label}</span></div>
    ${gifts.map((g) => giftRow(g, people, discreet)).join('') || '<span class="meta">Aucun cadeau</span>'}
  </div>`;
}

const newParcelZone = (orderId) =>
  `<div class="zone new" data-zone="${ZONE.newParcel}" data-order="${orderKey(orderId)}">＋ Déposer ici pour créer un colis</div>`;

/** Carte d'une commande. */
function orderCard(view, people, discreet) {
  const { order, gifts, giftTotal, fees, parcels, unshipped } = view;
  const dis = discreet ? ' disabled' : '';
  const title = discreet ? '🛒 Magasin' : `🛒 ${escapeHtml(order.store || 'Commande sans magasin')}`;
  const amounts = discreet
    ? '<span class="price ph">Montants</span>'
    : `<span class="price">${formatEuro(giftTotal)}</span> <span class="meta">+ ${formatEuro(fees)} de frais</span>`;
  const notes = order.notes && !discreet ? `<div class="meta">${escapeHtml(order.notes)}</div>` : '';
  return `<section class="ord" data-order="${order.id}">
    <div class="row"><h3 class="${discreet ? 'ph' : ''}">${title}</h3>
      <button class="ic" data-act="eo" data-id="${order.id}" title="Modifier la commande"${dis}>✏️</button></div>
    <div class="row"><span class="meta">${plural(gifts.length)}</span><span>${amounts}</span></div>
    ${notes}
    ${parcels.map((zone, i) => parcelBox(zone, i, order.id, people, discreet)).join('')}
    ${looseZone(unshipped, order.id, '🛍️ Pas encore expédié', people, discreet)}
    ${newParcelZone(order.id)}
    <div class="row cardacts">
      <button class="btn alt" data-act="np" data-id="${order.id}"${dis}>+ Colis vide</button>
    </div>
  </section>`;
}

/** Contenu du tiroir « Sans commande » : tout ce qui n'est rangé nulle part. */
function inboxCard({ parcels, loose }, people, discreet) {
  return `<section class="ord inbox" data-order="null">
    ${parcels.map((zone, i) => parcelBox(zone, i, null, people, discreet)).join('')}
    ${looseZone(loose, null, '🎁 Cadeaux sans colis', people, discreet)}
    ${newParcelZone(null)}
  </section>`;
}

/**
 * HTML de l'onglet.
 * @param {{orders: Array<ReturnType<import('../domain/orders.js').orderView>>,
 *          inbox: ReturnType<import('../domain/orders.js').unorderedView>}} views
 */
export function ordersHtml({ orders }, { people, discreet }) {
  if (!orders.length) return '<div class="empty">Aucune commande. Crée-en une, puis range-y tes cadeaux et tes colis avec le tiroir « Sans commande » 📦</div>';
  return orders.map((v) => orderCard(v, people, discreet)).join('');
}

/** Cadeaux sans commande ni colis, sans les idées ni les « à acheter » sauf si demandé. */
export function visibleInbox(inbox, showIdeas) {
  const hidden = [STATUS.idea, STATUS.toBuy];
  return showIdeas ? inbox : { ...inbox, loose: inbox.loose.filter((g) => !hidden.includes(g.status)) };
}

/** Nombre de cadeaux affichés dans le tiroir. */
export const inboxCount = (inbox) => inbox.loose.length + inbox.parcels.reduce((n, z) => n + z.gifts.length, 0);

/** HTML du tiroir « Sans commande ». */
export function drawerHtml(inbox, { people, discreet }) {
  return inboxCard(inbox, people, discreet);
}

/**
 * Destinations de « Déplacer vers… » pour un cadeau : toutes les commandes (colis, pas encore expédié,
 * nouveau colis) et « Sans commande ». La clé est `<commande>:<zone>`.
 */
export function giftMoveTargets(views, gift) {
  const targets = [];
  const add = (orderId, name, parcels, hasLoose) => {
    const prefix = `${name} · `;
    parcels.forEach(({ parcel }, i) => {
      targets.push({
        key: `${orderKey(orderId)}:${parcel.id}`,
        label: `${prefix}📦 ${parcelName(parcel, i)}${parcel.label && parcel.number ? ` (${parcel.number})` : ''}`,
        here: gift.parcelId === parcel.id,
      });
    });
    targets.push({
      key: `${orderKey(orderId)}:${ZONE.unshipped}`,
      label: `${prefix}${orderId === null ? '🎁 sans colis' : '🛍️ pas encore expédié'}`,
      here: hasLoose && gift.parcelId == null,
    });
    targets.push({ key: `${orderKey(orderId)}:${ZONE.newParcel}`, label: `${prefix}＋ nouveau colis`, here: false });
  };
  for (const view of views.orders) {
    const here = view.gifts.some((g) => g.id === gift.id);
    add(view.order.id, view.order.store || 'Commande sans magasin', view.parcels, here);
  }
  add(null, 'Sans commande', views.inbox.parcels, views.inbox.loose.some((g) => g.id === gift.id));
  return targets;
}

/** Destinations de « Déplacer le colis vers… » : toutes les commandes et « Sans commande ». */
export function parcelMoveTargets(views, parcelId) {
  const targets = views.orders.map((v) => ({
    key: orderKey(v.order.id),
    label: `🛒 ${v.order.store || 'Commande sans magasin'}`,
    here: v.parcels.some((z) => z.parcel.id === parcelId),
  }));
  targets.push({ key: 'null', label: '📥 Sans commande', here: views.inbox.parcels.some((z) => z.parcel.id === parcelId) });
  return targets;
}
