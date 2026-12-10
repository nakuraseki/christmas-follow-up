/**
 * Fenêtres de saisie : cadeau, personne, synchro GitHub.
 *
 * Chaque fenêtre ne fait que lire et remplir son formulaire ; ce qu'il faut faire des données
 * est décidé par les fonctions reçues en paramètre (onSave, onDelete…), fournies par ui/app.js.
 */
import { STATUS, STATUSES, THEME_BACKGROUNDS } from '../config.js';
import { GIFT_FIELDS, shopFromUrl } from '../domain/gifts.js';
import { autoTextColor, backgroundColor, resolveTheme, textOptions, validTextKey } from '../domain/theme.js';
import { CARRIERS } from '../modules/parcels/index.js';
import { $, fillSelect } from './dom.js';

/* ---------------------------------------------------------------- Cadeau */

/** Champs dont le contenu est masqué (et grisé) en mode discret. */
const HIDDEN_WHEN_DISCREET = ['name', 'price', 'store', 'url', 'carrier', 'track', 'eta', 'notes'];

const PLACEHOLDERS = {
  name: 'Nom du cadeau',
  price: 'Prix',
  store: 'Magasin ou site',
  url: 'Lien du produit',
  track: 'N° de suivi',
  notes: 'Notes',
};

/**
 * @param {object} handlers
 * @param {() => Array} handlers.getPeople
 * @param {(id: number|null, input: object) => void} handlers.onSave
 * @param {(id: number, status: string) => void} handlers.onStatusOnly mode discret : seul le statut change
 * @param {(id: number) => boolean} handlers.onDelete demande confirmation ; renvoie vrai si le cadeau est supprimé
 * @param {(gift: object) => void} handlers.onDuplicate
 */
export function createGiftDialog({ getPeople, onSave, onStatusOnly, onDelete, onDuplicate }) {
  const dialog = $('#gdlg');
  let currentId = null;
  let currentGift = null;
  let discreet = false;

  fillSelect($('#f_status'), STATUSES.map((s) => ({ value: s.key, label: s.label })));
  fillSelect($('#f_carrier'), CARRIERS.map((c) => ({ value: c.key, label: c.label })));
  for (const [field, text] of Object.entries(PLACEHOLDERS)) $(`#f_${field}`).placeholder = text;

  // Magasin rempli automatiquement depuis le lien du produit (seulement s'il est vide).
  $('#f_url').addEventListener('change', () => {
    if (discreet || $('#f_store').value.trim()) return;
    $('#f_store').value = shopFromUrl($('#f_url').value);
  });

  $('#gcx').addEventListener('click', () => dialog.close());
  $('#gdel').addEventListener('click', () => {
    if (currentId !== null && onDelete(currentId)) dialog.close();
  });
  $('#gdup').addEventListener('click', () => {
    const gift = currentGift;
    dialog.close();
    if (gift) onDuplicate(gift);
  });
  $('#gok').addEventListener('click', () => {
    if (discreet) {
      if (currentId !== null) onStatusOnly(currentId, $('#f_status').value);
      dialog.close();
      return;
    }
    const input = Object.fromEntries(GIFT_FIELDS.map((field) => [field, $(`#f_${field}`).value]));
    if (!input.name.trim()) {
      $('#f_name').focus();
      return;
    }
    onSave(currentId, input);
    dialog.close();
  });

  return {
    /**
     * @param {object} options
     * @param {object} [options.gift] cadeau existant à modifier
     * @param {object} [options.draft] brouillon pré-rempli (copie d'un cadeau)
     * @param {number} [options.pid] personne pour un nouveau cadeau
     * @param {boolean} options.discreet
     */
    open({ gift = null, draft = null, pid = null, discreet: isDiscreet }) {
      currentGift = gift;
      currentId = gift ? gift.id : null;
      discreet = isDiscreet;
      const source = gift ?? draft ?? { pid, status: STATUS.idea, carrier: '' };

      fillSelect($('#f_pid'), getPeople().map((p) => ({ value: p.id, label: p.name })), source.pid);
      for (const field of GIFT_FIELDS) {
        if (field === 'pid') continue;
        $(`#f_${field}`).value = discreet && HIDDEN_WHEN_DISCREET.includes(field) ? '' : (source[field] ?? '');
      }
      for (const field of [...HIDDEN_WHEN_DISCREET, 'pid']) $(`#f_${field}`).disabled = discreet;

      $('#gdel').hidden = !gift || discreet;
      $('#gdup').hidden = !gift || discreet;
      $('#gt').textContent = gift ? 'Fiche du cadeau' : draft ? 'Copie du cadeau' : 'Nouveau cadeau';
      dialog.showModal();
      if (!gift) $('#f_name').focus();
    },
  };
}

/* ---------------------------------------------------------------- Personne */

/**
 * @param {object} handlers
 * @param {(id: number|null, input: {name: string, budget: string, bg: string, fg: string}) => void} handlers.onSave
 */
export function createPersonDialog({ onSave }) {
  const dialog = $('#pdlg');
  let currentId = null;
  let bg = '';
  let fg = 'auto';

  const defaultBg = THEME_BACKGROUNDS[0].key;

  /** Redessine les pastilles de couleur et l'aperçu. */
  function drawSwatches() {
    fg = validTextKey(bg, fg);
    $('#p_bgs').innerHTML = THEME_BACKGROUNDS.map(
      (b) =>
        `<button type="button" data-bg="${b.key === defaultBg ? '' : b.key}" aria-pressed="${(bg || defaultBg) === b.key}" title="${b.label}" style="background:${b.color};width:30px;padding:0"></button>`,
    ).join('');
    const background = backgroundColor(bg);
    $('#p_fgs').innerHTML = textOptions(bg)
      .map(
        (t) =>
          `<button type="button" data-fg="${t.key}" aria-pressed="${fg === t.key}"${t.enabled ? '' : ' disabled'} style="background:${background};color:${t.color || autoTextColor(background)}">${t.label}</button>`,
      )
      .join('');
    const theme = resolveTheme({ bg, fg });
    $('#p_prev').style.setProperty('--cbg', theme.bg);
    $('#p_prev').style.setProperty('--cfg', theme.fg);
  }

  dialog.addEventListener('click', (event) => {
    const swatch = event.target.closest('[data-bg],[data-fg]');
    if (!swatch) return;
    if ('bg' in swatch.dataset) bg = swatch.dataset.bg;
    else fg = swatch.dataset.fg;
    drawSwatches();
  });
  $('#pcx').addEventListener('click', () => dialog.close());
  $('#pok').addEventListener('click', () => {
    const name = $('#p_name').value.trim();
    if (!name) {
      $('#p_name').focus();
      return;
    }
    onSave(currentId, { name, budget: $('#p_bud').value, bg, fg });
    dialog.close();
  });

  return {
    /** @param {object|null} person personne à modifier, ou null pour une nouvelle */
    open(person) {
      currentId = person ? person.id : null;
      bg = person?.bg || '';
      fg = person?.fg || 'auto';
      $('#pt').textContent = person ? 'Modifier la personne' : 'Nouvelle personne';
      $('#p_name').value = person?.name ?? '';
      $('#p_bud').value = person?.budget || '';
      drawSwatches();
      dialog.showModal();
      $('#p_name').focus();
    },
  };
}

/* ---------------------------------------------------------------- Synchro GitHub */

/**
 * @param {object} handlers
 * @param {() => {repo?: string, token?: string}} handlers.getConfig
 * @param {(config: {repo: string, token: string}) => Promise<string|null>} handlers.onSave
 *        renvoie un message d'erreur à afficher, ou null si tout va bien
 */
export function createConfigDialog({ getConfig, onSave }) {
  const dialog = $('#cfgd');
  $('#c_x').addEventListener('click', () => dialog.close());
  $('#c_ok').addEventListener('click', async () => {
    const error = await onSave({ repo: $('#c_repo').value.trim(), token: $('#c_tok').value.trim() });
    $('#c_err').textContent = error ?? '';
    if (!error) dialog.close();
  });
  return {
    open() {
      const config = getConfig();
      $('#c_repo').value = config.repo || '';
      $('#c_tok').value = config.token || '';
      $('#c_err').textContent = '';
      dialog.showModal();
    },
  };
}
