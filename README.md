# Suivi de Noël 🎄

Liste de cadeaux et suivi de commandes, par personne et par budget.
Site statique (HTML, CSS, JavaScript), sans compilation ni base de données.
Les données sont **chiffrées dans le navigateur** (AES-256, clé dérivée de ton mot de passe) puis enregistrées dans un fichier `data.enc.json`, par exemple sur ton dépôt GitHub.

## Lancer les tests

Il faut Node.js 20 ou plus. Aucune installation de paquet n'est nécessaire.

```bash
npm test
```

Les tests ne demandent aucun mot de passe : ils utilisent un faux mot de passe et de faux serveurs.

Un test de bout en bout, dans un vrai navigateur (facultatif, il vérifie aussi l'affichage), est dans `tests/e2e/e2e.py` :
`pip install playwright && playwright install chromium`, puis `python3 tests/e2e/e2e.py`.

## Tester le site chez toi

Les modules JavaScript ne fonctionnent pas en ouvrant `index.html` par double-clic. Il faut un petit serveur :

```bash
npm run serve        # ou : python3 -m http.server 8080
# puis ouvre http://localhost:8080
```

## Organisation

```
index.html             page unique
css/                   styles
js/
  config.js            tous les réglages (statuts, couleurs, clés de stockage…)
  main.js              démarrage de l'application
  lib/                 petits utilitaires (dates, formats, identifiants)
  state/               format des données et migrations
  domain/              règles métier (cadeaux, personnes, thèmes, calculs d'affichage)
  services/            chiffrement, stockage, session (enregistrement, annulation)
  modules/parcels/     module colis, réutilisable dans une autre application
  ui/                  écran : page, colonnes, fenêtres, effets (voir ARCHITECTURE.md)
tests/                 tests automatiques
docs/                  ARCHITECTURE.md, DEPLOY.md
```

Pour comprendre comment les pièces s'articulent : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
Pour mettre le site en ligne : [docs/DEPLOY.md](docs/DEPLOY.md).

## Sécurité en deux mots

- Le fichier `data.enc.json` peut être public : sans le mot de passe, il est illisible. **Choisis une phrase de passe longue** : il n'y a aucune récupération possible si tu l'oublies.
- Le jeton GitHub reste sur l'appareil. Crée-le limité à un seul dépôt, avec la seule permission « Contents : Read and write ».
- Le « mode discret » masque les cadeaux à l'écran, mais ce n'est pas une protection : les données restent dans la page.
