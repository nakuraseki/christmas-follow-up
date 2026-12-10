# Mettre le site en ligne

Le site est un ensemble de fichiers statiques : n'importe quel hébergeur de fichiers convient.
**Il doit être servi en https** (ou sur `localhost`), sinon le navigateur désactive le chiffrement.

Fichiers à publier : `index.html`, `css/`, `js/`. Le reste (`tests/`, `docs/`, `package.json`) est facultatif.

## Option 1 : GitHub Pages (la plus simple)

1. Mets tout le contenu du projet à la racine de ton dépôt (en gardant les dossiers).
2. Dépôt → **Settings → Pages** → Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. Attends environ une minute. Le site est sur `https://TONPSEUDO.github.io/NOMDUDEPOT/`.
4. Crée un jeton : https://github.com/settings/personal-access-tokens/new
   - Repository access : **Only select repositories** → ton dépôt.
   - Permissions → Repository permissions → **Contents : Read and write**.
5. Sur le site : « Synchro GitHub » → colle `TONPSEUDO/NOMDUDEPOT` et le jeton. À faire une fois par appareil et par navigateur.

Chaque clic sur **Enregistrer** crée un commit qui met à jour `data.enc.json`. GitHub Pages se met à jour environ une minute plus tard.

## Option 2 : un serveur à toi (nginx, Caddy, Docker)

Copie les fichiers dans le dossier servi par ton serveur. Exemples :

**Docker, une commande** (depuis le dossier du projet) :

```bash
docker run -d -p 8080:80 -v "$PWD":/usr/share/nginx/html:ro --name noel nginx:alpine
```

**Caddy** (https automatique) :

```
noel.mondomaine.fr {
    root * /var/www/noel
    file_server
}
```

**nginx** : un `server { root /var/www/noel; }` suffit. Vérifie que les fichiers `.js` sont servis avec le type `text/javascript` (c'est le cas par défaut).

### Où sont enregistrées les données sur un serveur à toi ?

Aujourd'hui, l'enregistrement passe par l'API GitHub : même hébergé ailleurs, le site continue d'écrire dans ton dépôt GitHub avec ton jeton.
Pour enregistrer sur ton propre serveur, il faudra ajouter un fournisseur de stockage (voir « Brancher un autre serveur » dans `ARCHITECTURE.md`)
et un petit service qui reçoit le fichier chiffré. Le reste de l'application ne change pas.

## Tests automatiques à chaque envoi (CI)

Le fichier `.github/workflows/test.yml` lance `npm test` à chaque envoi sur GitHub. Rien à configurer :
les résultats s'affichent dans l'onglet **Actions** du dépôt, et une croix rouge apparaît à côté d'un commit qui casse un test.

## Déploiement automatique (facultatif)

Pour que GitHub publie le site lui-même après des tests réussis, au lieu de « Deploy from a branch » :
Settings → Pages → Source : **GitHub Actions**, puis ajoute un fichier `.github/workflows/deploy.yml` :

```yaml
name: Déploiement
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm test
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with: { path: . }
      - id: deployment
        uses: actions/deploy-pages@v4
```

Les numéros de version des actions évoluent : en cas d'erreur, consulte leur page sur GitHub pour la dernière version.
Attention : avec ce mode, les sauvegardes du site (qui sont des commits) déclenchent aussi un déploiement. C'est normal, et ça remplace l'attente de Pages.

## Quand quelque chose ne marche pas

| Symptôme | Cause probable |
|---|---|
| « Chiffrement indisponible » | Site ouvert en `http://` ou par double-clic. Utilise https ou `localhost`. |
| Écran blanc, erreur « Failed to load module » | Les dossiers `js/` n'ont pas été copiés avec leur arborescence, ou le fichier est ouvert par double-clic. |
| « Mot de passe incorrect » | Mauvais mot de passe. Il n'y a pas de récupération possible. |
| « GitHub 401 » | Jeton expiré ou mal copié : crée-en un nouveau. |
| « GitHub 403 » ou « 404 » à l'enregistrement | Le jeton n'a pas la permission « Contents : Read and write », ou ne couvre pas ce dépôt. |
| Ancienne version après un envoi | Cache du navigateur : recharge en forçant (Ctrl+Maj+R). |
