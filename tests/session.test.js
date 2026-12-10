import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../js/services/session.js';
import { createGitHubProvider } from '../js/services/storage/github.js';
import { createStaticProvider } from '../js/services/storage/static.js';
import { createLocalStore } from '../js/services/storage/local.js';
import { decrypt, encrypt, WrongPasswordError } from '../js/services/crypto.js';
import { addGift } from '../js/domain/gifts.js';
import { addPerson } from '../js/domain/people.js';
import { fakeGitHub, memoryStorage } from './helpers/fakes.js';

const PASSWORD = 'mot-de-passe-de-test';
const CONFIG = { repo: 'moi/noel', token: 'good-token' };

const vault = (people = []) => ({ schema: 4, people, items: [], parcels: [], orders: [] });

/** Prépare un environnement : faux GitHub, stockage local, journal des statuts. */
function setup({ content = null, localBlob = null, dirty = 0, writable = true } = {}) {
  const gh = fakeGitHub({ content });
  const raw = memoryStorage({
    ...(localBlob && { noelblob: localBlob }),
    ...(dirty && { noeldirty: String(dirty) }),
  });
  const local = createLocalStore(raw);
  const remote = writable
    ? createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn })
    : createStaticProvider({ fetchFn: async () => (gh.state.content ? { ok: true, text: async () => gh.state.content } : { ok: false }) });
  const statuses = [];
  const open = () => Session.open({ password: PASSWORD, local, remote, onStatus: (code) => statuses.push(code) });
  return { gh, raw, local, remote, statuses, open };
}

const addMom = (data) => addPerson(data, { name: 'Maman', budget: 50 });
const addCadeau = (data, pid, name = 'Livre') => addGift(data, { pid, name, price: 10, status: 'idee' });

test('ouverture : premier lancement, données vides', async () => {
  const env = setup();
  const session = await env.open();
  assert.deepEqual(session.data, vault());
  assert.equal(session.dirtyCount, 0);
});

test('ouverture : lit et déchiffre la version du dépôt', async () => {
  const remoteText = await encrypt(vault([{ id: 1, name: 'Papa', budget: 0 }]), PASSWORD);
  const env = setup({ content: remoteText });
  const session = await env.open();
  assert.equal(session.data.people[0].name, 'Papa');
  assert.equal(env.statuses.at(-1), 'synced');
});

test('ouverture : mauvais mot de passe refusé', async () => {
  const env = setup({ content: await encrypt(vault(), 'autre-mot-de-passe') });
  await assert.rejects(env.open(), WrongPasswordError);
});

test('ouverture : un jeton refusé par GitHub fait échouer la lecture', async () => {
  const env = setup({ content: await encrypt(vault(), PASSWORD) });
  env.gh.state.content = 'x';
  const bad = createGitHubProvider({ ...CONFIG, token: 'faux' }, { fetchFn: env.gh.fetchFn });
  await assert.rejects(Session.open({ password: PASSWORD, local: env.local, remote: bad }), /GitHub 401/);
});

test('ouverture : ancien fichier (cadeaux avec nom en texte) migré automatiquement', async () => {
  const legacy = { budget: 100, items: [{ id: 5, name: 'Livre', person: 'Maman', price: 10 }] };
  const env = setup({ content: await encrypt(legacy, PASSWORD) });
  const session = await env.open();
  assert.equal(session.data.people[0].name, 'Maman');
  assert.equal(session.data.items[0].pid, session.data.people[0].id);
});

test('ouverture : des modifications locales non enregistrées passent avant la version du dépôt', async () => {
  const remoteText = await encrypt(vault([{ id: 1, name: 'Version du dépôt', budget: 0 }]), PASSWORD);
  const localText = await encrypt(vault([{ id: 2, name: 'Version locale', budget: 0 }]), PASSWORD);
  const env = setup({ content: remoteText, localBlob: localText, dirty: 4 });
  const session = await env.open();
  assert.equal(session.data.people[0].name, 'Version locale');
  assert.equal(session.dirtyCount, 4);
  assert.equal(env.statuses.at(-1), 'pending');
  // « Annuler » ramène à la version du dépôt.
  await session.undo();
  assert.equal(session.data.people[0].name, 'Version du dépôt');
});

test('modification : copie locale chiffrée à chaque changement, compteur seulement si synchro configurée', async () => {
  const env = setup();
  const session = await env.open();
  await session.change((d) => addMom(d));
  await session.change((d) => addCadeau(d, d.people[0].id));
  assert.equal(session.dirtyCount, 2);
  assert.equal(env.local.readDirty(), 2);
  const stored = await decrypt(env.local.readBlob(), PASSWORD);
  assert.equal(stored.items.length, 1, 'la copie locale contient bien les modifications');
  assert.equal(env.gh.state.puts, 0, 'rien n’est envoyé à GitHub tant qu’on n’enregistre pas');
});

test('modification sans synchro (lecture seule) : pas de compteur, statut « enregistré sur cet appareil »', async () => {
  const env = setup({ writable: false });
  const session = await env.open();
  assert.equal(session.canSync, false);
  await session.change((d) => addMom(d));
  assert.equal(session.dirtyCount, 0);
  assert.equal(env.statuses.at(-1), 'savedLocal');
  assert.equal(await session.commit(), 'noop');
  assert.ok(env.local.readBlob(), 'les données restent sur l’appareil');
});

test('enregistrement : un seul envoi pour plusieurs modifications, compteur remis à zéro', async () => {
  const env = setup();
  const session = await env.open();
  await session.change((d) => addMom(d));
  await session.change((d) => addCadeau(d, d.people[0].id, 'A'));
  await session.change((d) => addCadeau(d, d.people[0].id, 'B'));
  assert.equal(await session.commit(), 'saved');
  assert.equal(env.gh.state.puts, 1, 'un seul commit');
  assert.equal(session.dirtyCount, 0);
  assert.equal(env.local.readDirty(), 0);
  const published = await decrypt(env.gh.state.content, PASSWORD);
  assert.equal(published.items.length, 2);
  assert.equal(await session.commit(), 'noop', 'rien à enregistrer');
  assert.equal(env.gh.state.puts, 1);
});

test('annulation : revient au dernier enregistrement', async () => {
  const env = setup();
  const session = await env.open();
  await session.change((d) => addMom(d));
  await session.commit();
  await session.change((d) => addCadeau(d, d.people[0].id));
  await session.change((d) => (d.people[0].name = 'Changé'));
  assert.equal(await session.undo(), true);
  assert.equal(session.data.people[0].name, 'Maman');
  assert.equal(session.data.items.length, 0);
  assert.equal(session.dirtyCount, 0);
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).items.length, 0, 'la copie locale est annulée aussi');
  assert.equal(await session.undo(), false, 'rien à annuler');
});

test('enregistrement : dépôt modifié ailleurs → confirmation demandée, refus respecté', async () => {
  const env = setup({ content: await encrypt(vault(), PASSWORD) });
  const session = await env.open();
  await session.change((d) => addMom(d));
  env.gh.externalWrite(await encrypt(vault([{ id: 9, name: 'Autre appareil', budget: 0 }]), PASSWORD));
  let asked = 0;
  const refuse = () => (asked++, false);
  assert.equal(await session.commit({ confirmOverwrite: refuse }), 'cancelled');
  assert.equal(asked, 1);
  assert.equal(env.gh.state.puts, 0, 'rien n’a été écrasé');
  assert.equal(session.dirtyCount, 1, 'les modifications restent en attente');
  assert.equal(await session.commit({ confirmOverwrite: () => true }), 'saved');
  assert.equal((await decrypt(env.gh.state.content, PASSWORD)).people[0].name, 'Maman');
});

test('enregistrement : pas de confirmation si le dépôt n’a pas bougé', async () => {
  const env = setup({ content: await encrypt(vault(), PASSWORD) });
  const session = await env.open();
  await session.change((d) => addMom(d));
  let asked = 0;
  assert.equal(await session.commit({ confirmOverwrite: () => (asked++, true) }), 'saved');
  assert.equal(asked, 0);
});

test('enregistrement : une erreur GitHub est signalée et les modifications sont conservées', async () => {
  const env = setup();
  const session = await env.open();
  await session.change((d) => addMom(d));
  env.gh.state.rejectNextPut = 5;
  assert.equal(await session.commit(), 'error');
  assert.equal(env.statuses.at(-1), 'error');
  assert.equal(session.dirtyCount, 1);
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).people.length, 1);
});

test('changement de jeton : même contenu → rien à enregistrer', async () => {
  const text = await encrypt(vault([{ id: 1, name: 'Maman', budget: 0 }]), PASSWORD);
  const env = setup({ content: text });
  const session = await env.open();
  const fresh = createGitHubProvider(CONFIG, { fetchFn: env.gh.fetchFn });
  assert.equal(await session.setRemote(fresh), 'same');
  assert.equal(session.dirtyCount, 0);
});

test('changement de jeton : même contenu mais champs dans un autre ordre → toujours « identique »', async () => {
  const reordered = { items: [], people: [{ budget: 0, name: 'Maman', id: 1 }], schema: 4, parcels: [], orders: [] };
  const env = setup({ content: await encrypt(reordered, PASSWORD) });
  const session = await env.open();
  assert.equal(await session.setRemote(createGitHubProvider(CONFIG, { fetchFn: env.gh.fetchFn })), 'same');
});

test('changement de jeton : dépôt vide → un premier enregistrement est à faire', async () => {
  const env = setup({ writable: false });
  const session = await env.open();
  await session.change((d) => addMom(d));
  const gh = fakeGitHub();
  assert.equal(await session.setRemote(createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn })), 'missing');
  assert.equal(session.dirtyCount, 1);
  assert.equal(await session.commit(), 'saved');
  assert.ok(gh.state.content, 'le fichier est créé sur le dépôt');
});

test('changement de jeton : dépôt différent → avertissement, rien d’envoyé tout seul', async () => {
  const env = setup({ writable: false });
  const session = await env.open();
  await session.change((d) => addMom(d));
  const gh = fakeGitHub({ content: await encrypt(vault([{ id: 9, name: 'Autre', budget: 0 }]), PASSWORD) });
  assert.equal(await session.setRemote(createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn })), 'different');
  assert.equal(session.dirtyCount, 1);
  assert.equal(gh.state.puts, 0);
});

test('changement de jeton : fichier chiffré avec un autre mot de passe → on ne l’écrase pas', async () => {
  const env = setup({ writable: false });
  const session = await env.open();
  const gh = fakeGitHub({ content: await encrypt(vault(), 'un-autre-mot-de-passe') });
  assert.equal(await session.setRemote(createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn })), 'unreadable');
  assert.equal(session.dirtyCount, 0);
  assert.equal(env.statuses.at(-1), 'remoteUnreadable');
});

test('changement de jeton : jeton invalide → erreur signalée', async () => {
  const env = setup({ writable: false });
  const session = await env.open();
  const gh = fakeGitHub({ content: 'x' });
  const bad = createGitHubProvider({ ...CONFIG, token: 'faux' }, { fetchFn: gh.fetchFn });
  assert.equal(await session.setRemote(bad), 'error');
  assert.equal(env.statuses.at(-1), 'error');
  assert.equal(session.dirtyCount, 0);
});

test('verrouillage : le mot de passe et les données sont oubliés', async () => {
  const env = setup();
  const session = await env.open();
  await session.close();
  assert.equal(session.data, null);
});

test('export : JSON lisible des données', async () => {
  const env = setup();
  const session = await env.open();
  await session.change((d) => addMom(d));
  assert.equal(JSON.parse(session.exportJson()).people[0].name, 'Maman');
});

test('modification : appliquée et comptée immédiatement, avant la fin du chiffrement local', async () => {
  const env = setup();
  const session = await env.open();
  const pending = session.change((d) => addMom(d));
  assert.equal(session.data.people.length, 1, 'visible tout de suite');
  assert.equal(session.dirtyCount, 1);
  await pending;
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).people.length, 1);
});

test('modifications rapprochées : la copie locale finit toujours à jour (écritures regroupées)', async () => {
  const env = setup();
  const session = await env.open();
  const all = [];
  for (let i = 0; i < 6; i++) all.push(session.change((d) => addMom(d)));
  await Promise.all(all);
  assert.equal(session.dirtyCount, 6);
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).people.length, 6);
});

test('verrouillage juste après une modification : rien n’est perdu', async () => {
  const env = setup();
  const session = await env.open();
  session.change((d) => addMom(d)); // volontairement sans await
  session.change((d) => addMom(d));
  await session.close();
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).people.length, 2);
});

test('compteur et copie locale restent cohérents : le compteur n’est écrit qu’avec la copie chiffrée', async () => {
  const env = setup();
  const session = await env.open();
  const pending = session.change((d) => addMom(d));
  assert.equal(session.dirtyCount, 1, 'compté en mémoire tout de suite');
  assert.equal(env.local.readDirty(), 0, 'pas encore écrit sur l’appareil tant que la copie n’est pas prête');
  await pending;
  assert.equal(env.local.readDirty(), 1);
  assert.equal((await decrypt(env.local.readBlob(), PASSWORD)).people.length, 1);
});

test('une modification qui ne change rien n’est pas comptée', async () => {
  const session = await setup().open();
  const changed = await session.change(() => {});
  assert.equal(changed, false);
  assert.equal(session.dirtyCount, 0);
  assert.equal(await session.change((data) => { data.people.push({ id: 9, name: 'Z', budget: 0 }); }), true);
  assert.equal(session.dirtyCount, 1);
  assert.equal(await session.change((data) => { data.people[0].name = data.people[0].name; }), false);
  assert.equal(session.dirtyCount, 1);
});
