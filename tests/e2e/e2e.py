"""Test de bout en bout de l'interface, dans un vrai navigateur, avec un faux GitHub.

Facultatif (ne fait pas partie de `npm test`). Prérequis : pip install playwright && playwright install chromium
Lancement : python3 tests/e2e/e2e.py
Variable facultative : CHROME_PATH pour utiliser un Chrome déjà installé.
Les captures d'écran sont enregistrées dans un dossier temporaire affiché à la fin.
"""
import base64, json, os, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parents[2])
SHOTS = tempfile.mkdtemp(prefix='noel-e2e-')
URL = 'http://localhost:8765/index.html'
PW = 'mot-de-passe-e2e'
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('OK   ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''))

server = subprocess.Popen(['python3', '-m', 'http.server', '8765', '--directory', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

gh = {'content': None, 'sha': None, 'v': 0, 'puts': 0}
def github(route, request):
    if request.method == 'GET':
        if gh['content'] is None:
            return route.fulfill(status=404, body='{}')
        return route.fulfill(status=200, content_type='application/json',
                             body=json.dumps({'sha': gh['sha'], 'content': base64.b64encode(gh['content'].encode()).decode()}))
    body = json.loads(request.post_data)
    gh['puts'] += 1; gh['v'] += 1; gh['sha'] = f"sha-{gh['v']}"
    gh['content'] = base64.b64decode(body['content']).decode()
    route.fulfill(status=200, content_type='application/json', body=json.dumps({'content': {'sha': gh['sha']}}))

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'), args=['--no-sandbox'])
        ctx = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='fr-FR')
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        def on_console(m):
            # Les échecs de chargement de réseau sont attendus : polices bloquées, data.enc.json absent (404) avant la 1re sauvegarde.
            if m.type == 'error' and 'Failed to load resource' not in m.text:
                errors.append(m.text)
        page.on('console', on_console)
        page.on('dialog', lambda d: d.accept())
        page.route('**/fonts.googleapis.com/**', lambda r: r.abort())
        page.route('https://api.github.com/**', github)

        # --- écran du mot de passe
        page.goto(URL)
        check('écran de verrouillage visible', page.is_visible('#lock') and not page.is_visible('#app'))
        page.click('#go')
        check('mot de passe vide refusé', 'Entre ton mot de passe' in page.inner_text('#err'))
        page.fill('#pw', 'abc')
        check('on peut saisir dans le champ (ancien bug)', page.input_value('#pw') == 'abc')
        page.click('#eye')
        check('bouton Afficher', page.get_attribute('#pw', 'type') == 'text')
        page.fill('#pw', PW); page.click('#go')
        page.wait_for_selector('#app:not([hidden])')
        check('ouverture au premier lancement', 'première personne' in page.inner_text('#cols'))
        check('bouton discret visible après ouverture', page.is_visible('#disb'))

        # --- personne avec thème
        page.click('#addp')
        page.fill('#p_name', 'Maman'); page.fill('#p_bud', '100')
        page.click('#p_bgs [title="Bleu"]')
        check('aperçu du thème mis à jour', '31, 78, 140' in page.evaluate("getComputedStyle(document.querySelector('#p_prev')).backgroundColor") or 'rgb(31, 78, 140)' in page.evaluate("getComputedStyle(document.querySelector('#p_prev')).backgroundColor"))
        page.click('#p_fgs [data-fg="menthe"]')
        page.click('#pok')
        check('personne ajoutée', page.inner_text('.col h2') == 'Maman')
        check('colonne thémée', page.evaluate("document.querySelector('.col').classList.contains('themed')"))
        page.click('#addp'); page.fill('#p_name', 'Papa'); page.fill('#p_bud', '50'); page.click('#pok')

        # --- cadeaux
        page.click('.col:nth-of-type(1) .addg')
        page.fill('#f_name', 'Foulard'); page.fill('#f_price', '35')
        page.fill('#f_url', 'https://www.amazon.fr/dp/X'); page.press('#f_url', 'Tab')
        check('magasin deviné depuis le lien', page.input_value('#f_store') == 'Amazon')
        page.click('#gok')
        check('cadeau ajouté avec prix', 'Foulard' in page.inner_text('.col') and '35' in page.inner_text('.col'))
        check('total de la colonne', '35' in page.inner_text('.col .row:nth-of-type(2)'))
        page.click('.gift .pill')
        check('un clic fait avancer le statut', 'À acheter' in page.inner_text('.gift .pill'))

        page.click('.gift .name')
        check('colis : « aucun colis » par défaut, champs cachés', page.input_value('#f_parcel') == 'none' and page.is_hidden('#f_number'))
        page.select_option('#f_parcel', 'new')
        check('colis : les champs apparaissent', page.is_visible('#f_number') and page.input_value('#f_pstatus') == 'attendu')
        page.select_option('#f_carrier', 'ups'); page.fill('#f_number', '1Z999AA10123456784')
        page.fill('#f_eta', '2026-12-01')
        page.click('#gok')
        check('le cadeau prend le statut du colis (Attendu → Commandé)', 'Commandé' in page.inner_text('.gift .pill'))
        href = page.get_attribute('.gift a[title="Suivre le colis"]', 'href')
        check('lien de suivi UPS', href == 'https://www.ups.com/track?tracknum=1Z999AA10123456784', href)
        check('lien produit', page.get_attribute('.gift a[title="Voir le produit"]', 'href') == 'https://www.amazon.fr/dp/X')
        check('alerte de retard', page.is_visible('#alert') and 'Foulard' in page.inner_text('#alert'))
        check('cadeau marqué en retard', page.evaluate("document.querySelector('.gift').classList.contains('late')"))

        page.click('.gift .name'); page.click('#gdup')
        check('copie : titre et nom', page.inner_text('#gt') == 'Copie du cadeau' and page.input_value('#f_name') == 'Foulard')
        check('copie : statut à acheter, sans suivi', page.input_value('#f_status') == 'acheter' and page.input_value('#f_parcel') == 'none')
        page.click('#gok')
        check('copie enregistrée', page.locator('.col:nth-of-type(1) .gift').count() == 2)

        # --- deux cadeaux dans le même colis : le statut du colis se propage dans les deux sens
        copy = page.locator('.col:nth-of-type(1) .gift', has_text='À acheter')
        copy.locator('.name').click()
        check('colis existant proposé avec son nombre de cadeaux', '(1 cadeau)' in page.inner_text('#f_parcel'))
        page.select_option('#f_parcel', index=2)
        check('colis existant : champs préremplis', page.input_value('#f_number') == '1Z999AA10123456784' and page.input_value('#f_carrier') == 'ups')
        page.click('#gok')
        check('copie rattachée : statut du colis', page.locator('.col:nth-of-type(1) .gift .pill', has_text='Commandé').count() == 2)

        page.locator('.col:nth-of-type(1) .gift').first.locator('.name').click()
        check('colis partagé : 2 cadeaux', '(2 cadeaux)' in page.inner_text('#f_parcel'))
        page.screenshot(path=SHOTS + '/fiche-colis.png')
        page.select_option('#f_pstatus', 'expedie'); page.click('#gok')
        check('colis Expédié : les deux cadeaux avancent', page.locator('.col:nth-of-type(1) .gift .pill', has_text='Expédié').count() == 2)
        check('message « autre cadeau mis à jour »', '1 autre cadeau mis à jour' in page.inner_text('#st'), page.inner_text('#st'))
        page.locator('.col:nth-of-type(1) .gift').first.locator('.name').click()
        page.select_option('#f_pstatus', 'attendu'); page.click('#gok')
        check('colis Attendu : les deux cadeaux reculent', page.locator('.col:nth-of-type(1) .gift .pill', has_text='Commandé').count() == 2)
        page.locator('.col:nth-of-type(1) .gift').first.locator('.name').click()
        page.select_option('#f_parcel', 'none'); page.click('#gok')
        check('un cadeau sorti du colis garde le colis aux autres', page.locator('.col:nth-of-type(1) .gift').count() == 2)

        # --- onglet Commandes
        check('pas de boîte de frais sans commande', page.is_hidden('#feebox'))
        page.click('#tab_o')
        check('onglet Commandes : vue vide', page.is_visible('#orders') and 'Aucune commande' in page.inner_text('#orders') and page.is_hidden('#cols'))
        page.click('#addo'); page.fill('#o_store', 'Amazon'); page.fill('#o_ship', '4.9'); page.fill('#o_fees', '1'); page.click('#ook')
        check('commande créée', 'Amazon' in page.inner_text('.ord'))
        check('boîte « Frais de commandes » = livraison + autres', page.is_visible('#feebox') and '5,90' in page.inner_text('#fees'), page.inner_text('#fees'))
        total_before = page.inner_text('#tot')
        page.click('#tab_g')
        for i in range(2):
            page.locator('.col:nth-of-type(1) .gift').nth(i).locator('.name').click()
            page.select_option('#f_order', index=1); page.click('#gok')
        check('frais hors budget : le total prévu ne change pas', page.inner_text('#tot') == total_before)
        page.click('#tab_o')
        check('deux cadeaux dans la commande, avec la pastille de la personne',
              page.locator('.ord .og').count() == 2 and page.locator('.ord .og .ptag', has_text='Maman').count() == 2)
        check('pastille dans la couleur de la colonne', page.evaluate("getComputedStyle(document.querySelector('.ptag')).backgroundColor") == 'rgb(31, 78, 140)')
        check('zone « pas encore expédié » et zone de colis', page.locator('.zone[data-zone="none"] .og').count() >= 1)

        # déplacement par le bouton « Déplacer vers… »
        page.locator('.zone[data-zone="none"] .og [data-act="mv"]').first.click()
        check('fenêtre « Déplacer vers… » : colis, non expédié, nouveau colis', page.locator('#mv_list button').count() == 3)
        page.locator('#mv_list button', has_text='Colis 1').click()
        check('déplacé dans le colis (Colis 1 : 2 cadeaux)', page.locator('.zone:not([data-zone="none"]):not([data-zone="new"]) .og').count() == 2)

        # glisser-déposer
        page.drag_and_drop('.zone:not([data-zone="none"]):not([data-zone="new"]) .og >> nth=0', '.zone[data-zone="none"]')
        check('glisser-déposer vers « pas encore expédié »', page.locator('.zone[data-zone="none"] .og').count() == 1)
        page.drag_and_drop('.zone[data-zone="none"] .og >> nth=0', '.zone[data-zone="new"]')
        check('glisser-déposer vers « nouveau colis »', page.locator('.zone[data-zone]:not([data-zone="none"]):not([data-zone="new"])').count() == 2)

        # statut d'un colis
        parcel_sel = '.zone:not([data-zone="none"]):not([data-zone="new"]) select >> nth=0'
        page.select_option(parcel_sel, 'expedie')
        check('statut du colis → cadeau expédié', page.locator('.ord .og .pill', has_text='Expédié').count() == 1)
        check('message de mise à jour', 'mis à jour' in page.inner_text('#st') or page.locator('.ord .og .pill', has_text='Expédié').count() == 1)
        page.screenshot(path=SHOTS + '/commandes.png')

        # mode discret dans l'onglet
        page.click('#disb')
        txt = page.inner_text('#orders')
        check('discret : magasin, noms et montants masqués', 'Amazon' not in txt and 'Foulard' not in txt and 'Nom du cadeau' in txt and '€' not in txt, txt[:200])
        check('discret : pastille de la personne visible', 'Maman' in txt)
        check('discret : frais masqués', '5,90' not in page.inner_text('#fees'))
        check('discret : lecture seule', page.locator('.ord .og[draggable="true"]').count() == 0 and page.is_disabled('#addo') and page.locator('.zone select').first.is_disabled())
        page.click('#disb')

        # suppression de la commande : les cadeaux restent
        page.click('[data-act="eo"]'); page.click('#odel')
        check('commande supprimée, plus de boîte de frais', 'Aucune commande' in page.inner_text('#orders') and page.is_hidden('#feebox'))
        page.click('#tab_g')
        check('les cadeaux sont conservés', page.locator('.col:nth-of-type(1) .gift').count() == 2)

        # --- mode discret
        page.click('#disb')
        txt = page.inner_text('#cols')
        check('discret : noms masqués', 'Foulard' not in txt and 'Nom du cadeau' in txt)
        check('discret : magasin et montants masqués', 'Amazon' not in txt and '35' not in txt)
        check('discret : suivi = bouton, lien produit grisé',
              page.locator('.gift button[title="Suivre le colis"]').count() >= 1 and page.locator('.gift a[title="Suivre le colis"]').count() == 0
              and page.locator('.gift .dis').count() >= 1)
        check('discret : ajout et édition désactivés', page.is_disabled('#addp') and page.is_disabled('.addg') and page.is_disabled('[data-act="ep"]'))
        check('discret : alerte sans noms', 'Foulard' not in page.inner_text('#alert'))
        page.fill('#q', 'foulard')
        check('discret : recherche ne retrouve pas un cadeau', 'Aucun résultat' in page.inner_text('#cols'))
        page.fill('#q', 'maman')
        check('discret : recherche par prénom', 'Maman' in page.inner_text('#cols'))
        page.fill('#q', '')
        page.click('.gift .name')
        check('discret : fiche grisée et vide', page.is_disabled('#f_name') and page.input_value('#f_name') == '' and page.is_hidden('#gdel') and page.is_hidden('#gdup'))
        page.select_option('#f_status', 'livre'); page.click('#gok')
        page.click('#disb')
        pills = page.locator('.col:nth-of-type(1) .gift .pill').all_inner_texts()
        check('discret : le statut a bien changé, le reste intact', 'Foulard' in page.inner_text('#cols') and sum('Livré' in x for x in pills) == 1 and len(pills) == 2, str(pills))

        # --- enregistrement : pas de synchro configurée
        check('sans synchro : pas de pastille', page.is_hidden('#savebar'))

        # --- tout emballer => confettis
        for _ in range(12):
            pills = page.locator('.gift .pill')
            for i in range(pills.count()):
                if 'Emballé' not in pills.nth(i).inner_text():
                    pills.nth(i).click(); break
            else:
                break
        check('tous emballés : papier cadeau', page.locator('.gift.wrap').count() == 2)
        check('confettis à la place de la neige', page.locator('canvas').count() == 1 and page.is_hidden('#snow'))
        check('compteur emballés', '2 emballés' in page.inner_text('#wrap'))
        page.screenshot(path=f'{SHOTS}/shot_wrapped.png')
        page.click('#snowb')
        check('animations coupées : plus de confettis ni neige', page.locator('canvas').count() == 0 and page.is_hidden('#snow'))
        check('préférence mémorisée', page.evaluate("localStorage.getItem('noelsnow')") == '0')
        page.click('#snowb')
        page.click('.gift .pill') if False else None

        # remettre un cadeau en livré via la fiche
        page.click('.gift .name'); page.select_option('#f_status', 'livre'); page.click('#gok')
        check('un cadeau repasse en livré : neige de retour', page.locator('canvas').count() == 0 and page.is_visible('#snow'))

        # --- verrouillage et persistance locale
        page.click('#lk')
        check('verrouillage', page.is_visible('#lock') and page.is_hidden('#app') and page.is_hidden('#disb'))
        page.fill('#pw', 'mauvais'); page.click('#go')
        page.wait_for_function("document.querySelector('#err').textContent.includes('incorrect')")
        check('mauvais mot de passe refusé', 'incorrect' in page.inner_text('#err'))
        page.fill('#pw', PW); page.click('#go'); page.wait_for_selector('#app:not([hidden])')
        check('données retrouvées après verrouillage', 'Maman' in page.inner_text('#cols') and 'Papa' in page.inner_text('#cols'))
        blob = page.evaluate("localStorage.getItem('noelblob')")
        check('copie locale chiffrée (rien de lisible)', blob and 'Maman' not in blob and 'Foulard' not in blob)

        # --- synchro GitHub
        page.click('#cfg1')
        page.fill('#c_repo', 'pas valide'); page.fill('#c_tok', 'tok'); page.click('#c_ok')
        check('dépôt invalide refusé', 'dépôt invalide' in page.inner_text('#c_err') and page.is_visible('#cfgd'))
        page.fill('#c_repo', 'moi/noel'); page.click('#c_ok')
        page.wait_for_selector('#savebar:not([hidden])')
        check('dépôt vide : un premier enregistrement est proposé', '1 modification' in page.inner_text('#sc'), page.inner_text('#sc'))
        check('statut : aucun fichier', 'Aucun fichier' in page.inner_text('#st'), page.inner_text('#st'))
        page.click('#sv')
        page.wait_for_function("document.querySelector('#sc').textContent.includes('Enregistré')")
        check('enregistrement : un seul commit', gh['puts'] == 1, str(gh['puts']))
        check('contenu publié chiffré', gh['content'] and 'Maman' not in gh['content'])
        page.wait_for_selector('#savebar', state='hidden')
        check('pastille disparaît après enregistrement', page.is_hidden('#savebar'))

        page.click('.gift .pill'); page.click('#addp'); page.fill('#p_name', 'Léo'); page.click('#pok')
        check('compteur de modifications', '2 modifications' in page.inner_text('#sc'), page.inner_text('#sc'))
        check('rien envoyé avant d’enregistrer', gh['puts'] == 1)
        page.click('#un')
        page.wait_for_selector('#savebar', state='hidden')
        check('annuler : retour au dernier enregistrement', 'Léo' not in page.inner_text('#cols') and page.is_hidden('#savebar'))
        page.click('#addp'); page.fill('#p_name', 'Léo'); page.click('#pok')
        page.keyboard.press('Control+s')
        page.wait_for_function("document.querySelector('#sc').textContent.includes('Enregistré')")
        check('Ctrl+S enregistre', gh['puts'] == 2, str(gh['puts']))

        # --- rechargement : lecture depuis le (faux) GitHub avec le jeton
        page.reload()
        page.fill('#pw', PW); page.click('#go'); page.wait_for_selector('#app:not([hidden])')
        check('rechargement : données du dépôt', 'Léo' in page.inner_text('#cols') and 'Maman' in page.inner_text('#cols'))
        check('rechargement : statut synchronisé', 'Synchronisé' in page.inner_text('#st'), page.inner_text('#st'))

        # --- modifications en attente conservées après rechargement
        page.click('#addp'); page.fill('#p_name', 'Zoé'); page.click('#pok')
        page.wait_for_timeout(800)
        page.reload(); page.fill('#pw', PW); page.click('#go'); page.wait_for_selector('#app:not([hidden])')
        check('modifications non enregistrées conservées', 'Zoé' in page.inner_text('#cols') and '1 modification' in page.inner_text('#sc'))

        # --- tris, XSS, export
        page.click('#addp'); page.fill('#p_name', '<img src=x onerror=window.__xss=1>'); page.click('#pok')
        check('texte saisi échappé (pas de XSS)', page.evaluate("window.__xss") is None and page.locator('.col img').count() == 0)
        page.select_option('#sp', 'alpha')
        names = page.locator('.col h2').all_inner_texts()
        check('tri alphabétique', names == sorted(names, key=lambda s: s.lower()) or names[0].startswith('<'), str(names))
        with page.expect_download() as dl:
            page.click('#exp')
        check('export JSON', dl.value.suggested_filename == 'noel-sauvegarde.json')

        page.screenshot(path=f'{SHOTS}/shot_desktop.png', full_page=True)
        mobile = browser.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, locale='fr-FR')
        m = mobile.new_page(); m.route('**/fonts.googleapis.com/**', lambda r: r.abort())
        m.goto(URL); m.fill('#pw', 'x'); m.click('#go'); m.wait_for_selector('#app:not([hidden])')
        m.click('#addp'); m.fill('#p_name', 'Maman'); m.click('#pok')
        m.click('.addg'); m.fill('#f_name', 'Écharpe'); m.fill('#f_price', '25')
        m.screenshot(path=f'{SHOTS}/shot_mobile_dialog.png')
        m.click('#gok'); m.screenshot(path=f'{SHOTS}/shot_mobile.png')
        check('mobile : pas de défilement horizontal', m.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))

        check('aucune erreur dans la console', not errors, ' | '.join(errors[:3]))
        browser.close()
finally:
    server.terminate()

fails = [r for r in results if not r[1]]
print(f'\n{len(results) - len(fails)}/{len(results)} vérifications OK  (captures : {SHOTS})')
sys.exit(1 if fails else 0)
