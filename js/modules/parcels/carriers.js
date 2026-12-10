/**
 * Transporteurs connus et liens de suivi.
 *
 * Ce module est volontairement indépendant du reste de l'application :
 * il n'importe rien venant des cadeaux ni de Noël, pour pouvoir être réutilisé tel quel
 * dans une autre application (voir docs/ARCHITECTURE.md).
 */

/** @type {Array<{key: string, label: string, trackingUrl: string}>} */
export const CARRIERS = [
  { key: '', label: '—', trackingUrl: '' },
  { key: 'colissimo', label: 'Colissimo', trackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=' },
  {
    key: 'chronopost',
    label: 'Chronopost',
    trackingUrl: 'https://www.chronopost.fr/tracking-no-powerpage?listeNumbersSelected=',
  },
  {
    key: 'mondial',
    label: 'Mondial Relay',
    trackingUrl: 'https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=',
  },
  { key: 'ups', label: 'UPS', trackingUrl: 'https://www.ups.com/track?tracknum=' },
  { key: 'dhl', label: 'DHL', trackingUrl: 'https://www.dhl.com/fr-fr/home/tracking.html?tracking-id=' },
  { key: 'fedex', label: 'FedEx', trackingUrl: 'https://www.fedex.com/fedextrack/?trknbr=' },
  { key: 'gls', label: 'GLS', trackingUrl: 'https://gls-group.com/FR/fr/suivi-colis?match=' },
  { key: 'autre', label: 'Autre', trackingUrl: 'https://parcelsapp.com/fr/tracking/' },
];

/**
 * Adresse de la page de suivi d'un colis, ou chaîne vide si on ne peut pas la construire.
 * @param {string} carrierKey Clé du transporteur (ex. "colissimo")
 * @param {string} trackingNumber Numéro de suivi
 * @returns {string}
 */
export function trackingUrl(carrierKey, trackingNumber) {
  const carrier = CARRIERS.find((c) => c.key === carrierKey);
  const number = String(trackingNumber ?? '').trim();
  if (!carrier || !carrier.trackingUrl || !number) return '';
  return carrier.trackingUrl + encodeURIComponent(number);
}
