/**
 * Stockage distant dans un dépôt GitHub, via l'API « Contents ».
 *
 * Tous les fournisseurs distants ont la même forme :
 *   canWrite : booléen
 *   revision : identifiant de la version connue (le « sha » de GitHub), ou null
 *   read()   : Promise<{ text: string|null }>   (met à jour revision)
 *   write(text) : Promise<void>                 (met à jour revision)
 * Pour passer à un autre serveur plus tard, il suffit d'écrire un fichier de même forme.
 */
import { COMMIT_MESSAGE, DATA_FILE } from '../../config.js';

/** Erreur renvoyée par GitHub ; `status` contient le code HTTP. */
export class GitHubError extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.name = 'GitHubError';
    this.status = status;
  }
}

const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

/**
 * Fournisseur GitHub avec droit d'écriture.
 * @param {{repo: string, token: string}} config Dépôt « utilisateur/nom » et jeton
 * @param {{fetchFn?: typeof fetch, path?: string}} [options]
 */
export function createGitHubProvider({ repo, token }, { fetchFn = globalThis.fetch.bind(globalThis), path = DATA_FILE } = {}) {
  if (!REPO_PATTERN.test(repo)) throw new Error('Nom de dépôt invalide : utilise « utilisateur/nom ».');
  const url = `https://api.github.com/repos/${repo}/contents/${path}`;
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' };

  const provider = {
    canWrite: true,
    revision: null,

    async read() {
      const response = await fetchFn(`${url}?t=${Date.now()}`, { headers, cache: 'no-store' });
      if (response.status === 404) {
        provider.revision = null;
        return { text: null };
      }
      if (!response.ok) throw new GitHubError(response.status);
      const json = await response.json();
      provider.revision = json.sha;
      return { text: atob(json.content.replace(/\n/g, '')) };
    },

    async write(text, isRetry = false) {
      const body = { message: COMMIT_MESSAGE, content: btoa(text), ...(provider.revision && { sha: provider.revision }) };
      const response = await fetchFn(url, { method: 'PUT', headers, body: JSON.stringify(body) });
      // Conflit de version : on relit la version courante, puis on réessaie une seule fois.
      if ((response.status === 409 || response.status === 422) && !isRetry) {
        await provider.read();
        return provider.write(text, true);
      }
      if (!response.ok) throw new GitHubError(response.status);
      provider.revision = (await response.json()).content.sha;
    },
  };
  return provider;
}
