# Marché simulé SIRAX · Phase 1

Le moteur est indépendant du pilote de données officielles. Cette recette locale ne contacte aucun fournisseur, aucun compte client et aucun projet Supabase hébergé. Les scripts de recette ne sont pas intégrés au build public.

## Lancer la recette

- Paramètre préalable. Utiliser le module PGlite local déjà utilisé par la recette BRVM, situé sous `.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js`. Si ce module se trouve ailleurs, indiquer son chemin local dans `SIRAX_SIMULATION_PGLITE`.
- Depuis la racine du dépôt, exécuter `node scripts/brvm-simulation/preview.mjs --accelerated`. Ouvrir `http://127.0.0.1:4192/fr/marche-simule/` et cliquer sur **Ouvrir une session de recette**. La version anglaise se trouve sous `/en/simulated-market/`.
- Sans `--accelerated`, l’ordonnanceur suit l’heure UTC. En accéléré, une étape intervient toutes les cinq secondes réelles. Après la clôture, l’étape suivante saute directement à l’ouverture suivante. Les cotations restent inchangées entre les étapes.
- `SIRAX_SIMULATION_PORT` permet de choisir un autre port. `SIRAX_SIMULATION_VOLATILITY_BPS` permet de choisir la volatilité de référence en points de base, par défaut 100. Les données et la configuration sont conservées sous `.preview/brvm-simulation/`, dans une base par port et mode. Pour expérimenter avec une autre volatilité, choisir un port libre. Le moteur refuse de changer les paramètres d’une série existante.
- L’accès repose sur une session de recette locale. Le serveur écoute exclusivement sur `127.0.0.1`. Les comptes Auth SIRAX et les routes de production ne sont pas utilisés.

## Données et limites

La commande installe uniquement le SQL candidat `001_local_market.sql` dans la base locale de simulation. Elle constitue 30 séances fictives au premier démarrage. Chaque créneau enregistre le cours et la quantité commune en une transaction avec l’horloge. Le volume de séance additionne ces quantités. Le graphique affiche les séances terminées et ne relie pas deux séances séparées par une lacune. Les rendements de période exigent une couverture complète.

Sonatel est le seul titre du catalogue versionné actuel. Le Composite simulé suit donc son rendement. BRVM 30, BRVM Prestige et la performance du portefeuille restent indisponibles. L’achat, la vente et la consommation de la liquidité restent inactifs dans la recette Phase 1.

## Vérifier

Exécuter `node scripts/brvm-simulation/verify.mjs`, `npm test` et `npm run build`. Le test PostgreSQL recrée une base temporaire, vérifie l’isolation SQL, les horloges, la clôture, la concurrence, la liquidité et le redémarrage. Pour une vérification manuelle, ouvrir deux sessions de recette indépendantes, comparer les cotations portant le même horodatage, ouvrir la fiche Sonatel et changer de langue.

## Phase 2 · Ordres virtuels

Lancer `node scripts/brvm-simulation/preview.mjs --orders --accelerated` depuis la racine. Le mode `--orders` choisit une autre base locale. Il y installe le schéma existant du portefeuille avec des identités Auth fictives, puis applique `002_virtual_orders.sql`. Chaque nouvelle session de recette reçoit un portefeuille XOF avec 100 000 XOF virtuels. Ouvrir deux navigateurs ou profils distincts pour comparer deux comptes. Une nouvelle session après un redémarrage reçoit un nouveau portefeuille de recette.

La recette utilise l’adresse et le port configurés pour le serveur local. Ouvrir la fiche SNTS via le catalogue pour placer un ordre. Les achats et ventes partagent la quantité disponible du créneau. Un ordre au marché utilise le cours du créneau courant et libère le reliquat non exécuté. Un ordre limité réserve les espèces ou les titres et attend un créneau admissible. La clôture annule tout reliquat. La commission de 0,20 % s’arrondit au XOF supérieur sur le montant cumulé exécuté. Le PRU inclut les frais d’achat.

Le journal espèces conserve un mouvement par exécution. La lecture historique du service de financement reste limitée à la création et aux apports pour conserver la compatibilité de son interface. L’historique des achats et ventes se consulte dans les ordres virtuels. Les fonctions qui reçoivent une identité appartiennent à une frontière serveur. La passerelle locale associe le cookie à un compte de recette et ignore tout identifiant utilisateur transmis dans une demande. Une éventuelle intégration au site authentifié devra réutiliser la validation de session Supabase avant d’appeler ces fonctions.

Exécuter `node scripts/brvm-simulation/verify-orders.mjs` pour la recette transactionnelle dans PostgreSQL embarqué. Pour vérifier la concurrence avec plusieurs connexions indépendantes, renseigner `SIRAX_PG_BIN` avec le dossier des exécutables d’une installation **native PostgreSQL 16+**, puis exécuter `node scripts/brvm-simulation/verify-orders-native.mjs`. Ce test initialise une instance temporaire sur un port de boucle locale. Avant toute écriture, il vérifie que la connexion pointe vers le répertoire créé pour le test.

## Phase 3 · Valorisation et administration

Exécuter `node scripts/brvm-simulation/preview.mjs --portfolio --accelerated`. Le mode `--portfolio` active les ordres et utilise une base locale distincte des deux premières phases. Il installe les migrations candidates `003_portfolio_valuations.sql` et `004_simulation_admin.sql`. Les journaux précédents ne font l’objet d’aucun recalcul rétroactif. L’historique de valorisation commence au premier point d’ancrage d’un portefeuille suivi.

Le tableau de bord se trouve dans la rubrique **Portefeuille virtuel** du marché simulé. La valeur totale inclut les espèces réservées une seule fois dans les espèces totales. La clôture enregistre les cotations de référence de chaque position. Les apports produisent, dans la même transaction, un point avant et un point après. Le TWR s’arrête à la dernière clôture admissible, dont la date est affichée. Une séance incomplète, un cours ou un point de flux manquant bloque le rendement de la période.

L’administration est accessible sous `/fr/marche-simule/admin/` et `/en/simulated-market/admin/`. Le démarrage indique le chemin du fichier `.preview/brvm-simulation/operator-<port>.json`. Utiliser le mot de passe de recette et configurer une application TOTP avec la clé Base32 de ce fichier, sur 6 chiffres, SHA‑1, période de 30 secondes. Le mot de passe et le secret sont locaux, régénérés au démarrage et ne doivent pas être envoyés ni versionnés. Après validation du code, la session de recette AAL2 doit encore passer le contrôle du registre Phase 3A dans PostgreSQL. La configuration de cadence et de volatilité s’applique à la séance suivante. La pause interdit les nouveaux ordres. La reprise avec l’horloge normale ne recrée pas les créneaux manquants.

Pour la recette, lancer `node scripts/brvm-simulation/verify-portfolio-clock.mjs` et `node scripts/brvm-simulation/verify-orders-native.mjs --portfolio` avec `SIRAX_PG_BIN` configuré. La version native vérifie aussi l’idempotence, le rapprochement du journal historique avant et après migration, les apports concurrents, le TWR, les cours manquants, les permissions et le retour arrière si l’audit échoue. Le build public n’intègre pas le serveur de recette. Aucun service externe ni Docker n’est requis.

## Intégration à l’application SIRAX

Le build standard contient les routes privées suivantes. Le serveur de démonstration des phases précédentes reste disponible pour les tests historiques.

| Écran | Français | Anglais |
| --- | --- | --- |
| Marché simulé | `/fr/portefeuille/marche-simule/` | `/en/portfolio/simulated-market/` |
| Société simulée | `/fr/portefeuille/marche-simule/societe/?symbol=SNTS` | `/en/portfolio/simulated-market/company/?symbol=SNTS` |
| Administration du moteur | `/fr/portefeuille/marche-simule/admin/` | `/en/portfolio/simulated-market/admin/` |

« Marché simulé » figure dans la navigation privée, sous « Plus » sur téléphone. Les rubriques existantes de Mon portefeuille utilisent le journal et les valorisations du moteur lorsque l’intégration locale est activée. Le Marché BRVM officiel conserve sa source propre. Un build sans configuration de recette affiche l’état d’indisponibilité sur les routes de simulation et continue à utiliser le service de portefeuille existant.

### Recette automatisée sans Docker

Depuis la racine du dépôt, avec Node, Deno et PostgreSQL natif 16 ou supérieur :

```powershell
$env:SIRAX_PG_BIN = '<dossier bin de PostgreSQL>'
$env:DENO_DIR = Join-Path (Get-Location) '.preview/deno-integration'
# Facultatif pour ajouter les contrôles avec Edge ou Chromium.
$env:SIRAX_BROWSER_BIN = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node scripts/brvm-simulation/verify-orders-native.mjs --integration
```

La commande démarre un cluster PostgreSQL temporaire sur la boucle locale, applique le portefeuille, le registre BRVM 3A, le catalogue et les candidats de simulation 001 à 007, puis lance le worker et l’API. Le navigateur utilise le build SIRAX produit dans un sous-répertoire par instance sous `.preview/` et le formulaire standard. Un double Auth s’exécute par défaut. Avec `SIRAX_AUTH_BIN`, les sessions sont émises et renouvelées par GoTrue. Les transactions, les politiques RLS et le registre administrateur s’exécutent dans PostgreSQL natif.

### API et préparation de la recette avec Auth

`POST /functions/v1/brvm-simulation` reçoit `market` pour les cours, `orders` pour l’estimation, le placement, l’annulation et l’historique, `wallet` pour la création du portefeuille et les apports, `portfolio` pour le relevé et le TWR, et les ressources protégées `admin` et `instruments`. La passerelle vérifie le JWT auprès de Supabase Auth, puis vérifie en base que la session et son niveau d’assurance sont toujours valides. L’administration exige aussi une habilitation active et un facteur TOTP. Seul le Super Administrateur peut modifier la configuration, suspendre ou reprendre le moteur.

Le rôle de lecture des cours ne peut pas écrire. Les mutations du portefeuille utilisent uniquement les fonctions transactionnelles et l’ordonnanceur dispose d’une connexion PostgreSQL distincte. L’estimation consulte le créneau, les réservations, la liquidité et la commission via `007_order_review.sql`. Elle n’inscrit aucun ordre. Le prix limite borne le calcul indicatif et la confirmation conserve la même référence en cas de reprise réseau. PostgreSQL revalide les soldes, la séance et l’éligibilité au placement. Les candidats restent hors du dossier de migrations automatique et l’API de recette reste hors de `supabase/functions/`.

Pour un contrôle avec un service Auth de recette natif, raccorder au même PostgreSQL isolé un service compatible Supabase Auth exposé sur la boucle locale, avec un proxy pour les chemins `/auth/v1/` et `/functions/v1/brvm-simulation`. Utiliser un compte dédié, et un facteur TOTP réel pour la recette administrateur. La passerelle attend `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SIRAX_LOCAL_SIMULATION_ORIGIN` et `SIRAX_SIMULATION_DATABASE_URL`. Le worker reçoit une URL de connexion distincte via `SIRAX_SIMULATION_WORKER_DATABASE_URL`. Accorder aux deux logins uniquement les rôles serveur listés dans le test natif. Les connexions sont limitées à `127.0.0.1` et à une base nommée `sirax_sim_recipe_…`. L’horloge accélérée exige `SIRAX_SIMULATION_ACCELERATED=1` côté passerelle et worker. Sans cette option, le worker vérifie l’horloge normale toutes les 15 secondes.

Construire l’application avec `SIRAX_LOCAL_SIMULATION=1`, `SIRAX_SITE_URL` et `SIRAX_SUPABASE_URL` en boucle locale, et renseigner `SIRAX_SUPABASE_PUBLISHABLE_KEY`. Servir ensuite le répertoire du build sur l’origine configurée et suivre **Connexion → Mon portefeuille → Marché simulé → Sonatel**. L’intégration impose ce mode local. L’usage d’un fournisseur officiel, l’installation distante et le basculement des éventuels clients du point d’entrée historique de financement nécessitent une validation séparée.


### Variante avec le service Supabase Auth natif

Renseigner `SIRAX_AUTH_BIN` avec le chemin absolu du binaire GoTrue et relancer la même commande `--integration`. Sans cette variable, la recette conserve le double Auth de vérification rapide.

```powershell
$env:SIRAX_AUTH_BIN = (Resolve-Path '.preview/auth-native/supabase-auth.exe').Path
$env:SIRAX_PG_BIN = (Resolve-Path '.preview/native-postgres/pgsql/bin').Path
$env:DENO_DIR = Join-Path (Get-Location) '.preview/deno-integration'
$env:SIRAX_BROWSER_BIN = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node scripts/brvm-simulation/verify-orders-native.mjs --integration
```

La recette utilise le tag officiel Supabase Auth `v2.199.0` et un PostgreSQL temporaire en boucle locale. Sur Windows, le binaire de recette a été compilé en retirant de la copie locale du lanceur GoTrue l’option réseau Unix `SO_REUSEPORT`. Le service initialise lui-même son schéma Auth dans la base temporaire. Les utilisateurs, leurs sessions et le facteur TOTP sont créés par Supabase Auth. Le registre BRVM est initialisé par sa procédure auditée à partir de la session AAL2 de l’opérateur de recette.

Les inscriptions utilisent la confirmation automatique de GoTrue dans ce mode. Les jetons sont émis et renouvelés par GoTrue. Le navigateur passe par le formulaire SIRAX, y compris pour le TOTP. Les contrôles couvrent le refus d’un compte ordinaire, d’une session AAL1 et d’une session opérateur révoquée. La recette ne couvre ni le SMTP ni la passerelle Supabase hébergée. Les comptes, secrets de test et bases ne correspondent à aucun environnement de Production.
## Univers multi-émetteurs en recette

La recette intégrée applique le candidat de catalogue et le candidat 006, après les candidats de simulation 001 à 005. Le [guide du catalogue](../brvm-data-pilot/CATALOGUE-RECETTE.md) décrit la publication, les droits, l’activation à l’ouverture et le retrait de titres.

## Prévisualisation du parcours client

Avec les variables PostgreSQL natif, Deno et GoTrue de la recette, lancer `node scripts/brvm-simulation/verify-orders-native.mjs --integration --simulation-preview`. Le service reste disponible sur `127.0.0.1:4187` tant que la commande tourne. Les comptes d’essai `a@example.invalid` et `b@example.invalid` utilisent le mot de passe local `Sirax-Recette-BRVM-2026!`. Ils démarrent chacun avec un portefeuille à créer. Le lancement vérifie l’activation des 46 titres inscrits. Les deux titres suspendus restent consultables dans le catalogue de 48 sociétés.

Suivre **Connexion → Tableau de bord → Créer un portefeuille → Apport → Marché simulé → Fiche → Vérifier l’ordre → Confirmer → Positions ou Historique**. Les rubriques Présentation, Informations financières et Documents officiels réutilisent les données du catalogue. La rubrique Informations boursières simulées lit exclusivement le moteur pédagogique. Une valorisation manquante laisse le rendement indisponible.

L’audit du 11 décembre 2026 a comparé le dépôt local, la branche GitHub `main` au commit `5601b64` et la route publique hébergée accessible en HTTP 200. Le build standard de cette révision ne configure ni l’API du moteur ni son ordonnanceur. Les vérifications transactionnelles et navigateur de ce chantier utilisent exclusivement la recette isolée. Une exploitation hébergée demande une passerelle authentifiée, un worker durable et des migrations explicitement validées.

## Livraison hébergée

Les SQL de ce dossier restent les sources des recettes locales. Les versions de livraison sont générées et vérifiées séparément dans `supabase/migrations`. La configuration manuelle, le circuit automatique et la restauration sont décrits dans la [procédure de livraison](../../docs/marche-simule-livraison.md).
