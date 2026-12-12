# Livraison hébergée du Marché simulé

La version publique reste statique sur le projet Vercel SIRAX. Les deux nouvelles fonctions Edge, Auth, PostgreSQL et l’ordonnanceur utilisent le projet Supabase existant `ntonjvdvgrmqbzlcrlqy`. La recette native locale reste disponible pour vérifier les changements sans données clients. Le catalogue pédagogique daté du 9 décembre 2026 contient 48 émetteurs. Les 46 titres inscrits peuvent être négociés. SEMC et SICC restent consultables. Le référentiel pédagogique et les cotations générées résident exclusivement dans `sirax_brvm_simulation`. Ils ne publient aucun cours dans le Marché BRVM officiel.

## Préparation par le propriétaire

Configurer dans l’environnement GitHub `production`, accessible uniquement à la branche protégée `main`.

Dans les variables de cet environnement, définir `SIRAX_SIMULATION_POOLER_CA_PEM` avec le contenu intégral du certificat d’autorité PostgreSQL téléchargé depuis **Supabase → Database → Settings → SSL Configuration**. Conserver les lignes `BEGIN CERTIFICATE` et `END CERTIFICATE`. Ce certificat public permet à la sonde de vérifier la chaîne et le nom du pooler avant l’authentification PostgreSQL. [Documentation Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)

| Nature | Nom | Valeur attendue |
|---|---|---|
| Secrets existants | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | Jeton de livraison autorisé et accès du rôle de migration du projet SIRAX |
| Secrets nouveaux | `SIRAX_SIMULATION_CLIENT_PG_PASSWORD`, `SIRAX_SIMULATION_READER_PG_PASSWORD`, `SIRAX_SIMULATION_ADMIN_PG_PASSWORD`, `SIRAX_SIMULATION_WORKER_PG_PASSWORD` | Quatre valeurs aléatoires distinctes de 64 caractères hexadécimaux minuscules |
| Secret nouveau | `SIRAX_SIMULATION_CRON_SECRET` | Une cinquième valeur distincte de 64 caractères hexadécimaux minuscules. Enregistrer la même valeur dans Supabase Vault sous `sirax_simulation_cron`. |
| Secret nouveau | `VERCEL_TOKEN` | Jeton de livraison pour l’équipe Vercel qui détient le domaine SIRAX |

Si l’URL candidate redirige vers Vercel SSO, la CI utilise le jeton Vercel existant pour vérifier par l’API les fichiers réellement déployés. Après promotion, elle contrôle les routes et le marqueur via le domaine public.
| Variables | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Identifiants du projet lié à `sirax-psi.vercel.app` |
| Variable | `SIRAX_SUPABASE_PUBLISHABLE_KEY` | Clé publique du projet Supabase SIRAX |
| Variable | `SIRAX_SIMULATION_POOLER_HOST` | Hôte Supavisor de ce projet, depuis la connexion *Transaction pooler* |
| Variable | `SIRAX_SIMULATION_CATALOGUE_APPROVED` | `true` après vérification des droits d’usage des métadonnées du catalogue daté |

Vérifier le forfait Vercel et l’éligibilité du projet avant le premier push. Confirmer que Vercel lit `vercel.json` à la racine du projet. Ce fichier désactive la publication Git directe de `main`. Conserver l’identifiant du déploiement précédent et disposer d’une sauvegarde vérifiée de PostgreSQL avant la fenêtre de livraison. Choisir une période de faible charge pour le changement de contraintes du journal.

Le précontrôle Vercel lit l’équipe, le projet et le domaine avec `VERCEL_TOKEN` avant les migrations. Un HTTP 401 ou 403 indique de vérifier la date d’expiration, la portée sur l’équipe propriétaire et les droits d’accès au projet. Le déploiement et la promotion utilisent explicitement la portée vérifiée.

## Ce que fait le workflow

1. Il compile TypeScript, exécute les tests frontend et PostgreSQL natifs, contrôle les Edge Functions et construit l’application.
2. Il vérifie le domaine Vercel, les secrets, le projet Supabase et la fondation SQL, puis affiche le plan de migration. Les neuf versions `20261211160453` à `20261211160506` sont générées dans l’ordre documenté par `node scripts/ci/simulation-migrations.mjs`. Il applique les migrations en attente et contrôle l’historique, RLS, FORCE RLS et les privilèges. Les migrations historiques restent enregistrées.
3. Il vérifie les quatre connexions à privilèges séparés via Supavisor sous TLS, dans des transactions en lecture seule. Seuls les rôles `NOLOGIN` sont initialisés avec un vérificateur SCRAM. Un rôle `LOGIN` qui échoue bloque la livraison et conserve ses identifiants. Les URL sont synchronisées côté Edge après les quatre vérifications. Il déploie `brvm-simulation`, `brvm-simulation-tick` et les quatre fonctions du circuit historique. Le déploiement de `brvm-admin` conserve son circuit manuel.
4. Le workflow vérifie que le marché, l’administration, le portefeuille et l’ordonnanceur refusent les appels anonymes. Il appelle le worker avec son secret interne, puis vérifie le catalogue et les dernières cotations par une requête SQL de lecture sur le projet de production. Il installe le job Supabase Cron et vérifie son enregistrement. Le job utilise Vault, une URL Supabase fixe et l’horloge UTC.
5. Il récupère le build Vercel préparé avant les migrations avec `SIRAX_HOSTED_SIMULATION=1`, crée un déploiement de production sans déplacer le domaine, vérifie le SHA livré et les six routes FR/EN, revérifie le SHA de `main`, puis promeut cette version et revérifie le domaine. Une erreur avant la promotion laisse l’ancienne version publique en service.

Les deux API utilisent des connexions TLS avec transactions sans requêtes préparées côté pooler et `SET LOCAL ROLE`. L’API utilisateur valide la signature, l’émetteur, l’audience, l’expiration et la session Auth en base. PostgreSQL impose les habilitations administratives et TOTP/AAL2. Les apports historiques conservent leurs références. Le RPC `sirax_wallet_fund` et le simulateur partagent la même transaction de financement. Un apport enregistre un point avant et après lorsqu’il existe une horloge. Un apport antérieur à l’initialisation reste utilisable dans le parcours historique.

## Recette après activation

En production, ouvrir manuellement une session avec son propre compte existant. Vérifier l’accès au catalogue, à son portefeuille et aux écrans FR/EN sur ordinateur, tablette et mobile. Avec un compte ordinaire existant, vérifier que l’administration est refusée. Laisser passer une échéance Cron et vérifier le log d’exécution Edge ainsi que le passage effectif du créneau. Les scénarios impliquant des écritures et l’isolation entre plusieurs comptes restent couverts en recette locale.

## Restauration

En cas d’échec avant la promotion, garder le domaine sur sa version précédente et diagnostiquer le job échoué. Vérifier l’historique de migration et l’état du backend avant de relancer. Une migration appliquée reste en place. Après des transactions, suspendre le moteur via une habilitation existante, bloquer les nouvelles exécutions, traiter les réservations en attente selon leurs états et conserver les historiques. Si nécessaire, désactiver uniquement le job `sirax-simulation-tick` depuis le tableau de bord Cron et repromouvoir le déploiement Vercel précédent. Ne pas restaurer aveuglément une sauvegarde par-dessus des mouvements récents. Une correction SQL se fait par migration en avant après revue des écarts et sauvegarde.

## Capacité

À 46 titres et 72 créneaux, la séance peut ajouter 3 312 cotations. Le Cron de 09 h à 15 h 59 UTC en semaine représente environ 9 240 appels Edge pour 22 jours ouvrés. La lecture active des pages passe à une minute sur les onglets visibles. Suivre la croissance PostgreSQL, les invocations, les dépassements de durée, les réponses du job et les créneaux manqués. L’offre Supabase Free actuelle annonce 500 Mo par projet et 500 000 invocations Edge mensuelles. Les fonctions Free sont limitées à 150 secondes de durée et 2 secondes de CPU. Ces plafonds sont partagés avec les usages concernés. Aucun fournisseur de cotations ni changement de forfait n’est requis par le code. La compatibilité commerciale de Vercel et la marge des quotas restent à vérifier avant l’ouverture.
