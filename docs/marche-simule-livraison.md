# Livraison hébergée du Marché simulé

La version publique reste statique sur le projet Vercel SIRAX. Les deux nouvelles fonctions Edge, Auth, PostgreSQL et l’ordonnanceur utilisent le projet Supabase existant `ntonjvdvgrmqbzlcrlqy`. La recette native locale reste disponible pour vérifier les changements sans données clients. Le catalogue pédagogique daté du 9 décembre 2026 contient 48 émetteurs. Les 46 titres inscrits peuvent être négociés. SEMC et SICC restent consultables. Le référentiel pédagogique et les cotations générées résident exclusivement dans `sirax_brvm_simulation`. Ils ne publient aucun cours dans le Marché BRVM officiel.

## Préparation par le propriétaire

Configurer dans l’environnement GitHub `production`, accessible uniquement à la branche protégée `main`.

| Nature | Nom | Valeur attendue |
|---|---|---|
| Secrets existants | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | Jeton de livraison autorisé et accès du rôle de migration du projet SIRAX |
| Secrets nouveaux | `SIRAX_SIMULATION_CLIENT_PG_PASSWORD`, `SIRAX_SIMULATION_READER_PG_PASSWORD`, `SIRAX_SIMULATION_ADMIN_PG_PASSWORD`, `SIRAX_SIMULATION_WORKER_PG_PASSWORD` | Quatre valeurs aléatoires distinctes de 64 caractères hexadécimaux minuscules |
| Secret nouveau | `SIRAX_SIMULATION_CRON_SECRET` | Une cinquième valeur distincte de 64 caractères hexadécimaux minuscules. Enregistrer la même valeur dans Supabase Vault sous `sirax_simulation_cron`. |
| Secrets nouveaux | `SIRAX_SIMULATION_SMOKE_EMAIL`, `SIRAX_SIMULATION_SMOKE_PASSWORD` | Compte technique Auth confirmé, sans habilitation d’administration et sans MFA, réservé au contrôle de lecture |
| Secret nouveau | `VERCEL_TOKEN` | Jeton de livraison pour l’équipe Vercel qui détient le domaine SIRAX |
| Secret facultatif | `VERCEL_AUTOMATION_BYPASS_SECRET` | Requis si la protection du déploiement temporaire le demande et que la fonctionnalité est déjà disponible dans le forfait |
| Variables | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Identifiants du projet lié à `sirax-psi.vercel.app` |
| Variable | `SIRAX_SUPABASE_PUBLISHABLE_KEY` | Clé publique du projet Supabase SIRAX |
| Variable | `SIRAX_SIMULATION_POOLER_HOST` | Hôte Supavisor de ce projet, depuis la connexion *Transaction pooler* |
| Variable | `SIRAX_SIMULATION_CATALOGUE_APPROVED` | `true` après vérification des droits d’usage des métadonnées du catalogue daté |

Vérifier le forfait Vercel et l’éligibilité du projet avant le premier push. Confirmer que Vercel lit `vercel.json` à la racine du projet. Ce fichier désactive la publication Git directe de `main`. Conserver l’identifiant du déploiement précédent et disposer d’une sauvegarde vérifiée de PostgreSQL avant la fenêtre de livraison. Choisir une période de faible charge pour le changement de contraintes du journal.

## Ce que fait le workflow

1. Il compile TypeScript, exécute les tests frontend et PostgreSQL natifs, contrôle les Edge Functions et construit l’application.
2. Il vérifie le domaine Vercel, les secrets, le projet Supabase et la fondation SQL, puis affiche le plan de migration. Les neuf versions `20261211160453` à `20261211160506` sont générées dans l’ordre documenté par `node scripts/ci/simulation-migrations.mjs`. Il applique les migrations en attente et contrôle l’historique, RLS, FORCE RLS et les privilèges. Les migrations historiques restent enregistrées.
3. Il configure les quatre connexions à privilèges séparés. PostgreSQL reçoit un vérificateur SCRAM, les URL individuelles restent côté Edge. Il déploie les deux fonctions à partir de bundles autonomes pour éviter les imports hors du répertoire Supabase. Il déploie `brvm-simulation`, `brvm-simulation-tick` et les quatre fonctions du circuit historique. Le déploiement de `brvm-admin` conserve son circuit manuel.
4. Le compte technique vérifie l’accès au catalogue et le refus d’accès administratif. L’appel anonyme doit échouer. Le workflow appelle le worker avec le secret interne, installe le job Supabase Cron et vérifie son enregistrement. Le job utilise Vault et appelle une URL Supabase fixe. L’application utilise l’horloge UTC et les créneaux pédagogiques, jamais le mode accéléré.
5. Il récupère le build Vercel préparé avant les migrations avec `SIRAX_HOSTED_SIMULATION=1`, crée un déploiement de production sans déplacer le domaine, vérifie le SHA livré et les six routes FR/EN, revérifie le SHA de `main`, puis promeut cette version et revérifie le domaine. Une erreur avant la promotion laisse l’ancienne version publique en service.

Les deux API utilisent des connexions TLS avec transactions sans requêtes préparées côté pooler et `SET LOCAL ROLE`. L’API utilisateur valide la signature, l’émetteur, l’audience, l’expiration et la session Auth en base. PostgreSQL impose les habilitations administratives et TOTP/AAL2. Les apports historiques conservent leurs références. Le RPC `sirax_wallet_fund` et le simulateur partagent la même transaction de financement. Un apport enregistre un point avant et après lorsqu’il existe une horloge. Un apport antérieur à l’initialisation reste utilisable dans le parcours historique.

## Recette après activation

Avec deux comptes techniques distincts, vérifier les parcours FR/EN sur ordinateur, tablette et mobile. Créer les deux portefeuilles, apporter des espèces, vérifier les références, acheter, vendre, placer un ordre limite et exercer une exécution partielle. Contrôler les réservations puis leur libération, le PRU, l’historique et la valorisation après reconnexion. Vérifier le refus de l’accès croisé, le rejet des sessions expirées, le contrôle des habilitations, la séparation du marché officiel et la disponibilité conditionnelle du TWR. Tenter simultanément la même référence et confirmer un seul mouvement. Laisser passer une échéance Cron et vérifier le log d’exécution Edge ainsi que le passage effectif du créneau. Les tests de livraison utilisent un compte de lecture. L’inscription par e-mail, la recette MFA et les écritures de bout en bout restent des contrôles humains après le premier déploiement, avec des comptes réservés à la recette.

## Restauration

En cas d’échec avant la promotion, garder le domaine sur sa version précédente et diagnostiquer le job échoué. Vérifier l’historique de migration et l’état du backend avant de relancer. Une migration appliquée reste en place. Après des transactions, suspendre le moteur via une habilitation existante, bloquer les nouvelles exécutions, traiter les réservations en attente selon leurs états et conserver les historiques. Si nécessaire, désactiver uniquement le job `sirax-simulation-tick` depuis le tableau de bord Cron et repromouvoir le déploiement Vercel précédent. Ne pas restaurer aveuglément une sauvegarde par-dessus des mouvements récents. Une correction SQL se fait par migration en avant après revue des écarts et sauvegarde.

## Capacité

À 46 titres et 72 créneaux, la séance peut ajouter 3 312 cotations. Le Cron de 09 h à 15 h 59 UTC en semaine représente environ 9 240 appels Edge pour 22 jours ouvrés. La lecture active des pages passe à une minute sur les onglets visibles. Suivre la croissance PostgreSQL, les invocations, les dépassements de durée, les réponses du job et les créneaux manqués. L’offre Supabase Free actuelle annonce 500 Mo par projet et 500 000 invocations Edge mensuelles. Les fonctions Free sont limitées à 150 secondes de durée et 2 secondes de CPU. Ces plafonds sont partagés avec les usages concernés. Aucun fournisseur de cotations ni changement de forfait n’est requis par le code. La compatibilité commerciale de Vercel et la marge des quotas restent à vérifier avant l’ouverture.
