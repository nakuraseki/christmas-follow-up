/**
 * Colonnes des personnes et lignes de cadeaux (génération du HTML).
 *
 * Toute donnée saisie par l'utilisateur passe par escapeHtml().
 * En mode discret, les contenus sont remplacés par des indications (« Nom du cadeau », « Prix »…).
 */
import { isWebUrl } from '../domain/gifts.js';
import { isWrapped, statusLabel } from '../domain/status.js';
import { isThemed, paperFor, resolveTheme } from '../domain/theme.js';
import { escapeHtml, formatEuro, formatShortDate } from '../lib/format.js';
import { trackingUrl } from '../modules/parcels/index.js';

const plural = (n) => `${n} cadeau${n > 1 ? 'x' : ''}`;

/** Ligne d'un cadeau. */
function giftHtml({ item, late, parcel }, person, discreet) {
  const wrapped = isWrapped(item);
  const paper = wrapped ? paperFor(item, person) : null;
  const classes = ['gift', wrapped && `done wrap pt${paper.patternIndex}`, late && 'late'].filter(Boolean).join(' ');
  const style = paper ? ` style="--pa:${paper.background};--pb:${paper.pattern}"` : '';
  const ph = discreet ? ' ph' : '';

  const productLink = isWebUrl(item.url)
    ? discreet
      ? '<span class="dis" title="Lien du produit (masqué)">🔗</span>'
      : `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" title="Voir le produit">🔗</a>`
    : '';
  const tracking = parcel ? trackingUrl(parcel.carrier, parcel.number) : '';
  // En mode discret : bouton (pas de lien survolable, l'adresse contiendrait le numéro de suivi).
  const trackLink = tracking
    ? discreet
      ? `<button class="ic" data-act="tr" data-id="${item.id}" title="Suivre le colis">📦</button>`
      : `<a href="${escapeHtml(tracking)}" target="_blank" rel="noopener" title="Suivre le colis">📦</a>`
    : '';

  const date = parcel?.eta ? formatShortDate(parcel.eta) : '';
  const meta = discreet
    ? 'Magasin · date'
    : `${late ? '⚠️ ' : ''}${date}${item.store ? `${date ? ' · ' : ''}${escapeHtml(item.store)}` : ''}`;

  return `<div class="${classes}"${style} data-act="eg" data-id="${item.id}">
    <span class="name${ph}">${discreet ? '🎁 Nom du cadeau' : escapeHtml(item.name)}</span>
    <span class="price${ph}">${discreet ? 'Prix' : item.price ? formatEuro(item.price) : ''}</span>
    <span class="meta${ph}">${meta}</span>
    <span class="right">${productLink}${trackLink}<button class="pill" data-act="nx" data-id="${item.id}" title="Passer à l’étape suivante">${statusLabel(item.status)}</button></span>
  </div>`;
}

/** Une colonne (une personne). */
function columnHtml(column, discreet) {
  const { person, all, total, overBudget, budgetRatio, items } = column;
  const theme = resolveTheme(person);
  const themed = isThemed(person);
  const dis = discreet ? ' disabled' : '';
  const amount = discreet ? 'Total / budget' : formatEuro(total) + (person.budget ? ` / ${formatEuro(person.budget)}` : '');
  return `<section class="col${themed ? ' themed' : ''}"${themed ? ` style="--cbg:${theme.bg};--cfg:${theme.fg}"` : ''}>
    <div class="row"><h2>${escapeHtml(person.name)}</h2><span>
      <button class="ic" data-act="ep" data-id="${person.id}" title="Modifier"${dis}>✏️</button>
      <button class="ic" data-act="dp" data-id="${person.id}" title="Supprimer"${dis}>🗑️</button></span></div>
    <div class="row"><span class="price${discreet ? ' ph' : overBudget ? ' over' : ''}">${amount}</span><span class="meta">${plural(all.length)}</span></div>
    <div class="bar"><div class="${overBudget && !discreet ? 'over' : ''}" style="width:${budgetRatio * 100}%"></div></div>
    ${items.map((entry) => giftHtml(entry, person, discreet)).join('')}
    <button class="addg" data-act="ag" data-id="${person.id}"${dis}>+ Ajouter un cadeau</button>
  </section>`;
}

/**
 * HTML de toutes les colonnes.
 * @param {ReturnType<import('../domain/view.js').buildColumns>} columns
 * @param {{discreet: boolean, hasPeople: boolean}} options
 */
export function columnsHtml(columns, { discreet, hasPeople }) {
  if (!columns.length) {
    return `<div class="empty">${hasPeople ? 'Aucun résultat.' : 'Ajoute une première personne pour commencer 🎅'}</div>`;
  }
  return columns.map((column) => columnHtml(column, discreet)).join('');
}
