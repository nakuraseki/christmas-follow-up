/**
 * Fenêtres de saisie : cadeau, personne, synchro GitHub.
 *
 * Chaque fenêtre ne fait que lire et remplir son formulaire ; ce qu'il faut faire des données
 * est décidé par les fonctions reçues en paramètre (onSave, onDelete…), fournies par ui/app.js.
 */
import { STATUS, STATUSES, THEME_BACKGROUNDS } from '../config.js';
import { GIFT_FIELDS, shopFromUrl } from '../domain/gifts.js';
import { autoTextColor, backgroundColor, resolveTheme, textOptions, validTextKey } from '../domain/theme.js';
import { CARRIERS, PARCEL_STATUSES } from '../modules/parcels/index.js';
import { escapeHtml } from '../lib/format.js';
import { $, fillSelect } from './dom.js';

/* ---------------------------------------------------------------- Cadeau */

/** Champs dont le contenu est masqué (et grisé) en mode discret. */
const HIDDEN_WHEN_DISCREET = ['name', 'price', 'store', 'url', 'notes'];

/** Champs du colis dans la fiche (communs à tous les cadeaux du colis). */
const PARCEL_FIELDS = ['carrier', 'number', 'eta'];

const PLACEHOLDERS = {
  name: 'Nom du cadeau',
  price: 'Prix',
  store: 'Magasin ou site',
  url: 'Lien du produit',
  number: 'N° de suivi',
  notes: 'Notes',
};

/**
 * @param {object} handlers
 * @param {() => Array} handlers.getPeople
 * @param {() => Array<{parcel: object, title: string, count: number, orderId: number|null}>} handlers.getParcels
 *        colis existants, avec leur nombre de cadeaux et leur commande (le choix est limité aux colis de la commande choisie)
 * @param {() => Array<{id: number, label: string}>} handlers.getOrders commandes existantes
 * @param {(id: number|null, input: object, parcelChoice: object, orderId: number|null) => void} handlers.onSave
 *        parcelChoice : {mode: 'none'} | {mode: 'existing', parcelId, fields} | {mode: 'new', fields}
 * @param {(id: number, status: string) => void} handlers.onStatusOnly mode discret : seul le statut change
 * @param {(id: number) => boolean} handlers.onDelete demande confirmation ; renvoie vrai si le cadeau est supprimé
 * @param {(gift: object) => void} handlers.onDuplicate
 */
export function createGiftDialog({ getPeople, getParcels, getOrders, onSave, onStatusOnly, onDelete, onDuplicate }) {
  const dialog = $('#gdlg');
  let currentId = null;
  let currentGift = null;
  let discreet = false;

  fillSelect($('#f_status'), STATUSES.map((s) => ({ value: s.key, label: s.label })));
  fillSelect($('#f_carrier'), CARRIERS.map((c) => ({ value: c.key, label: c.label })));
  fillSelect($('#f_pstatus'), PARCEL_STATUSES.map((s) => ({ value: s.key, label: s.label })));
  let parcels = [];
  for (const [field, text] of Object.entries(PLACEHOLDERS)) $(`#f_${field}`).placeholder = text;

  // Magasin rempli automatiquement depuis le lien du produit (seulement s'il est vide).
  $('#f_url').addEventListener('change', () => {
    if (discreet || $('#f_store').value.trim()) return;
    $('#f_store').value = shopFromUrl($('#f_url').value);
  });

  const NONE = 'none';
  const NEW = 'new';

  /** Remplit les champs du colis (vides pour un nouveau colis). */
  function fillParcelFields(parcel) {
    for (const field of PARCEL_FIELDS) $(`#f_${field}`).value = parcel?.[field] ?? '';
    $('#f_pstatus').value = parcel?.status ?? PARCEL_STATUSES[0].key;
  }

  /** Affiche les champs du colis selon le choix, et les remplit avec le colis choisi. */
  function showParcelChoice(refill) {
    const choice = $('#f_parcel').value;
    $('#f_parcelbox').hidden = choice === NONE;
    if (!refill) return;
    fillParcelFields(choice === NONE || choice === NEW ? null : parcels.find((p) => String(p.parcel.id) === choice)?.parcel);
  }
  $('#f_parcel').addEventListener('change', () => showParcelChoice(true));

  /** Liste des colis : « aucun », « nouveau », et ceux de la commande choisie (ou sans commande). */
  function renderParcelOptions(selectedId) {
    const order = $('#f_order').value;
    const visible = parcels.filter((p) => String(p.orderId ?? NONE) === order);
    fillSelect($('#f_parcel'), [
      { value: NONE, label: 'Aucun colis' },
      { value: NEW, label: '➕ Nouveau colis' },
      ...visible.map((p) => ({ value: p.parcel.id, label: `${p.title} (${p.count} cadeau${p.count > 1 ? 'x' : ''})` })),
    ], visible.some((p) => p.parcel.id === selectedId) ? selectedId : NONE);
  }
  // Changer de commande : seuls les colis de cette commande restent proposés.
  $('#f_order').addEventListener('change', () => {
    renderParcelOptions(Number($('#f_parcel').value));
    showParcelChoice(true);
  });

  /** Lit le choix de colis dans le formulaire. */
  function readParcelChoice() {
    const choice = $('#f_parcel').value;
    const fields = {
      carrier: $('#f_carrier').value,
      number: $('#f_number').value,
      eta: $('#f_eta').value,
      status: $('#f_pstatus').value,
    };
    if (choice === NONE) return { mode: 'none' };
    if (choice === NEW) return { mode: 'new', fields };
    return { mode: 'existing', parcelId: Number(choice), fields };
  }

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
    const orderId = $('#f_order').value === NONE ? null : Number($('#f_order').value);
    onSave(currentId, input, readParcelChoice(), orderId);
    dialog.close();
  });

  return {
    /**
     * @param {object} options
     * @param {object} [options.gift] cadeau existant à modifier
     * @param {object} [options.draft] brouillon pré-rempli (copie d'un cadeau)
     * @param {number} [options.pid] personne pour un nouveau cadeau
     * @param {number} [options.orderId] commande d'un nouveau cadeau (depuis l'onglet Commandes)
     * @param {boolean} options.discreet
     */
    open({ gift = null, draft = null, pid = null, orderId = null, discreet: isDiscreet }) {
      currentGift = gift;
      currentId = gift ? gift.id : null;
      discreet = isDiscreet;
      const source = gift ?? draft ?? { pid, status: STATUS.idea, orderId };

      fillSelect($('#f_pid'), getPeople().map((p) => ({ value: p.id, label: p.name })), source.pid);
      for (const field of GIFT_FIELDS) {
        if (field === 'pid') continue;
        $(`#f_${field}`).value = discreet && HIDDEN_WHEN_DISCREET.includes(field) ? '' : (source[field] ?? '');
      }
      for (const field of [...HIDDEN_WHEN_DISCREET, 'pid']) $(`#f_${field}`).disabled = discreet;

      // Colis : la liste contient « aucun », « nouveau » et les colis existants (rien n'est révélé en mode discret).
      parcels = discreet ? [] : getParcels();
      fillSelect($('#f_order'), [
        { value: NONE, label: 'Aucune commande' },
        ...getOrders().map((o) => ({ value: o.id, label: o.label })),
      ], source.orderId ?? NONE);
      renderParcelOptions(gift?.parcelId);
      $('#f_parcel').closest('label').hidden = discreet;
      $('#f_order').closest('label').hidden = discreet;
      showParcelChoice(true);
      if (discreet) $('#f_parcelbox').hidden = true;

      $('#gdel').hidden = !gift || discreet;
      $('#gdup').hidden = !gift || discreet;
      $('#gt').textContent = gift ? 'Fiche du cadeau' : draft ? 'Copie du cadeau' : 'Nouveau cadeau';
      dialog.showModal();
      if (!gift) $('#f_name').focus();
    },
  };
}

/* ---------------------------------------------------------------- Commande, colis, déplacement */

/**
 * @param {object} handlers
 * @param {(id: number|null, input: {store: string, shipping: string, otherFees: string, notes: string}) => void} handlers.onSave
 * @param {(id: number) => boolean} handlers.onDelete demande confirmation ; renvoie vrai si supprimée
 */
export function createOrderDialog({ onSave, onDelete }) {
  const dialog = $('#odlg');
  let currentId = null;
  $('#ocx').addEventListener('click', () => dialog.close());
  $('#odel').addEventListener('click', () => {
    if (currentId !== null && onDelete(currentId)) dialog.close();
  });
  $('#ook').addEventListener('click', () => {
    onSave(currentId, {
      store: $('#o_store').value,
      shipping: $('#o_ship').value,
      otherFees: $('#o_fees').value,
      notes: $('#o_notes').value,
    });
    dialog.close();
  });
  return {
    /** @param {object|null} order commande à modifier, ou null pour une nouvelle */
    open(order) {
      currentId = order ? order.id : null;
      $('#ot').textContent = order ? 'Modifier la commande' : 'Nouvelle commande';
      $('#o_store').value = order?.store ?? '';
      $('#o_ship').value = order?.shipping || '';
      $('#o_fees').value = order?.otherFees || '';
      $('#o_notes').value = order?.notes ?? '';
      $('#odel').hidden = !order;
      dialog.showModal();
      $('#o_store').focus();
    },
  };
}

/**
 * @param {object} handlers
 * @param {(id: number, fields: {label: string, carrier: string, number: string, eta: string}) => void} handlers.onSave
 * @param {(id: number) => boolean} handlers.onDelete demande confirmation ; renvoie vrai si supprimé
 */
export function createParcelDialog({ onSave, onDelete }) {
  const dialog = $('#kdlg');
  let currentId = null;
  fillSelect($('#k_carrier'), CARRIERS.map((c) => ({ value: c.key, label: c.label })));
  $('#kcx').addEventListener('click', () => dialog.close());
  $('#kdel').addEventListener('click', () => {
    if (onDelete(currentId)) dialog.close();
  });
  $('#kok').addEventListener('click', () => {
    onSave(currentId, {
      label: $('#k_label').value,
      carrier: $('#k_carrier').value,
      number: $('#k_number').value,
      eta: $('#k_eta').value,
    });
    dialog.close();
  });
  return {
    open(parcel) {
      currentId = parcel.id;
      $('#k_label').value = parcel.label;
      $('#k_carrier').value = parcel.carrier;
      $('#k_number').value = parcel.number;
      $('#k_eta').value = parcel.eta;
      dialog.showModal();
    },
  };
}

/** « Déplacer vers… » : une liste de boutons, un par destination. `onPick` reçoit la clé choisie. */
export function createMoveDialog({ onPick }) {
  const dialog = $('#mdlg');
  $('#mcx').addEventListener('click', () => dialog.close());
  $('#mv_list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-key]');
    if (!button) return;
    dialog.close();
    onPick(button.dataset.key);
  });
  return {
    /** @param {string} title @param {Array<{key: string, label: string, here: boolean}>} targets */
    open(title, targets) {
      $('#mv_title').textContent = title;
      $('#mv_list').innerHTML = targets
        .map((t) => `<button class="btn alt" type="button" data-key="${escapeHtml(t.key)}"${t.here ? ' disabled' : ''}>${escapeHtml(t.label)}${t.here ? ' (ici)' : ''}</button>`)
        .join('');
      dialog.showModal();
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
