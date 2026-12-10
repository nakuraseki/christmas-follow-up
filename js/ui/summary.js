/**
 * Bandeau du haut : progression, totaux, alerte de retard, compte à rebours.
 */
import { daysUntilChristmas } from '../lib/dates.js';
import { escapeHtml, formatEuro } from '../lib/format.js';
import { $ } from './dom.js';

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

/**
 * @param {ReturnType<import('../domain/view.js').summarize>} summary
 * @param {{discreet: boolean}} options
 */
export function renderSummary(summary, { discreet }) {
  $('#prog').textContent = `${summary.delivered} / ${summary.count}`;
  $('#pbar').style.width = `${summary.deliveredRatio * 100}%`;
  $('#wrap').textContent = `🎁 ${plural(summary.wrapped, 'emballé')}`;
  $('#wbar').style.width = `${summary.wrappedRatio * 100}%`;

  $('#tot').textContent = discreet
    ? 'Total / budgets'
    : formatEuro(summary.planned) + (summary.budget ? ` / ${formatEuro(summary.budget)}` : '');
  $('#bbar').style.width = `${summary.budgetRatio * 100}%`;
  $('#bbar').className = summary.overBudget && !discreet ? 'over' : '';

  $('#feebox').hidden = !summary.hasOrders;
  $('#fees').textContent = discreet ? 'Frais' : formatEuro(summary.fees);

  const late = summary.lateItems;
  $('#alert').hidden = !late.length;
  $('#alert').innerHTML = !late.length
    ? ''
    : discreet
      ? `⚠️ ${plural(late.length, 'livraison')} en retard`
      : `⚠️ Livraison en retard : ${late.map((i) => escapeHtml(i.name)).join(', ')}`;

  const days = daysUntilChristmas();
  $('#count').innerHTML = days > 0 ? `Noël dans <b>${days}</b> jour${days > 1 ? 's' : ''}` : 'Joyeux Noël ! 🎅';
}
