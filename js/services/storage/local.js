/**
 * Stockage local, dans le navigateur de l'appareil (localStorage).
 * Contient la copie chiffrée des données, le compteur de modifications non enregistrées
 * et la configuration GitHub. Rien de tout cela n'est partagé entre appareils.
 */
import { STORAGE_KEYS } from '../../config.js';

/**
 * @param {Pick<Storage, 'getItem'|'setItem'|'removeItem'>} storage Normalement window.localStorage
 */
export function createLocalStore(storage) {
  return {
    /** Copie chiffrée locale des données, ou null. */
    readBlob: () => storage.getItem(STORAGE_KEYS.blob),
    writeBlob: (text) => storage.setItem(STORAGE_KEYS.blob, text),

    /** Nombre de modifications non enregistrées sur GitHub. */
    readDirty: () => Number(storage.getItem(STORAGE_KEYS.dirty)) || 0,
    writeDirty: (count) => storage.setItem(STORAGE_KEYS.dirty, String(count)),
    clearDirty: () => storage.removeItem(STORAGE_KEYS.dirty),

    /** Configuration GitHub : { repo, token }. */
    readConfig() {
      try {
        return JSON.parse(storage.getItem(STORAGE_KEYS.config) || '{}');
      } catch {
        return {};
      }
    },
    writeConfig: (config) => storage.setItem(STORAGE_KEYS.config, JSON.stringify(config)),
  };
}
