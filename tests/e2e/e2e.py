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

        # --- onglet Commandes : Commande → Colis → Cadeaux
        check('pas de ligne de frais sans commande', page.is_hidden('#feeline'))
        page.click('#tab_o')
        check('tiroir fermé par défaut, bouton avec le nombre de cadeaux', page.is_hidden('#drawer') and '(2)' in page.inner_text('#tdr'), page.inner_text('#tdr'))
        page.click('#tdr')
        check('tiroir « Sans commande » : tous les cadeaux non rangés', page.is_visible('#drawer') and page.locator('#drawer .og').count() == 2)

        # idées et « à acheter » : masqués dans le tiroir, sauf si on le demande
        page.click('#tab_g'); page.click('.col:nth-of-type(1) [data-act="ag"]'); page.fill('#f_name', 'Idée test'); page.click('#gok'); page.click('#tab_o')
        check('une idée n\'apparaît pas dans le tiroir', 'Idée test' not in page.inner_text('#drawer'))
        page.check('#dr_ideas')
        check('…sauf si on coche « afficher aussi idées »', 'Idée test' in page.inner_text('#drawer'))
        page.uncheck('#dr_ideas')
        page.click('#addo'); page.fill('#o_store', 'Amazon'); page.fill('#o_ship', '4.9'); page.fill('#o_fees', '1'); page.click('#ook')
        check('commande créée', page.locator('.ord:not(.inbox)', has_text='Amazon').count() == 1)
        check('frais : simple ligne sous le budget (livraison + autres)', page.is_visible('#feeline') and '5,90' in page.inner_text('#feeline'), page.inner_text('#feeline'))
        check('plus de boîte de frais', page.locator('#feebox').count() == 0)
        total_before = page.inner_text('#tot')

        # déposer un cadeau là où il est déjà n'est pas une modification
        count_before = page.inner_text('#sc')
        page.drag_and_drop('#drawer .zone[data-zone="none"] .og >> nth=0', '#drawer .zone[data-zone="none"]')
        check('déposer au point d\'origine : rien ne change', page.inner_text('#sc') == count_before, page.inner_text('#sc'))

        # glisser un cadeau libre vers « nouveau colis » de la commande
        page.drag_and_drop('.ord.inbox .zone[data-zone="none"] .og >> nth=0', '.ord:not(.inbox) .zone[data-zone="new"]')
        check('cadeau glissé : nouveau colis dans la commande', page.locator('.ord:not(.inbox) .parcel .og').count() == 1)
        # glisser le cadeau du colis « sans commande » dans ce colis
        page.drag_and_drop('.ord.inbox .parcel .og >> nth=0', '.ord:not(.inbox) .parcel')
        check('colis de la commande : TOUS les cadeaux sont affichés', page.locator('.ord:not(.inbox) .parcel .og').count() == 2)
        check('le colis « sans commande » a disparu avec son dernier cadeau', page.locator('.ord.inbox .parcel').count() == 0 and page.locator('.ord.inbox .og').count() == 0)
        check('dans les commandes, pas de statut sur les cadeaux (le colis fait foi)', page.locator('.ord .og .pill').count() == 0)
        check('ligne du cadeau aux couleurs de la personne', page.evaluate("getComputedStyle(document.querySelector('.ord:not(.inbox) .og')).backgroundColor") == 'rgb(31, 78, 140)')
        check('les frais ne changent pas le total prévu', page.inner_text('#tot') == total_before)

        # « Déplacer vers… » : tous les emplacements de toutes les commandes
        page.locator('.ord:not(.inbox) .og [data-act="mv"]').first.click()
        check('« Déplacer vers… » propose commande et « sans commande »', page.locator('#mv_list button', has_text='Sans commande').count() >= 1 and page.locator('#mv_list button', has_text='Amazon').count() >= 3)
        page.locator('#mv_list button', has_text='Amazon · 🛍️').click()
        check('cadeau déplacé hors du colis, resté dans la commande', page.locator('.ord:not(.inbox) .parcel .og').count() == 1 and page.locator('.ord:not(.inbox) .zone[data-zone="none"] .og').count() == 1)

        # un colis se déplace avec ses cadeaux (glisser par la poignée, ou ⇄)
        page.drag_and_drop('.ord:not(.inbox) .grip >> nth=0', '.ord.inbox')
        check('colis glissé vers « sans commande » avec son cadeau', page.locator('.ord.inbox .parcel .og').count() == 1)
        page.locator('.ord.inbox [data-act="mk"]').first.click()
        page.locator('#mv_list button', has_text='Amazon').click()
        check('colis remis dans la commande par « Déplacer le colis vers… »', page.locator('.ord:not(.inbox) .parcel .og').count() == 1 and page.locator('.ord.inbox .parcel').count() == 0)

        # colis vide dans une commande, statut du colis
        page.click('[data-act="np"]')
        check('colis vide créé dans la commande', page.locator('.ord:not(.inbox) .parcel').count() == 2 and 'Dépose des cadeaux ici' in page.inner_text('.ord:not(.inbox)'))
        page.locator('.ord:not(.inbox) .parcel [data-act="ek"]').first.click()
        page.select_option('#k_carrier', 'ups'); page.fill('#k_number', '1Z999AA10123456784'); page.fill('#k_eta', '2026-12-01'); page.fill('#k_label', 'Gros colis'); page.click('#kok')
        title = page.inner_text('.ord:not(.inbox) .parcel .plabel >> nth=0')
        check('le nom du colis remplace « Colis 1 »', 'Gros colis' in title and 'Colis 1' not in title, title)
        check('colis modifié : lien de suivi affiché', page.locator('.ord:not(.inbox) .parcel a[title="Suivre le colis"]').count() == 1)
        page.locator('.ord:not(.inbox) .parcel select').first.select_option('expedie')
        check('statut du colis → message', 'mis à jour' in page.inner_text('#st'), page.inner_text('#st'))
        page.screenshot(path=SHOTS + '/commandes.png')

        # depuis la fiche d'un cadeau : commande présélectionnée, colis limités à la commande
        page.locator('.ord:not(.inbox) .og .name').first.click()
        check('fiche cadeau : commande présélectionnée', page.locator('#f_order option:checked').inner_text() == 'Amazon')
        check('fiche cadeau : colis de la commande proposés', page.locator('#f_parcel option').count() >= 3)
        page.select_option('#f_order', 'none')
        check('changer la commande : seuls les colis sans commande restent proposés', page.locator('#f_parcel option').count() == 2)
        page.click('#gcx')

        check('plus de bouton « + Cadeau » dans les commandes', page.locator('[data-act="ng"]').count() == 0)

        # mode discret dans l'onglet
        page.click('#disb')
        txt = page.inner_text('#orders')
        check('discret : magasin, noms et montants masqués', 'Amazon' not in txt and 'Foulard' not in txt and 'Gros colis' not in txt and 'Nom du cadeau' in txt and '€' not in txt, txt[:200])
        check('discret : prénom de la personne visible', 'Maman' in txt)
        check('discret : ligne de frais masquée', page.is_hidden('#feeline'))
        check('discret : lecture seule', page.locator('.ord .og[draggable="true"]').count() == 0 and page.is_disabled('#addo') and page.locator('.parcel select').first.is_disabled())
        page.click('#disb')

        # suppression de la commande : colis et cadeaux conservés, sans commande
        page.click('#tab_g')
        page.locator('.col:nth-of-type(1) .gift', has_text='Idée test').locator('.name').click(); page.click('#gdel'); page.click('#tab_o')
        page.click('.ord:not(.inbox) [data-act="eo"]'); page.click('#odel')
        check('commande supprimée : plus de ligne de frais', page.locator('.ord:not(.inbox)').count() == 0 and page.is_hidden('#feeline'))
        check('ses cadeaux sont dans le tiroir « Sans commande »', page.locator('#drawer .og').count() == 2)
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
