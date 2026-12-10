/**
 * Réglages centralisés de l'application.
 *
 * Tout ce qu'on peut vouloir changer sans toucher à la logique est ici :
 * statuts, palettes de couleurs, clés de stockage, paramètres de chiffrement, textes d'état.
 */

/** Nom du fichier chiffré dans le dépôt GitHub (et sur le site). */
export const DATA_FILE = 'data.enc.json';

/** Version du format des données (voir state/migrations.js). */
export const SCHEMA_VERSION = 4;

/** Clés utilisées dans le localStorage. Ne pas les renommer : elles contiennent déjà tes données. */
export const STORAGE_KEYS = {
  blob: 'noelblob', // copie chiffrée locale
  dirty: 'noeldirty', // nombre de modifications non enregistrées
  config: 'noelcfg', // dépôt + jeton GitHub
  snow: 'noelsnow', // préférence d'animations
};

/** Paramètres de chiffrement. Les modifier rend les anciens fichiers illisibles. */
export const CRYPTO = {
  formatVersion: 1,
  iterations: 250000,
  hash: 'SHA-256',
  saltBytes: 16,
  ivBytes: 12,
};

/** Message de commit utilisé pour chaque sauvegarde sur GitHub. */
export const COMMIT_MESSAGE = 'Mise à jour du suivi';

/** Étapes de suivi d'un cadeau, dans l'ordre. */
export const STATUSES = [
  { key: 'idee', label: '💡 Idée' },
  { key: 'acheter', label: '🛒 À acheter' },
  { key: 'commande', label: '📦 Commandé' },
  { key: 'expedie', label: '🚚 Expédié' },
  { key: 'livre', label: '🏠 Livré' },
  { key: 'emballe', label: '🎁 Emballé' },
];

/** Statuts clés utilisés par les règles métier. */
export const STATUS = {
  idea: 'idee',
  toBuy: 'acheter',
  ordered: 'commande',
  shipped: 'expedie',
  delivered: 'livre',
  wrapped: 'emballe',
};

/**
 * Statut qu'ont les cadeaux d'un colis selon le statut du colis.
 * Les cadeaux emballés ne sont jamais modifiés (emballer est un geste manuel).
 */
export const PARCEL_TO_GIFT_STATUS = {
  attendu: STATUS.ordered,
  expedie: STATUS.shipped,
  livre: STATUS.delivered,
};

/** Statuts pour lesquels une date de livraison dépassée est considérée comme un retard. */
export const LATE_STATUSES = [STATUS.ordered, STATUS.shipped];

/** Tris proposés pour les personnes. */
export const PERSON_SORTS = [
  { key: 'add', label: 'Personnes : ordre d’ajout' },
  { key: 'alpha', label: 'Personnes : A → Z' },
  { key: 'cost', label: 'Personnes : les plus chères d’abord' },
  { key: 'left', label: 'Personnes : budget restant le plus bas' },
  { key: 'prog', label: 'Personnes : les moins avancées' },
];

/** Tris proposés pour les cadeaux d'une colonne. */
export const GIFT_SORTS = [
  { key: 'status', label: 'Cadeaux : par statut' },
  { key: 'alpha', label: 'Cadeaux : A → Z' },
  { key: 'price', label: 'Cadeaux : prix décroissant' },
  { key: 'eta', label: 'Cadeaux : date de livraison' },
];

/** Tris qui révèleraient des montants : remplacés par l'ordre d'ajout en mode discret. */
export const AMOUNT_REVEALING_PERSON_SORTS = ['cost', 'left'];

/** Mois (0 = janvier) et jour de Noël. */
export const CHRISTMAS = { month: 11, day: 25 };

/** Valeur plafond utilisée pour classer les personnes sans budget en dernier. */
export const NO_BUDGET_SORT_VALUE = 1e12;

/** Fonds de colonne disponibles (le premier est la valeur par défaut, stockée comme chaîne vide). */
export const THEME_BACKGROUNDS = [
  { key: 'sapin', label: 'Sapin', color: '#1a402b' },
  { key: 'noir', label: 'Noir', color: '#1c1c1c' },
  { key: 'bleu', label: 'Bleu', color: '#1f4e8c' },
  { key: 'turq', label: 'Turquoise', color: '#0f5656' },
  { key: 'jaune', label: 'Moutarde', color: '#6a500a' },
  { key: 'orange', label: 'Orange', color: '#8c4316' },
  { key: 'rouge', label: 'Rouge', color: '#9a2a24' },
  { key: 'violet', label: 'Violet', color: '#5b3a7a' },
  { key: 'creme', label: 'Crème', color: '#e9dfc4' },
  { key: 'ciel', label: 'Ciel', color: '#9fcdea' },
  { key: 'citron', label: 'Jaune vif', color: '#e6c84a' },
];

/** Couleurs de texte disponibles ("auto" = la plus lisible sur le fond). */
export const THEME_TEXTS = [
  { key: 'auto', label: 'Auto', color: '' },
  { key: 'creme', label: 'Crème', color: '#f6efe0' },
  { key: 'or', label: 'Or', color: '#e3b94c' },
  { key: 'menthe', label: 'Menthe', color: '#9be8b8' },
  { key: 'ciel', label: 'Ciel', color: '#a8d8ff' },
  { key: 'rose', label: 'Rose', color: '#ffb8cc' },
  { key: 'noir', label: 'Noir', color: '#111111' },
];

/** Contraste minimum (WCAG AA) exigé pour proposer une couleur de texte. */
export const MIN_CONTRAST = 4.5;

/** Papiers cadeaux : [couleur de fond, couleur du motif]. */
export const PAPERS = [
  ['#a32d2d', '#f09595'],
  ['#3b6d11', '#97c459'],
  ['#ba7517', '#fac775'],
  ['#185fa5', '#b5d4f4'],
  ['#888780', '#d3d1c7'],
  ['#993556', '#f4c0d1'],
];

/** Nombre de motifs de papier (voir css : .pt0, .pt1, .pt2). */
export const PAPER_PATTERNS = 3;

/** Pour chaque fond de colonne, l'indice du papier à éviter (même teinte que la colonne). */
export const PAPER_TO_AVOID = {
  '': 1,
  sapin: 1,
  noir: 4,
  bleu: 3,
  turq: 3,
  jaune: 2,
  orange: 2,
  rouge: 0,
  violet: 5,
  creme: 4,
  ciel: 3,
  citron: 2,
};

/** Noms de magasins connus, utilisés pour remplir le champ « Magasin » depuis un lien. */
export const SHOPS = {
  amazon: 'Amazon',
  fnac: 'Fnac',
  cdiscount: 'Cdiscount',
  darty: 'Darty',
  decathlon: 'Decathlon',
  leclerc: 'E.Leclerc',
  boulanger: 'Boulanger',
  ikea: 'IKEA',
  zalando: 'Zalando',
  aliexpress: 'AliExpress',
  vinted: 'Vinted',
  sephora: 'Sephora',
  cultura: 'Cultura',
  micromania: 'Micromania',
  lego: 'LEGO',
  rakuten: 'Rakuten',
  ebay: 'eBay',
  etsy: 'Etsy',
  carrefour: 'Carrefour',
  auchan: 'Auchan',
  maisonsdumonde: 'Maisons du Monde',
  leroymerlin: 'Leroy Merlin',
  castorama: 'Castorama',
  manomano: 'ManoMano',
  kiabi: 'Kiabi',
};

/** Textes affichés dans le pied de page selon l'état de la sauvegarde. */
export const STATUS_TEXT = {
  saving: 'Enregistrement…',
  savedLocal: '💾 Enregistré sur cet appareil',
  synced: '☁️ Synchronisé',
  local: '💾 Local',
  pending: '⚠️ Modifications non enregistrées',
  cancelled: '⚠️ Enregistrement annulé',
  undone: '↩️ Modifications annulées',
  checking: 'Vérification du dépôt…',
  remoteEmpty: '⚠️ Aucun fichier sur le dépôt : un premier enregistrement est à faire',
  remoteDifferent: '⚠️ Le dépôt contient d’autres données : Enregistrer les remplacera',
  remoteUnreadable: '⚠️ Le fichier du dépôt est illisible avec ce mot de passe',
};
