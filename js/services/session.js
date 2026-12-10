/**
 * Session de travail : les données déchiffrées, leurs modifications et leur enregistrement.
 *
 * Rôle :
 *  - ouvrir les données (copie distante ou copie locale en attente) avec le mot de passe ;
 *  - enregistrer chaque modification dans la copie locale chiffrée ;
 *  - compter les modifications non enregistrées et les envoyer d'un coup (un seul commit) ;
 *  - annuler les modifications depuis le dernier enregistrement.
 *
 * Cette classe ne connaît ni l'écran ni le navigateur : tout ce dont elle dépend
 * (stockage local, fournisseur distant) lui est fourni, ce qui permet de la tester seule.
 */
import { cloneJson, stableStringify } from '../lib/canonical.js';
import { migrate } from '../state/migrations.js';
import { decrypt, encrypt } from './crypto.js';

/** @typedef {'saving'|'savedLocal'|'synced'|'local'|'pending'|'cancelled'|'undone'|'checking'|'remoteEmpty'|'remoteDifferent'|'remoteUnreadable'|'error'} StatusCode */

export class Session {
  #password;
  #local;
  #remote;
  #onStatus;
  #data;
  #snapshot;
  #dirty;
  #persisting = null; // écriture locale en cours (ou null)
  #persistAgain = false; // des changements sont arrivés pendant l'écriture
  #committing = false;

  /** Utiliser Session.open() plutôt que ce constructeur. */
  constructor({ password, local, remote, data, snapshot, dirty, onStatus }) {
    this.#password = password;
    this.#local = local;
    this.#remote = remote;
    this.#data = data;
    this.#snapshot = snapshot;
    this.#dirty = dirty;
    this.#onStatus = onStatus;
  }

  /**
   * Ouvre une session.
   * @param {object} params
   * @param {string} params.password
   * @param {ReturnType<import('./storage/local.js').createLocalStore>} params.local
   * @param {{canWrite: boolean, revision: any, read: Function, write: Function}} params.remote
   * @param {(code: StatusCode, detail?: string) => void} [params.onStatus]
   * @throws {WrongPasswordError} mot de passe incorrect
   * @throws {Error} lecture distante impossible (ex. « GitHub 401 »)
   */
  static async open({ password, local, remote, onStatus = () => {} }) {
    const { text: remoteText } = await remote.read();
    const localText = local.readBlob();
    const pending = remote.canWrite ? local.readDirty() : 0;

    // Des modifications locales non enregistrées passent avant la version distante.
    let text = remoteText;
    let dirty = 0;
    if (pending && localText) {
      text = localText;
      dirty = pending;
    } else if (!text) {
      text = localText;
    }

    const data = migrate(text ? await decrypt(text, password) : null);

    // Point de retour de « Annuler » : la dernière version enregistrée (la distante), sinon l'état chargé.
    let snapshot = cloneJson(data);
    if (dirty && remoteText) {
      try {
        snapshot = migrate(await decrypt(remoteText, password));
      } catch {
        /* version distante illisible : on garde l'état chargé comme point de retour */
      }
    }

    const session = new Session({ password, local, remote, data, snapshot, dirty, onStatus });
    onStatus(remote.canWrite ? (dirty ? 'pending' : 'synced') : 'local');
    return session;
  }

  /** Les données courantes. Pour les modifier, passer par change(). */
  get data() {
    return this.#data;
  }

  /** Nombre de modifications non enregistrées. */
  get dirtyCount() {
    return this.#dirty;
  }

  /** Vrai si un enregistrement distant est possible (jeton GitHub configuré). */
  get canSync() {
    return this.#remote.canWrite;
  }

  /**
   * Applique une modification, puis la sauvegarde dans la copie locale chiffrée.
   * Compte une modification à enregistrer si la synchro distante est configurée.
   *
   * La modification et le compteur sont appliqués immédiatement (avant le premier « await ») :
   * l'écran peut se redessiner tout de suite. La promesse renvoyée se termine quand la copie locale
   * chiffrée est écrite, ce qui prend un instant (dérivation de la clé).
   * @param {(data: object) => void} mutator Fonction qui modifie les données reçues
   * @returns {Promise<void>}
   */
  async change(mutator) {
    const before = stableStringify(this.#data);
    mutator(this.#data);
    // Une action qui ne change rien (déposer un cadeau là où il est, enregistrer une fiche inchangée…)
    // n'est pas une modification : pas de compteur, pas d'enregistrement.
    if (stableStringify(this.#data) === before) return false;
    if (this.canSync) this.#dirty += 1;
    else this.#onStatus('savedLocal');
    // Le compteur n'est écrit sur l'appareil qu'avec la copie chiffrée qui le contient (voir #persistLocal),
    // pour que les deux restent toujours cohérents, même si la page est fermée juste après.
    await this.#persistLocal();
    return true;
  }

  /**
   * Annule toutes les modifications faites depuis le dernier enregistrement.
   * @returns {Promise<boolean>} faux s'il n'y avait rien à annuler
   */
  async undo() {
    if (!this.#dirty) return false;
    this.#data = cloneJson(this.#snapshot);
    this.#dirty = 0;
    this.#local.clearDirty();
    await this.#persistLocal();
    this.#onStatus('undone');
    return true;
  }

  /**
   * Envoie les données sur le dépôt, en un seul enregistrement.
   * @param {{confirmOverwrite?: () => Promise<boolean>|boolean}} [options]
   *        confirmOverwrite est appelée si le dépôt a changé depuis le chargement (autre appareil).
   * @returns {Promise<'saved'|'cancelled'|'noop'|'error'>}
   */
  async commit({ confirmOverwrite = () => true } = {}) {
    if (!this.canSync || !this.#dirty || this.#committing) return 'noop';
    this.#committing = true;
    this.#onStatus('saving');
    try {
      const known = this.#remote.revision;
      await this.#remote.read();
      const changedElsewhere = this.#remote.revision && this.#remote.revision !== known;
      if (changedElsewhere && !(await confirmOverwrite())) {
        this.#remote.revision = known;
        this.#onStatus('cancelled');
        return 'cancelled';
      }
      const text = await encrypt(this.#data, this.#password);
      this.#local.writeBlob(text);
      await this.#remote.write(text);
      this.#dirty = 0;
      this.#local.clearDirty();
      this.#snapshot = cloneJson(this.#data);
      this.#onStatus('synced');
      return 'saved';
    } catch (error) {
      this.#onStatus('error', error.message);
      return 'error';
    } finally {
      this.#committing = false;
    }
  }

  /**
   * Change de fournisseur distant (nouveau dépôt ou nouveau jeton) et compare avec ce qu'il contient.
   * Ne compte une modification à enregistrer que si c'est nécessaire.
   * @param {object} remote Nouveau fournisseur distant
   * @returns {Promise<'readonly'|'missing'|'different'|'same'|'unreadable'|'error'>}
   */
  async setRemote(remote) {
    this.#remote = remote;
    if (!remote.canWrite) return 'readonly';
    this.#onStatus('checking');
    try {
      const { text } = await remote.read();
      let result;
      if (!text) {
        result = 'missing';
      } else {
        let remoteData;
        try {
          remoteData = migrate(await decrypt(text, this.#password));
        } catch {
          this.#onStatus('remoteUnreadable');
          return 'unreadable';
        }
        result = stableStringify(remoteData) === stableStringify(this.#data) ? 'same' : 'different';
      }
      if (result === 'same') {
        this.#onStatus('synced');
      } else {
        this.#dirty = Math.max(this.#dirty, 1);
        this.#local.writeDirty(this.#dirty);
        this.#onStatus(result === 'missing' ? 'remoteEmpty' : 'remoteDifferent');
      }
      return result;
    } catch (error) {
      this.#onStatus('error', error.message);
      return 'error';
    }
  }

  /** Copie lisible des données, pour l'export. */
  exportJson() {
    return JSON.stringify(this.#data, null, 2);
  }

  /** Verrouille : attend la fin de l'écriture locale, puis oublie le mot de passe et les données en mémoire. */
  async close() {
    await this.#persisting;
    this.#password = '';
    this.#data = null;
    this.#snapshot = null;
  }

  /**
   * Chiffre l'état courant dans la copie locale.
   * Une seule écriture à la fois : si d'autres changements arrivent pendant ce temps,
   * une seule écriture supplémentaire suffit (elle contient déjà tout).
   */
  #persistLocal() {
    this.#persistAgain = true;
    if (!this.#persisting) {
      this.#persisting = (async () => {
        while (this.#persistAgain) {
          this.#persistAgain = false;
          try {
            if (this.#data) {
              this.#local.writeBlob(await encrypt(this.#data, this.#password));
              if (this.#dirty) this.#local.writeDirty(this.#dirty);
              else this.#local.clearDirty();
            }
          } catch (error) {
            this.#onStatus('error', error.message);
          }
        }
        this.#persisting = null;
      })();
    }
    return this.#persisting;
  }
}
