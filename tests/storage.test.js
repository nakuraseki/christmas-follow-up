import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGitHubProvider, GitHubError } from '../js/services/storage/github.js';
import { createStaticProvider } from '../js/services/storage/static.js';
import { createRemote } from '../js/services/storage/index.js';
import { createLocalStore } from '../js/services/storage/local.js';
import { fakeGitHub, memoryStorage } from './helpers/fakes.js';

const CONFIG = { repo: 'moi/noel', token: 'good-token' };

test('GitHub : fichier absent (404) → texte nul et pas de révision', async () => {
  const gh = fakeGitHub();
  const provider = createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn });
  assert.deepEqual(await provider.read(), { text: null });
  assert.equal(provider.revision, null);
});

test('GitHub : lecture du contenu et mémorisation du sha', async () => {
  const gh = fakeGitHub({ content: '{"v":1}' });
  const provider = createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn });
  assert.deepEqual(await provider.read(), { text: '{"v":1}' });
  assert.equal(provider.revision, 'sha-1');
});

test('GitHub : création puis mise à jour du fichier (le sha avance)', async () => {
  const gh = fakeGitHub();
  const provider = createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn });
  await provider.read();
  await provider.write('premier');
  assert.equal(gh.state.content, 'premier');
  const first = provider.revision;
  await provider.write('second');
  assert.equal(gh.state.content, 'second');
  assert.notEqual(provider.revision, first);
});

test('GitHub : un conflit (409) est réessayé une fois après relecture', async () => {
  const gh = fakeGitHub({ content: 'v1' });
  const provider = createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn });
  await provider.read();
  gh.externalWrite('modifié ailleurs'); // le sha connu est maintenant périmé
  await provider.write('ma version');
  assert.equal(gh.state.content, 'ma version');
  assert.equal(gh.state.puts, 2, 'un premier essai refusé, un second accepté');
});

test('GitHub : un conflit persistant fait échouer l’écriture', async () => {
  const gh = fakeGitHub({ content: 'v1' });
  const provider = createGitHubProvider(CONFIG, { fetchFn: gh.fetchFn });
  await provider.read();
  gh.state.rejectNextPut = 5;
  await assert.rejects(provider.write('x'), (e) => e instanceof GitHubError && e.status === 409);
});

test('GitHub : jeton refusé → erreur « GitHub 401 »', async () => {
  const gh = fakeGitHub({ content: 'v1' });
  const provider = createGitHubProvider({ ...CONFIG, token: 'mauvais' }, { fetchFn: gh.fetchFn });
  await assert.rejects(provider.read(), (e) => e.message === 'GitHub 401' && e.status === 401);
});

test('GitHub : nom de dépôt invalide refusé avant tout appel réseau', () => {
  for (const repo of ['', 'sans-slash', 'a/b/c', '../x/y', 'a b/c']) {
    assert.throws(() => createGitHubProvider({ repo, token: 't' }, { fetchFn: () => {} }), /dépôt invalide/);
  }
});

test('fichier public : lecture seule, texte nul si introuvable ou hors ligne', async () => {
  const ok = createStaticProvider({ fetchFn: async () => ({ ok: true, text: async () => 'contenu' }) });
  assert.deepEqual(await ok.read(), { text: 'contenu' });
  assert.equal(ok.canWrite, false);
  const missing = createStaticProvider({ fetchFn: async () => ({ ok: false }) });
  assert.deepEqual(await missing.read(), { text: null });
  const offline = createStaticProvider({ fetchFn: async () => { throw new Error('réseau'); } });
  assert.deepEqual(await offline.read(), { text: null });
  await assert.rejects(ok.write('x'), /lecture seule/);
});

test('choix du fournisseur : GitHub si dépôt et jeton, sinon lecture seule', () => {
  const fetchFn = async () => ({});
  assert.equal(createRemote(CONFIG, { fetchFn }).canWrite, true);
  assert.equal(createRemote({ repo: 'moi/noel' }, { fetchFn }).canWrite, false);
  assert.equal(createRemote({ token: 't' }, { fetchFn }).canWrite, false);
  assert.equal(createRemote({}, { fetchFn }).canWrite, false);
});

test('stockage local : copie chiffrée, compteur et configuration, avec les clés historiques', () => {
  const raw = memoryStorage();
  const local = createLocalStore(raw);
  assert.equal(local.readBlob(), null);
  assert.equal(local.readDirty(), 0);
  assert.deepEqual(local.readConfig(), {});
  local.writeBlob('abc');
  local.writeDirty(3);
  local.writeConfig({ repo: 'a/b', token: 't' });
  assert.equal(local.readBlob(), 'abc');
  assert.equal(local.readDirty(), 3);
  assert.deepEqual(local.readConfig(), { repo: 'a/b', token: 't' });
  assert.deepEqual(Object.keys(raw.dump()).sort(), ['noelblob', 'noelcfg', 'noeldirty'], 'mêmes clés que l’ancien site');
  local.clearDirty();
  assert.equal(local.readDirty(), 0);
  raw.setItem('noelcfg', '{pas du json');
  assert.deepEqual(local.readConfig(), {}, 'une configuration corrompue ne fait pas planter');
});
