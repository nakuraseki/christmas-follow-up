/**
 * Chef d'orchestre de l'interface : relie la page, les fenêtres et le moteur (session).
 *
 * Ce fichier ne contient aucune règle métier : il lit l'écran, appelle les fonctions de domain/
 * à travers session.change(), puis redessine.
 */
import { AMOUNT_REVEALING_PERSON_SORTS, GIFT_SORTS, PERSON_SORTS, STATUS_TEXT } from '../config.js';
import { addGift, advanceGift, duplicateDraft, removeGift, setGiftStatus, updateGift } from '../domain/gifts.js';
import {
  addOrder, addOrderParcel, deleteParcel, findOrder, moveGift, moveParcel, orderView, removeOrder, saveGiftLinks,
  unorderedView, updateOrder,
} from '../domain/orders.js';
import { addPerson, removePerson, updatePerson } from '../domain/people.js';
import { nextStatus } from '../domain/status.js';
import { buildColumns, summarize } from '../domain/view.js';
import { todayISO } from '../lib/dates.js';
import { findParcel, parcelTitle, trackingUrl, updateParcel } from '../modules/parcels/index.js';
import { changeParcelStatus, giftsOf, orderIdOfParcel, parcelOf } from '../domain/shipping.js';
import { InvalidFileError, isCryptoAvailable, WrongPasswordError } from '../services/crypto.js';
import { Session } from '../services/session.js';
import { createRemote } from '../services/storage/index.js';
import { GitHubError } from '../services/storage/github.js';
import { createLocalStore } from '../services/storage/local.js';
import { columnsHtml } from './columns.js';
import { createConfigDialog, createGiftDialog, createMoveDialog, createOrderDialog, createParcelDialog, createPersonDialog } from './dialogs.js';
import { $, fillSelect } from './dom.js';
import { createEffects } from './effects.js';
import { drawerHtml, giftMoveTargets, inboxCount, ordersHtml, parcelMoveTargets, parseOrderKey, visibleInbox } from './orders.js';
import { renderSummary } from './summary.js';

const JUST_SAVED_DELAY = 1200;

export function start() {
  const local = createLocalStore(localStorage);
  const effects = createEffects(localStorage);

  /** @type {Session|null} */
  let session = null;
  let discreet = false;

  /* ---------- état et affichage ---------- */

  /** Texte du pied de page, selon le code d'état envoyé par la session. */
  function onStatus(code, detail) {
    $('#st').textContent = code === 'error' ? `⚠️ ${detail}` : (STATUS_TEXT[code] ?? '');
  }

  /** Pastille flottante « N modifications non enregistrées ». */
  function renderSaveBar(justSaved = false) {
    const bar = $('#savebar');
    if (justSaved) {
      $('#sc').textContent = '✅ Enregistré';
      $('#sv').hidden = true;
      $('#un').hidden = true;
      bar.hidden = false;
      setTimeout(() => {
        if (!session?.dirtyCount) bar.hidden = true;
      }, JUST_SAVED_DELAY);
      return;
    }
    const count = session?.dirtyCount ?? 0;
    bar.hidden = !count;
    $('#sv').hidden = false;
    $('#un').hidden = false;
    $('#sc').textContent = `● ${count} modification${count > 1 ? 's' : ''} non enregistrée${count > 1 ? 's' : ''}`;
  }

  /** Redessine toute la page à partir des données. */
  function render() {
    if (!session) return;
    const data = session.data;
    const today = todayISO();
    const summary = summarize(data, today);
    const columns = buildColumns(data, {
      query: $('#q').value,
      personSort: $('#sp').value,
      giftSort: $('#sg').value,
      discreet,
      today,
    });
    renderSummary(summary, { discreet });
    $('#cols').innerHTML = columnsHtml(columns, { discreet, hasPeople: data.people.length > 0 });
    const views = orderViews(data);
    $('#orders').innerHTML = ordersHtml(views, { people: data.people, discreet });
    const inbox = visibleInbox(views.inbox, $('#dr_ideas').checked);
    $('#drawer_body').innerHTML = drawerHtml(inbox, { people: data.people, discreet });
    $('#tdr').textContent = `📥 Sans commande (${inboxCount(inbox)})`;
    effects.setAllWrapped(summary.allWrapped);
  }

  /** Applique une modification des données, puis met l'affichage à jour. */
  async function change(mutator) {
    const saved = session.change(mutator); // la modification est appliquée tout de suite…
    render(); // …l'écran se met à jour sans attendre le chiffrement…
    renderSaveBar();
    await saved; // …qui se termine en arrière-plan
  }

  /** Tout ce que l'onglet Commandes affiche : une vue par commande, plus « sans commande ». */
  const orderViews = (data) => ({ orders: data.orders.map((order) => orderView(data, order)), inbox: unorderedView(data) });

  /** Message en pied de page quand une modification a aligné d'autres cadeaux. */
  function notifyAligned(count, wording = 'mis à jour avec le colis') {
    if (count > 0) $('#st').textContent = `📦 ${count} cadeau${count > 1 ? 'x' : ''} ${wording}`;
  }

  /* ---------- onglets ---------- */

  function setTab(name) {
    $('#view_gifts').hidden = name !== 'gifts';
    $('#view_orders').hidden = name !== 'orders';
    $('#tab_g').setAttribute('aria-pressed', String(name === 'gifts'));
    $('#tab_o').setAttribute('aria-pressed', String(name === 'orders'));
  }
  $('#tab_g').addEventListener('click', () => setTab('gifts'));
  $('#tab_o').addEventListener('click', () => setTab('orders'));

  /* ---------- mode discret ---------- */

  function setDiscreet(value) {
    discreet = value;
    $('#disb').textContent = value ? '👁 Quitter le mode discret' : '🙈 Mode discret';
    $('#addp').disabled = value;
    $('#addo').disabled = value;
    $('#exp').disabled = value;
    // Les tris qui révèleraient des montants sont masqués dans la liste.
    for (const option of $('#sp').options) option.hidden = value && AMOUNT_REVEALING_PERSON_SORTS.includes(option.value);
    $('#sg').disabled = value;
    render();
  }

  /* ---------- fenêtres ---------- */

  const giftDialog = createGiftDialog({
    getPeople: () => session.data.people,
    getParcels: () =>
      session.data.parcels.map((parcel) => ({
        parcel,
        title: parcelTitle(parcel),
        count: giftsOf(session.data, parcel.id).length,
        orderId: orderIdOfParcel(session.data, parcel),
      })),
    getOrders: () => session.data.orders.map((o) => ({ id: o.id, label: o.store || 'Commande sans magasin' })),
    onSave: (id, input, parcelChoice, orderId) => {
      let aligned = [];
      let giftId = id;
      change((data) => {
        const gift = id ? updateGift(data, id, input) : addGift(data, input);
        giftId = gift.id;
        aligned = saveGiftLinks(data, gift.id, orderId, parcelChoice);
      });
      // Seuls les autres cadeaux comptent : celui qu'on édite, l'utilisateur le voit déjà.
      const others = aligned.filter((changedId) => changedId !== giftId).length;
      if (others > 0) $('#st').textContent = `📦 ${others} autre${others > 1 ? 's' : ''} cadeau${others > 1 ? 'x' : ''} mis à jour avec le colis`;
    },
    onStatusOnly: (id, status) => change((data) => setGiftStatus(data, id, status)),
    onDelete: (id) => {
      if (!confirm('Supprimer ce cadeau ?')) return false;
      change((data) => removeGift(data, id));
      return true;
    },
    onDuplicate: (gift) => giftDialog.open({ draft: duplicateDraft(gift), discreet }),
  });

  const orderDialog = createOrderDialog({
    onSave: (id, input) => change((data) => (id ? updateOrder(data, id, input) : addOrder(data, input))),
    onDelete: (id) => {
      if (!confirm('Supprimer cette commande ? Ses colis et ses cadeaux sont conservés (sans commande).')) return false;
      change((data) => removeOrder(data, id));
      return true;
    },
  });

  const parcelDialog = createParcelDialog({
    onSave: (id, fields) => change((data) => updateParcel(data, id, fields)),
    onDelete: (id) => {
      if (!confirm('Supprimer ce colis ? Ses cadeaux restent dans la commande, « pas encore expédiés ».')) return false;
      change((data) => deleteParcel(data, id));
      return true;
    },
  });

  /** Déplace un cadeau vers une zone (`zone` : n° de colis, 'none' ou 'new') d'une commande (null : sans commande). */
  function moveGiftTo(giftId, orderId, zone) {
    const target = zone === 'none' || zone === 'new' ? zone : Number(zone);
    let aligned = [];
    change((data) => {
      aligned = moveGift(data, giftId, { orderId, zone: target });
    });
    notifyAligned(aligned.length, 'mis à jour');
  }

  /** Déplace un colis, avec ses cadeaux, vers une commande (null : sans commande). */
  const moveParcelTo = (parcelId, orderId) => change((data) => moveParcel(data, parcelId, orderId));

  // « Déplacer vers… » : on se souvient de ce qu'on déplace (un cadeau ou un colis).
  let moving = null;
  const moveDialog = createMoveDialog({
    onPick: (key) => {
      if (!moving) return;
      if (moving.kind === 'parcel') moveParcelTo(moving.id, parseOrderKey(key));
      else {
        const [orderKey, zone] = key.split(':');
        moveGiftTo(moving.id, parseOrderKey(orderKey), zone);
      }
    },
  });

  const personDialog = createPersonDialog({
    onSave: (id, input) => change((data) => (id ? updatePerson(data, id, input) : addPerson(data, input))),
  });

  const configDialog = createConfigDialog({
    getConfig: () => local.readConfig(),
    onSave: async (config) => {
      let remote;
      try {
        remote = createRemote(config);
      } catch (error) {
        return error.message;
      }
      local.writeConfig(config);
      if (session) {
        await session.setRemote(remote);
        renderSaveBar();
      }
      return null; // sans session ouverte, la config est prise en compte à l'ouverture
    },
  });

  /* ---------- onglet Commandes ---------- */

  $('#addo').addEventListener('click', () => orderDialog.open(null));

  // Tiroir « Sans commande » : ouvert à côté des commandes pour y glisser-déposer (ou ⇄ sur mobile).
  function setDrawer(open) {
    $('#drawer').hidden = !open;
    $('#view_orders').classList.toggle('drawer-open', open);
    $('#tdr').setAttribute('aria-expanded', String(open));
  }
  $('#tdr').addEventListener('click', () => setDrawer($('#drawer').hidden));
  $('#drx').addEventListener('click', () => setDrawer(false));
  $('#dr_ideas').addEventListener('change', render);

  $('#ordarea').addEventListener('click', (event) => {
    if (event.target.closest('a') || event.target.closest('select')) return;
    const target = event.target.closest('[data-act]');
    if (!target || !session) return;
    const id = Number(target.dataset.id);
    const action = target.dataset.act;
    const { data } = session;
    if (action === 'tr') {
      const parcel = findParcel(data, id);
      const url = parcel && trackingUrl(parcel.carrier, parcel.number);
      if (url) window.open(url, '_blank', 'noopener');
      return;
    }
    if (discreet) return; // l'onglet est en lecture seule en mode discret
    if (action === 'eg') giftDialog.open({ gift: data.items.find((i) => i.id === id), discreet });
    else if (action === 'eo') orderDialog.open(findOrder(data, id));
    else if (action === 'ek') parcelDialog.open(findParcel(data, id));
    else if (action === 'np') change((d) => addOrderParcel(d, id));
    else if (action === 'mv') {
      const gift = data.items.find((i) => i.id === id);
      moving = { kind: 'gift', id };
      if (gift) moveDialog.open('Déplacer le cadeau vers…', giftMoveTargets(orderViews(data), gift));
    } else if (action === 'mk') {
      moving = { kind: 'parcel', id };
      moveDialog.open('Déplacer le colis vers…', parcelMoveTargets(orderViews(data), id));
    }
  });

  $('#ordarea').addEventListener('change', (event) => {
    const select = event.target.closest('select[data-act="ps"]');
    if (!select || !session || discreet) return;
    let aligned = [];
    change((data) => {
      aligned = changeParcelStatus(data, Number(select.dataset.id), select.value);
    });
    notifyAligned(aligned.length);
  });

  // Glisser-déposer : un cadeau va dans n'importe quelle zone (colis, « pas encore expédié », « nouveau colis »),
  // un colis (par sa poignée ⠿) va dans n'importe quelle commande, avec ses cadeaux.
  let dragged = null; // { kind: 'gift' | 'parcel', id }
  $('#ordarea').addEventListener('dragstart', (event) => {
    const grip = event.target.closest?.('.grip');
    const row = event.target.closest?.('.og');
    if (discreet || (!grip && !row)) return event.preventDefault();
    if (grip) {
      const box = grip.closest('.parcel');
      dragged = { kind: 'parcel', id: Number(box.dataset.parcel) };
      event.dataTransfer.setDragImage(box, 20, 20);
    } else {
      dragged = { kind: 'gift', id: Number(row.dataset.id) };
      row.classList.add('dragging');
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(dragged.id));
  });
  const clearDrag = () => {
    dragged = null;
    document.querySelectorAll('.dragging,.over').forEach((el) => el.classList.remove('dragging', 'over'));
  };
  $('#ordarea').addEventListener('dragend', clearDrag);
  /** Élément survolé qui accepte ce qu'on glisse : une zone pour un cadeau, une carte de commande pour un colis. */
  const dropTarget = (event) => event.target.closest?.(dragged?.kind === 'parcel' ? '.ord' : '.zone');
  $('#ordarea').addEventListener('dragover', (event) => {
    const target = dragged && dropTarget(event);
    if (!target) return;
    event.preventDefault();
    document.querySelectorAll('.over').forEach((el) => el !== target && el.classList.remove('over'));
    target.classList.add('over');
  });
  $('#ordarea').addEventListener('drop', (event) => {
    const target = dragged && dropTarget(event);
    if (!target) return;
    event.preventDefault();
    const item = dragged;
    clearDrag();
    const orderId = parseOrderKey(target.dataset.order);
    if (item.kind === 'parcel') moveParcelTo(item.id, orderId);
    else moveGiftTo(item.id, orderId, target.dataset.zone);
  });

  /* ---------- clics dans les colonnes ---------- */

  $('#cols').addEventListener('click', (event) => {
    if (event.target.closest('a')) return; // vrai lien : on laisse le navigateur faire
    const target = event.target.closest('[data-act]');
    if (!target || !session) return;
    const id = Number(target.dataset.id);
    const action = target.dataset.act;
    const { data } = session;
    if (discreet && ['ep', 'dp', 'ag'].includes(action)) return;

    if (action === 'nx') {
      const gift = data.items.find((i) => i.id === id);
      if (gift && nextStatus(gift.status) !== gift.status) change((d) => advanceGift(d, id));
    } else if (action === 'tr') {
      const gift = data.items.find((i) => i.id === id);
      const parcel = gift && parcelOf(data, gift);
      const url = parcel && trackingUrl(parcel.carrier, parcel.number);
      if (url) window.open(url, '_blank', 'noopener');
    } else if (action === 'eg') {
      giftDialog.open({ gift: data.items.find((i) => i.id === id), discreet });
    } else if (action === 'ag') {
      giftDialog.open({ pid: id, discreet });
    } else if (action === 'ep') {
      personDialog.open(data.people.find((p) => p.id === id));
    } else if (action === 'dp' && confirm('Supprimer cette personne et tous ses cadeaux ?')) {
      change((d) => removePerson(d, id));
    }
  });

  /* ---------- barre d'outils ---------- */

  fillSelect($('#sp'), PERSON_SORTS.map((s) => ({ value: s.key, label: s.label })));
  fillSelect($('#sg'), GIFT_SORTS.map((s) => ({ value: s.key, label: s.label })));
  for (const id of ['#q', '#sp', '#sg']) $(id).addEventListener('input', render);
  $('#addp').addEventListener('click', () => personDialog.open(null));
  $('#disb').addEventListener('click', () => setDiscreet(!discreet));

  $('#exp').addEventListener('click', () => {
    if (!session) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([session.exportJson()], { type: 'application/json' }));
    link.download = 'noel-sauvegarde.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });

  /* ---------- enregistrement ---------- */

  async function commit() {
    if (!session) return;
    const result = await session.commit({
      confirmOverwrite: () =>
        confirm('Une version plus récente existe sur GitHub (modifiée depuis un autre appareil ?). L’écraser avec celle-ci ?'),
    });
    if (result === 'saved') renderSaveBar(true);
    else renderSaveBar();
  }

  async function undo() {
    if (!session?.dirtyCount) return;
    if (!confirm('Annuler toutes les modifications non enregistrées ?')) return;
    const done = session.undo(); // les données reviennent en arrière tout de suite
    render();
    renderSaveBar();
    await done;
  }

  $('#sv').addEventListener('click', commit);
  $('#un').addEventListener('click', undo);
  addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      commit();
    }
  });
  addEventListener('beforeunload', (event) => {
    if (session?.dirtyCount) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  /* ---------- écran du mot de passe ---------- */

  const setError = (text) => ($('#err').textContent = text);

  async function unlock() {
    const password = $('#pw').value;
    if (!password) return setError('Entre ton mot de passe.');
    if (!isCryptoAvailable()) return setError('Chiffrement indisponible : ouvre le site en https (GitHub Pages).');
    setError('Déchiffrement…');

    let remote;
    try {
      remote = createRemote(local.readConfig());
    } catch (error) {
      return setError(`Configuration GitHub invalide : ${error.message}`);
    }
    try {
      session = await Session.open({ password, local, remote, onStatus });
    } catch (error) {
      session = null;
      if (error instanceof WrongPasswordError) return setError('Mot de passe incorrect.');
      if (error instanceof InvalidFileError) return setError(error.message);
      if (error instanceof GitHubError) return setError(`Lecture GitHub impossible : ${error.message}`);
      return setError(error.message);
    }

    setError('');
    $('#pw').value = '';
    $('#lock').hidden = true;
    $('#app').hidden = false;
    $('#disb').hidden = false;
    setDiscreet(false);
    renderSaveBar();
  }

  async function lock() {
    const closing = session?.close();
    session = null;
    discreet = false;
    effects.reset();
    $('#disb').hidden = true;
    $('#savebar').hidden = true;
    setTab('gifts');
    setDrawer(false);
    $('#app').hidden = true;
    $('#lock').hidden = false;
    $('#pw').focus();
    await closing;
  }

  $('#go').addEventListener('click', unlock);
  $('#pw').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') unlock();
  });
  $('#eye').addEventListener('click', () => {
    const field = $('#pw');
    const reveal = field.type === 'password';
    field.type = reveal ? 'text' : 'password';
    $('#eye').textContent = reveal ? '🙈 Masquer' : '👁 Afficher';
  });
  $('#lk').addEventListener('click', lock);
  $('#cfg0').addEventListener('click', () => configDialog.open());
  $('#cfg1').addEventListener('click', () => configDialog.open());

  effects.init();
  $('#pw').focus();
}
