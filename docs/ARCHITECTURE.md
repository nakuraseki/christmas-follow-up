# Architecture

## Principe : trois couches qui ne se mélangent pas

```
ui/        affiche et reçoit les clics          ← connaît domain/ et services/
domain/    règles métier, calculs               ← ne connaît ni l'écran ni le stockage
services/  chiffrement, stockage, session       ← ne connaît pas l'écran
```

Règle d'or : une règle métier (« un cadeau emballé va en bas de liste ») s'écrit dans `domain/`, jamais dans l'interface.
C'est ce qui permet de la tester sans navigateur.

## Le chemin d'une modification

1. L'interface appelle `session.change((data) => addGift(data, saisie))`.
2. `addGift` (dans `domain/`) modifie les données.
3. La session chiffre les données et les écrit dans la copie locale de l'appareil, puis ajoute 1 au compteur « modifications non enregistrées ».
4. Au clic sur **Enregistrer**, `session.commit()` envoie tout en **un seul** commit sur GitHub.
5. **Annuler** (`session.undo()`) revient à la dernière version enregistrée.

## L'interface (js/ui/)

| Fichier | Rôle |
|---|---|
| `app.js` | Chef d'orchestre : relie les boutons, les fenêtres et la session. Aucune règle métier. |
| `columns.js`, `summary.js` | Fabriquent le HTML des colonnes et du bandeau du haut (tout texte saisi passe par `escapeHtml`). |
| `dialogs.js` | Fenêtres cadeau, personne et synchro GitHub. Elles remplissent et lisent leur formulaire, rien d'autre. |
| `effects.js` | Neige et confettis. |
| `dom.js` | Raccourcis pour manipuler la page. |

L'écran se redessine **immédiatement** après une modification ; le chiffrement de la copie locale (environ 0,2 s) se fait en arrière-plan,
et les modifications rapprochées sont regroupées en une seule écriture. Le compteur « non enregistrées » n'est écrit sur l'appareil
qu'avec la copie chiffrée qui le contient, pour qu'une page fermée au mauvais moment ne les rende jamais incohérents.

## Les fichiers importants

| Fichier | Rôle |
|---|---|
| `js/config.js` | Tous les réglages : statuts, palettes, clés de stockage, textes d'état. |
| `js/services/crypto.js` | Chiffrer / déchiffrer. Le format `{v, s, i, d}` ne doit jamais changer sans migration. |
| `js/services/session.js` | Données ouvertes, compteur de modifications, annulation, enregistrement, changement de jeton. |
| `js/services/storage/` | Un fichier par fournisseur de stockage : `local.js` (navigateur), `github.js`, `static.js` (lecture du site). |
| `js/state/migrations.js` | Fait passer les anciennes données au format actuel. |
| `js/domain/view.js` | Calcule ce que l'écran doit montrer : totaux, colonnes filtrées et triées. |
| `js/domain/orders.js` | Commandes : frais, cadeaux d'une commande, déplacement entre colis. |
| `js/ui/orders.js` | Onglet « Commandes » (HTML des cartes, destinations de « Déplacer vers… »). |
| `js/domain/shipping.js` | Règles qui relient cadeaux et colis (propagation des statuts, retards, colis vides). |
| `js/modules/parcels/` | Colis : modèle, statuts, transporteurs, liens de suivi. Indépendant du reste (voir plus bas). |

## Format des données (version 3)

```json
{
  "schema": 3,
  "people":  [{ "id": 1, "name": "Maman", "budget": 100, "bg": "bleu", "fg": "auto" }],
  "items":   [{ "id": 2, "pid": 1, "name": "Foulard", "price": 35, "store": "", "url": "",
                "status": "commande", "notes": "", "parcelId": 3, "orderId": null }],
  "parcels": [{ "id": 3, "label": "", "carrier": "ups", "number": "1Z…", "eta": "2026-12-20", "status": "attendu" }],
  "orders":  []
}
```

Un cadeau appartient à au plus un colis et au plus une commande. Le suivi (transporteur, numéro, date estimée) vit dans le colis,
jamais dans le cadeau. Une commande : `{ id, store, shipping, otherFees, notes }`.

## Cadeaux et colis : les règles (`domain/shipping.js`)

- Statut du colis → statut des cadeaux, **dans les deux sens** : Attendu → Commandé, Expédié → Expédié, Livré → Livré.
- Un cadeau **emballé** n'est jamais modifié.
- Un cadeau rattaché à un colis prend le statut du colis ; sorti d'un colis, il repasse à Commandé s'il était expédié ou livré.
- Le statut d'un cadeau reste modifiable à la main ; le prochain changement de statut du colis réaligne tout.
- Un colis sans cadeau est supprimé automatiquement.
- Retard : cadeau commandé ou expédié dont le colis a dépassé sa date estimée sans être livré.

Le module colis ne connaît pas les cadeaux : `setParcelStatus()` renvoie `{id, from, to}` et c'est `shipping.js`
qui en tire les conséquences. Chaque fonction de `shipping.js` renvoie les identifiants des cadeaux modifiés
(pour afficher « N cadeaux mis à jour »).

## Recettes

**Ajouter un statut** : une ligne dans `STATUSES` (`config.js`). Les tests vérifient l'ordre.

**Ajouter une couleur de colonne ou de texte** : une ligne dans `THEME_BACKGROUNDS` ou `THEME_TEXTS`.
Un test vérifie que chaque fond propose au moins un texte lisible.

**Ajouter un transporteur** : une ligne dans `js/modules/parcels/carriers.js`.

**Changer la structure des données** :
1. Incrémenter `SCHEMA_VERSION` dans `config.js`.
2. Ajouter la fonction `MIGRATIONS[ancienneVersion]` dans `state/migrations.js`.
3. Écrire le test dans `tests/migrations.test.js`.
Les anciens fichiers se mettent à jour tout seuls à l'ouverture.

**Brancher un autre serveur que GitHub** : créer `js/services/storage/monserveur.js` avec la même forme que `github.js`
(`canWrite`, `revision`, `read()`, `write(text)`), puis l'ajouter dans `storage/index.js`. Le reste ne change pas.
Le serveur ne voit alors que des blocs chiffrés.

## Commandes (`domain/orders.js`)

- Les frais (livraison + autres) appartiennent à la commande : jamais dans le budget d'une personne, jamais répartis.
  Ils s'affichent dans la carte de la commande et dans la boîte « Frais de commandes » du résumé.
- Une carte de commande montre ses cadeaux par colis, plus « Pas encore expédié ». Un colis apparaît dans chaque commande
  dont il contient un cadeau (avec seulement les cadeaux de cette commande).
- Déplacer un cadeau (glisser-déposer ou « Déplacer vers… ») = `moveGift()` : mêmes règles de statut que dans la fiche cadeau.
  Un cadeau ne se déplace que dans sa propre commande. Il n'existe pas de colis vide : la zone « Nouveau colis » en crée un à la volée.
- Supprimer une commande conserve ses cadeaux. En mode discret, l'onglet est en lecture seule.

## Le module colis est indépendant

`js/modules/parcels/` n'importe **rien** venant des cadeaux ni de Noël, et un test le vérifie.
Ce sont les cadeaux qui dépendront des colis, jamais l'inverse. Pour le réutiliser dans une autre application,
il suffit de copier le dossier. Les autres parties de l'application n'importent que depuis `modules/parcels/index.js`.
Réutilisation : copier le dossier, donner à ton objet de données un tableau `parcels`, et appeler `addParcel`, `updateParcel`, `setParcelStatus`…

## Choix qui peuvent surprendre

- **Pas de compilation** : les fichiers servis sont les fichiers écrits. Plus simple à déployer et à comprendre.
- **Comparaison de données avec clés triées** (`lib/canonical.js`) : deux objets identiques dont les champs sont dans un autre ordre sont reconnus comme identiques.
- **Dates en fuseau local** (`lib/dates.js`) : un retard de livraison ne bascule pas à 1 h du matin à cause de l'heure UTC.
- **Compte à rebours** : il vaut 0 le jour de Noël (l'ancienne version sautait directement à l'année suivante).
