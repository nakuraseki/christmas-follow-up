/**
 * Lecture seule du fichier chiffré publié avec le site (sans jeton GitHub).
 * Permet d'ouvrir ses données sur un nouvel appareil avec le seul mot de passe,
 * mais sans pouvoir les enregistrer sur le dépôt.
 */
import { DATA_FILE } from '../../config.js';

/**
 * @param {{fetchFn?: typeof fetch, path?: string}} [options]
 */
export function createStaticProvider({ fetchFn = globalThis.fetch?.bind(globalThis), path = DATA_FILE } = {}) {
  return {
    canWrite: false,
    revision: null,

    async read() {
      try {
        const response = await fetchFn(`${path}?t=${Date.now()}`, { cache: 'no-store' });
        return { text: response.ok ? await response.text() : null };
      } catch {
        return { text: null };
      }
    },

    async write() {
      throw new Error('Ce fournisseur est en lecture seule.');
    },
  };
}
