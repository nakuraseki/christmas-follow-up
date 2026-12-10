import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addGift, advanceGift, duplicateDraft, isWebUrl, removeGift, setGiftStatus, shopFromUrl, updateGift } from '../js/domain/gifts.js';
import { addPerson, removePerson, updatePerson } from '../js/domain/people.js';
import { isDelivered, isWrapped, nextStatus, statusIndex, statusLabel } from '../js/domain/status.js';
import { applyParcelChoice, isGiftLate } from '../js/domain/shipping.js';
import { autoTextColor, contrast, isThemed, paperFor, resolveTheme, textOptions, validTextKey } from '../js/domain/theme.js';
import { buildColumns, summarize } from '../js/domain/view.js';
import { daysUntilChristmas, todayISO } from '../js/lib/dates.js';
import { stableStringify } from '../js/lib/canonical.js';
import { THEME_BACKGROUNDS } from '../js/config.js';

const TODAY = '2026-12-10';
const fresh = () => ({ schema: 3, people: [], items: [], parcels: [], orders: [] });
const ids = () => {
  let n = 0;
  return () => ++n;
};

/** Jeu de données : 3 personnes, 6 cadeaux. */
function sample() {
  const data = fresh();
  const nextId = ids(); // un seul compteur partagé : chaque personne et chaque cadeau a un identifiant unique
  const mom = addPerson(data, { name: 'Maman', budget: 100 }, nextId);
  const dad = addPerson(data, { name: 'Papa', budget: 50 }, nextId);
  const kid = addPerson(data, { name: 'Léo', budget: 0 }, nextId);
  const g = (pid, name, price, status, extra = {}) => addGift(data, { pid, name, price, status, ...extra }, nextId);
  g(mom.id, 'Foulard', 35, 'livre');
  const book = g(mom.id, 'Livre de cuisine', 24, 'expedie');
  applyParcelChoice(data, book.id, { mode: 'new', fields: { carrier: 'ups', number: '1Z', eta: '2026-12-05', status: 'expedie' } }, nextId); // en retard
  g(mom.id, 'Bougie', 18, 'idee');
  g(dad.id, 'Gants', 60, 'emballe'); // dépasse son budget
  g(kid.id, 'Lego', 40, 'commande', { store: 'Amazon', notes: 'boîte rouge' });
  g(kid.id, 'Puzzle', 12, 'acheter');
  return { data, mom, dad, kid };
}

/* ---------- statuts ---------- */

test('statuts : ordre, libellés, suivant, livré / emballé', () => {
  assert.equal(statusIndex('idee'), 0);
  assert.equal(statusIndex('emballe'), 5);
  assert.equal(statusIndex('inconnu'), -1);
  assert.equal(nextStatus('idee'), 'acheter');
  assert.equal(nextStatus('livre'), 'emballe');
  assert.equal(nextStatus('emballe'), 'emballe', 'le dernier statut ne bouge plus');
  assert.equal(nextStatus('inconnu'), 'idee');
  assert.equal(statusLabel('inconnu'), '💡 Idée');
  assert.ok(isDelivered({ status: 'livre' }) && isDelivered({ status: 'emballe' }));
  assert.ok(!isDelivered({ status: 'expedie' }) && !isDelivered({ status: 'inconnu' }));
  assert.ok(isWrapped({ status: 'emballe' }) && !isWrapped({ status: 'livre' }));
});

test('retard : cadeau commandé ou expédié dont le colis a dépassé sa date estimée sans être livré', () => {
  const late = (giftStatus, parcel) => {
    const data = fresh();
    const gift = addGift(data, { pid: 1, name: 'X', status: giftStatus }, () => 1);
    if (parcel) applyParcelChoice(data, gift.id, { mode: 'new', fields: parcel }, () => 2);
    gift.status = giftStatus; // on force le statut pour tester la règle de retard seule
    return isGiftLate(data, gift, TODAY);
  };
  assert.ok(late('commande', { eta: '2026-12-09', status: 'attendu' }));
  assert.ok(late('expedie', { eta: '2026-12-01', status: 'expedie' }));
  assert.ok(!late('expedie', { eta: '2026-12-10', status: 'expedie' }), 'le jour même n’est pas un retard');
  assert.ok(!late('expedie', { eta: '', status: 'expedie' }), 'sans date estimée');
  assert.ok(!late('livre', { eta: '2026-01-01', status: 'livre' }), 'déjà livré');
  assert.ok(!late('expedie', { eta: '2026-12-01', status: 'livre' }), 'colis livré : plus de retard');
  assert.ok(!late('commande', null), 'sans colis, pas de date : pas de retard');
});

/* ---------- cadeaux ---------- */

test('cadeaux : ajout avec nettoyage de la saisie', () => {
  const data = fresh();
  const gift = addGift(data, { name: '  Casque ', pid: '7', price: '59,90', store: ' Fnac ', status: 'acheter' }, () => 1);
  assert.equal(gift.name, 'Casque');
  assert.equal(gift.pid, 7);
  assert.equal(gift.price, 59, 'parseFloat s’arrête à la virgule : le formulaire envoie un nombre avec un point');
  assert.equal(gift.store, 'Fnac');
  assert.equal(data.items.length, 1);
  assert.equal(addGift(data, { name: 'X', pid: 1, price: '12.5' }).price, 12.5);
  assert.equal(addGift(data, { name: 'Y', pid: 1, price: '' }).price, 0);
});

test('cadeaux : modifier, changer de personne, supprimer', () => {
  const { data, mom, dad } = sample();
  const target = data.items[0];
  updateGift(data, target.id, { ...target, name: 'Écharpe', pid: dad.id, price: 40 });
  assert.equal(data.items[0].name, 'Écharpe');
  assert.equal(data.items[0].pid, dad.id);
  assert.equal(updateGift(data, 99999, {}), undefined);
  removeGift(data, target.id);
  assert.ok(!data.items.some((i) => i.id === target.id));
  assert.ok(mom.id);
});

test('cadeaux : un clic fait avancer le statut, jusqu’à emballé', () => {
  const { data } = sample();
  const bougie = data.items.find((i) => i.name === 'Bougie');
  assert.ok(advanceGift(data, bougie.id));
  assert.equal(bougie.status, 'acheter');
  bougie.status = 'livre';
  assert.ok(advanceGift(data, bougie.id));
  assert.equal(bougie.status, 'emballe');
  assert.ok(!advanceGift(data, bougie.id), 'déjà emballé : rien ne change');
  assert.ok(!advanceGift(data, 424242));
  setGiftStatus(data, bougie.id, 'idee');
  assert.equal(bougie.status, 'idee');
});

test('copie d’un cadeau : même nom (sans incrément), sans colis, à acheter', () => {
  const draft = duplicateDraft({
    pid: 3, name: 'Tome 3', price: 12.9, store: 'Fnac', url: 'https://f.fr', notes: 'n',
    status: 'livre', parcelId: 55,
  });
  assert.equal(draft.name, 'Tome 3');
  assert.equal(draft.price, 12.9);
  assert.equal(draft.status, 'acheter');
  assert.equal(draft.parcelId, null);
});

test('magasin deviné depuis le lien', () => {
  assert.equal(shopFromUrl('https://www.amazon.fr/dp/B0123'), 'Amazon');
  assert.equal(shopFromUrl('https://fnac.com/x'), 'Fnac');
  assert.equal(shopFromUrl('https://www.boutique-inconnue.com/p'), 'Boutique-inconnue');
  assert.equal(shopFromUrl('https://shop.exemple.co.uk/p'), 'Exemple');
  assert.equal(shopFromUrl('pas un lien'), '');
  assert.equal(shopFromUrl(''), '');
});

test('seuls les liens http(s) sont considérés comme des liens web', () => {
  assert.ok(isWebUrl('https://a.fr') && isWebUrl('http://a.fr'));
  assert.ok(!isWebUrl('javascript:alert(1)') && !isWebUrl('') && !isWebUrl(undefined));
});

/* ---------- personnes ---------- */

test('personnes : ajout, modification, refus d’un prénom vide', () => {
  const data = fresh();
  const p = addPerson(data, { name: ' Julie ', budget: '60', bg: 'bleu', fg: 'creme' }, () => 1);
  assert.deepEqual(p, { id: 1, name: 'Julie', budget: 60, bg: 'bleu', fg: 'creme' });
  assert.deepEqual(addPerson(data, { name: 'Tom' }, () => 2), { id: 2, name: 'Tom', budget: 0, bg: '', fg: 'auto' });
  assert.throws(() => addPerson(data, { name: '  ' }), /obligatoire/);
  updatePerson(data, 1, { name: 'Julie M.', budget: 70 });
  assert.equal(data.people[0].name, 'Julie M.');
  assert.equal(data.people[0].budget, 70);
  assert.throws(() => updatePerson(data, 1, { name: '' }), /obligatoire/);
});

test('supprimer une personne supprime ses cadeaux, et seulement les siens', () => {
  const { data, mom, dad } = sample();
  removePerson(data, mom.id);
  assert.ok(!data.people.some((p) => p.id === mom.id));
  assert.ok(data.items.every((i) => i.pid !== mom.id));
  assert.equal(data.items.length, 3);
  assert.ok(data.items.some((i) => i.pid === dad.id));
});

/* ---------- totaux et vue ---------- */

test('résumé : totaux, budgets, progression, retards', () => {
  const { data } = sample();
  const s = summarize(data, TODAY);
  assert.equal(s.count, 6);
  assert.equal(s.planned, 35 + 24 + 18 + 60 + 40 + 12);
  assert.equal(s.budget, 150);
  assert.ok(s.overBudget);
  assert.equal(s.budgetRatio, 1, 'la barre plafonne à 100 %');
  assert.equal(s.delivered, 2, 'Foulard (livré) + Gants (emballé)');
  assert.equal(s.wrapped, 1);
  assert.equal(s.lateItems.length, 1);
  assert.equal(s.lateItems[0].name, 'Livre de cuisine');
  assert.ok(!s.allWrapped);
});

test('résumé : tout emballé, et liste vide', () => {
  const { data } = sample();
  data.items.forEach((i) => (i.status = 'emballe'));
  assert.ok(summarize(data, TODAY).allWrapped);
  const empty = summarize(fresh(), TODAY);
  assert.ok(!empty.allWrapped, 'sans cadeau, ce n’est pas « tout emballé »');
  assert.equal(empty.deliveredRatio, 0);
  assert.equal(empty.budgetRatio, 0);
});

const names = (cols) => cols.map((c) => c.person.name);
const base = { today: TODAY };

test('colonnes : totaux, dépassement de budget, barre plafonnée', () => {
  const { data } = sample();
  const [mom, dad, kid] = buildColumns(data, base);
  assert.equal(mom.total, 77);
  assert.ok(!mom.overBudget);
  assert.equal(dad.total, 60);
  assert.ok(dad.overBudget);
  assert.equal(dad.budgetRatio, 1);
  assert.ok(!kid.overBudget, 'budget 0 = pas de budget : jamais en dépassement');
  assert.equal(kid.budgetRatio, 0);
});

test('colonnes : tris des personnes', () => {
  const { data } = sample();
  assert.deepEqual(names(buildColumns(data, { ...base, personSort: 'add' })), ['Maman', 'Papa', 'Léo']);
  assert.deepEqual(names(buildColumns(data, { ...base, personSort: 'alpha' })), ['Léo', 'Maman', 'Papa']);
  assert.deepEqual(names(buildColumns(data, { ...base, personSort: 'cost' })), ['Maman', 'Papa', 'Léo']);
  assert.deepEqual(names(buildColumns(data, { ...base, personSort: 'left' })), ['Papa', 'Maman', 'Léo'], 'sans budget en dernier');
  assert.deepEqual(names(buildColumns(data, { ...base, personSort: 'prog' })), ['Léo', 'Maman', 'Papa'], 'les moins avancées d’abord');
});

test('colonnes : tris des cadeaux, emballés toujours en bas', () => {
  const { data } = sample();
  const mom = (giftSort) => buildColumns(data, { ...base, giftSort })[0].items.map((e) => e.item.name);
  assert.deepEqual(mom('status'), ['Bougie', 'Livre de cuisine', 'Foulard']);
  assert.deepEqual(mom('alpha'), ['Bougie', 'Foulard', 'Livre de cuisine']);
  assert.deepEqual(mom('price'), ['Foulard', 'Livre de cuisine', 'Bougie']);
  const dad = buildColumns(data, { ...base, giftSort: 'price' })[1];
  assert.equal(dad.items[0].item.name, 'Gants');
  data.items.find((i) => i.name === 'Foulard').status = 'emballe';
  assert.equal(mom('price').at(-1), 'Foulard', 'même le plus cher passe en bas une fois emballé');
});

test('colonnes : chaque cadeau est accompagné de son colis', () => {
  const { data } = sample();
  const entries = buildColumns(data, base)[0].items;
  assert.equal(entries.find((e) => e.item.name === 'Livre de cuisine').parcel.carrier, 'ups');
  assert.equal(entries.find((e) => e.item.name === 'Foulard').parcel, null);
});

test('colonnes : le tri par date de livraison suit la date du colis', () => {
  const { data } = sample();
  const order = buildColumns(data, { ...base, giftSort: 'eta' })[0].items.map((e) => e.item.name);
  assert.deepEqual(order, ['Livre de cuisine', 'Foulard', 'Bougie'], 'avec date d’abord, sans date ensuite, emballés tout en bas');
});

test('colonnes : les cadeaux en retard sont signalés', () => {
  const { data } = sample();
  const late = buildColumns(data, base)[0].items.filter((e) => e.late).map((e) => e.item.name);
  assert.deepEqual(late, ['Livre de cuisine']);
});

test('recherche : un prénom garde la colonne entière, un cadeau garde seulement ses lignes', () => {
  const { data } = sample();
  const byName = buildColumns(data, { ...base, query: 'maman' });
  assert.deepEqual(names(byName), ['Maman']);
  assert.equal(byName[0].items.length, 3);
  const byGift = buildColumns(data, { ...base, query: 'lego' });
  assert.deepEqual(names(byGift), ['Léo']);
  assert.deepEqual(byGift[0].items.map((e) => e.item.name), ['Lego']);
  assert.deepEqual(names(buildColumns(data, { ...base, query: 'amazon' })), ['Léo'], 'recherche aussi dans le magasin');
  assert.deepEqual(names(buildColumns(data, { ...base, query: 'rouge' })), ['Léo'], 'et dans les notes');
  assert.deepEqual(buildColumns(data, { ...base, query: 'zzz' }), []);
});

test('mode discret : recherche limitée aux prénoms, tris révélateurs ignorés', () => {
  const { data } = sample();
  const discreet = { ...base, discreet: true };
  assert.deepEqual(buildColumns(data, { ...discreet, query: 'lego' }), [], 'on ne retrouve pas un cadeau par son nom');
  assert.deepEqual(names(buildColumns(data, { ...discreet, query: 'léo' })), ['Léo']);
  assert.deepEqual(names(buildColumns(data, { ...discreet, personSort: 'cost' })), ['Maman', 'Papa', 'Léo'], 'ordre d’ajout, pas de coût');
  const dad = buildColumns(data, { ...discreet, personSort: 'left' });
  assert.deepEqual(names(dad), ['Maman', 'Papa', 'Léo']);
  const gifts = buildColumns(data, { ...discreet, giftSort: 'price' })[0].items.map((e) => e.item.name);
  assert.deepEqual(gifts, ['Bougie', 'Livre de cuisine', 'Foulard'], 'tri par statut, pas par prix');
});

/* ---------- thèmes ---------- */

test('thème : couleurs effectives et colonne personnalisée ou non', () => {
  assert.deepEqual(resolveTheme({ bg: '', fg: 'auto' }), { bg: '#1a402b', fg: '#f6efe0' });
  assert.deepEqual(resolveTheme({ bg: 'creme', fg: 'auto' }), { bg: '#e9dfc4', fg: '#111111' }, 'fond clair : texte foncé');
  assert.equal(resolveTheme({ bg: 'bleu', fg: 'menthe' }).fg, '#9be8b8');
  assert.equal(resolveTheme({ bg: 'bleu', fg: 'blanc' }).fg, autoTextColor('#1f4e8c'), 'couleur supprimée : retombe sur auto');
  assert.ok(!isThemed({ bg: '', fg: 'auto' }) && !isThemed({}));
  assert.ok(isThemed({ bg: 'noir' }) && isThemed({ fg: 'or' }));
});

test('thème : un texte illisible est désactivé, et jamais proposé en choix valide', () => {
  const crème = textOptions('creme');
  assert.ok(crème.find((t) => t.key === 'noir').enabled);
  assert.ok(!crème.find((t) => t.key === 'or').enabled);
  assert.ok(crème.find((t) => t.key === 'auto').enabled);
  assert.equal(validTextKey('creme', 'or'), 'auto');
  assert.equal(validTextKey('creme', 'noir'), 'noir');
  assert.equal(validTextKey('sapin', 'blanc'), 'auto', 'clé supprimée : revient à auto (ancien bug « Blanc »)');
});

test('thème : chaque fond propose au moins un texte lisible autre que auto', () => {
  for (const { key } of THEME_BACKGROUNDS) {
    assert.ok(textOptions(key).some((t) => t.key !== 'auto' && t.enabled), `fond ${key}`);
  }
  assert.ok(contrast('#000000', '#ffffff') > 20);
});

test('papier cadeau : stable, et différent de la teinte de la colonne', () => {
  const person = { bg: '' };
  const a = paperFor({ id: 1700000000123 }, person);
  assert.deepEqual(a, paperFor({ id: 1700000000123 }, person), 'toujours le même pour un cadeau donné');
  for (let id = 0; id < 60; id++) {
    assert.notEqual(paperFor({ id }, { bg: '' }).background, '#3b6d11', 'sapin : jamais le papier vert');
    assert.notEqual(paperFor({ id }, { bg: 'rouge' }).background, '#a32d2d', 'rouge : jamais le papier rouge');
  }
  assert.ok([0, 1, 2].includes(a.patternIndex));
});

/* ---------- dates et utilitaires ---------- */

test('compte à rebours de Noël', () => {
  assert.equal(daysUntilChristmas(new Date(2026, 11, 10, 14, 30)), 15);
  assert.equal(daysUntilChristmas(new Date(2026, 11, 24, 23, 59)), 1);
  assert.equal(daysUntilChristmas(new Date(2026, 11, 25, 8, 0)), 0, 'le jour de Noël : Joyeux Noël');
  assert.equal(daysUntilChristmas(new Date(2026, 11, 26)), 364, 'après Noël : l’année suivante');
});

test('date du jour : fuseau local, pas UTC', () => {
  assert.equal(todayISO(new Date(2026, 11, 9, 23, 30)), '2026-12-09');
  assert.equal(todayISO(new Date(2026, 0, 5, 0, 5)), '2026-01-05');
});

test('stableStringify : même texte quel que soit l’ordre des clés', () => {
  assert.equal(stableStringify({ b: 1, a: { d: 1, c: 2 } }), stableStringify({ a: { c: 2, d: 1 }, b: 1 }));
  assert.notEqual(stableStringify({ a: 1 }), stableStringify({ a: 2 }));
});
