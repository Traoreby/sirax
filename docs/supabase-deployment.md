# SIRAX — Déploiement Supabase depuis GitHub Actions

## Cible et activation

| Élément | Valeur | Emplacement GitHub |
| --- | --- | --- |
| Dépôt et branche | `Traoreby/sirax`, `main` | GitHub Actions |
| Environnement des secrets | `production` | Settings → Environments |
| `SUPABASE_PROJECT_REF` | `ntonjvdvgrmqbzlcrlqy`, la référence Production vérifiée dans le Dashboard | Variable de l’environnement `production` |
| `SIRAX_PRODUCTION_DEPLOY_ENABLED` | `false` ou absente pendant la préparation. Passer à `true` après validation de l’initialisation. | Variable de l’environnement `production` |
| `SUPABASE_ACCESS_TOKEN` | Jeton de gestion Supabase d’un compte de déploiement autorisé sur la cible | Secret de l’environnement `production` |
| `SUPABASE_DB_PASSWORD` | Mot de passe PostgreSQL utilisé par la CLI pour le projet ciblé | Secret de l’environnement `production` |

L’URL officielle est `https://ntonjvdvgrmqbzlcrlqy.supabase.co`. Le workflow refuse toute référence différente et vérifie sa concordance avec `supabase/config.toml` et avec la liaison enregistrée par la CLI avant les commandes de migration. Garder le déploiement automatique de l’intégration native GitHub → Supabase désactivé pour conserver un seul chemin de déploiement. Protéger `main` et contrôler les modifications de workflows. Limiter l’accès à l’environnement aux déploiements de `main` selon les protections disponibles sur GitHub. Après l’initialisation, l’environnement ne doit pas imposer d’approbations répétitives si l’objectif est l’automatisation complète.

Les deux secrets sont réservés aux étapes qui les utilisent dans le job de déploiement. La CI frontend et les PR s’exécutent sans ces secrets. Les secrets d’exécution futurs des Edge Functions se configurent dans Supabase, via un lot distinct. Aucun jeton Supabase, mot de passe ou clé privée n’appartient au bundle React, au dépôt ou aux journaux.

## Déroulement du workflow

1. GitHub Actions installe les dépendances depuis `package-lock.json`, compile React et TypeScript, puis exécute les tests. Tout échec bloque le déploiement.
2. Le job Production se lance uniquement après la CI de `main`. Il contrôle la variable d’activation et la référence exacte, puis vérifie que le commit est encore en tête de `main`. Les exécutions Production sont sérialisées et les commits devenus obsolètes sont signalés comme ignorés. Chaque push déclenche la CI.
3. Le job installe le binaire officiel **Supabase CLI 2.75.0** et contrôle son empreinte SHA-256 et sa version. Puis il exécute `supabase link --project-ref`, `supabase migration list --linked` et `supabase db push --linked --dry-run`. Une divergence d’historique bloque la suite. Le workflow n’utilise ni `--include-all`, ni seed, ni réparation automatique de l’historique.
4. `supabase db push --linked --yes` applique les migrations en attente selon l’historique Supabase. Après application, un second `migration list` et un `db push --dry-run` vérifient que la base est à jour. Les migrations appliquées deviennent immuables. Toute correction ultérieure utilise un nouveau fichier daté.
5. Les fonctions TypeScript versionnées dans `supabase/functions/<nom>/index.ts` sont déployées individuellement avec `supabase functions deploy <nom> --project-ref <ref> --use-api`. Les dossiers `_…` restent partagés. La liste distante confirme ensuite que chaque fonction est `ACTIVE`. Aucun dossier de fonction n’existe dans le lot actuel, donc ce contrôle sera utilisé lors du premier ajout. Définir la politique JWT explicitement dans `supabase/config.toml` pour chaque future fonction.

Un échec reste visible dans le statut du workflow. `Actions → Supabase Production → exécution` donne les journaux par étape, et le résumé indique l’état des migrations et des fonctions. Pour recevoir les alertes GitHub, chaque destinataire active les notifications Actions et l’option « échecs uniquement » dans ses paramètres de notification. En cas d’échec partiel, relever l’étape en échec, vérifier l’état des migrations et des fonctions, puis relancer le commit courant après correction. Un échec des fonctions peut survenir après l’application des migrations.

## Contrôles avant la première exécution Production

Le Dashboard indiquait une branche `main` Production, aucune migration enregistrée, aucune sauvegarde visible et aucun schéma `sirax_private`. Le connecteur n’a pas fourni l’accès de lecture nécessaire pour vérifier ces éléments à nouveau. Avant de passer le verrou à `true` :

1. Identifier la référence d’une recette distincte. Vérifier la capacité de restaurer la production avant toute écriture. Planifier une sauvegarde approuvée si aucune restauration n’est disponible. Pour le preflight Production, relever la connexion depuis le Dashboard du projet `ntonjvdvgrmqbzlcrlqy`, puis exécuter `supabase/checks/preflight.sql` avec le rôle effectif de cette connexion. Le nom de la base `postgres` ne permet pas à lui seul d’identifier un projet. Compléter avec l’historique et l’aperçu de la CLI.
2. En recette, prouver que le rôle de migration peut créer les deux rôles `NOLOGIN`, créer le schéma, référencer `auth.users(id)` et prendre le rôle `sirax_owner` pour transférer la propriété. Un droit de création de rôles seul ne prouve pas que le changement de propriétaire réussira. Si nécessaire, corriger les droits du rôle de déploiement ou l’ordre de création avant Production. Les rôles anonymes, authentifiés et techniques gardent leurs restrictions sur les tables.
3. Appliquer la migration en recette après validation de cette opération. Le fichier initial ne contient plus de `BEGIN`/`COMMIT` explicites. La CLI 2.75.0 applique les instructions et inscrit la version dans le même lot transactionnel, ce qui évite un commit du DDL avant l’inscription de l’historique.
4. Exécuter les 19 assertions pgTAP en recette. Le script ajoute ses utilisateurs et ses demandes synthétiques puis annule la transaction. La préparation des données doit être autorisée pour le rôle de test. Vérifier notamment sa capacité à charger pgTAP, à insérer dans `auth.users` et à préparer les données des tables sous RLS forcée. Si le montage des fixtures échoue, l’adapter dans la recette avant validation. Les assertions d’isolation doivent toujours s’exécuter sous `sirax_transfer` sans privilège de contournement RLS. Aucun pgTAP de ce lot n’est exécuté automatiquement en production.
5. Présenter la cible, le plan de migration, les résultats pgTAP et la preuve de restauration. Après accord, configurer les secrets GitHub et activer le verrou pour le premier passage. Vérifier l’historique et le statut du workflow. Les pushs suivants sur `main` utiliseront automatiquement le même parcours et n’appliqueront que les migrations nouvelles.
