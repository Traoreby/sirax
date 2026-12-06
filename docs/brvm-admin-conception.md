# Administration BRVM SIRAX — Phase 2

La maquette est accessible en lançant `node scripts/admin-preview.mjs`, puis en ouvrant `http://127.0.0.1:4180/fr/` ou `http://127.0.0.1:4180/en/`. Elle utilise le logo et les variables graphiques SIRAX. Le serveur écoute uniquement sur la boucle locale. Le site public et les workflows de publication ne chargent pas la maquette.

Le scénario « Rapport annuel Sonatel 2025 » utilise une référence officielle et des décisions temporaires en mémoire. Il permet de simuler l’approbation ou le refus, puis la prévisualisation et la publication après approbation. Le journal affiche les décisions simulées. L’accès aux données de marché requiert encore une source autorisée. Le changement de langue garde la rubrique ouverte et, comme un rechargement, réinitialise le scénario.

## Navigation et comportements à valider

| Groupe | Rubrique FR / EN | Comportement cible |
|---|---|---|
| Pilotage | Tableau de bord / Dashboard | Travaux à traiter, qualité et date des données, activité et anomalies. |
| Marché | Sociétés / Companies | Référentiel filtrable et accès aux quatre familles d’une société. |
| Marché | Informations boursières / Market data | Séances, séries d’origine et ajustées, contrôles de cohérence et événements sur titres. |
| Marché | Informations financières / Financial information | Périodes annuelles et intermédiaires distinctes, provenance, unités et révisions. |
| Marché | Documents officiels / Official documents | Métadonnées, classement et liens officiels. PDF externes pendant le pilote. |
| Marché | Présentation des sociétés / Company profiles | Contenu institutionnel bilingue et contrôle de chaque traduction avant diffusion. |
| Collecte et validation | Sources de données / Data sources | Droits, périmètre, état et cadence autorisée. |
| Collecte et validation | Collectes automatiques / Automated collection | Exécutions paginées, diagnostic, nouvelle tentative et programmation selon les droits. |
| Collecte et validation | Données à valider / Review queue | Valeurs proposées et diffusées, écarts, source, anomalies et décision motivée. |
| Collecte et validation | Publications / Publications | Prévisualisation, publication, dépublication et restauration par version. |
| Contrôle | Historique et traçabilité / Audit trail | Journal paginé par action, auteur, objet et date. |
| Contrôle | Administrateurs et permissions / Administrators and permissions | Liste des habilitations, attribution et révocation tracées. |
| Contrôle | Paramètres / Settings | Règles de collecte, contrôles, rétention et notifications internes. |

Sur ordinateur, navigation latérale persistante et tableaux paginés. Sur tablette, colonne latérale compacte. Sur téléphone, menu dépliable et tableaux défilant dans leur propre zone. Les écrans cibles distinguent chargement, absence de résultats, indisponibilité et erreur. La maquette illustre la navigation et la décision éditoriale.

## Habilitations proposées

| Action côté serveur | Super administrateur | Administrateur BRVM | Éditeur | Validateur |
|---|---|---|---|---|
| Attribuer ou révoquer un rôle | Oui | — | — | — |
| Approuver une source ou une règle de diffusion | Oui | Sur habilitation | — | — |
| Gérer sociétés et collectes | Oui | Oui | — | — |
| Créer ou corriger un brouillon | Oui | Oui | Oui | — |
| Prévisualiser un contenu non diffusé | Oui | Oui | Oui | Oui |
| Approuver, refuser ou demander une correction | Oui | Sur habilitation | — | Oui |
| Publier, retirer ou rétablir une version approuvée | Oui | Sur habilitation | — | — |
| Consulter le journal complet | Oui | Sur habilitation | — | — |

Un compte client n’a aucun droit administratif par défaut. Les actions sont autorisées côté serveur lors de chaque requête à partir de l’utilisateur Auth vérifié, d’un registre actif et d’une session multifacteur. Les métadonnées utilisateur ne portent aucune permission. La révocation prend effet pour les requêtes suivantes, même avec un jeton encore valide. L’édition d’une révision approuvée crée un nouveau brouillon. La validation par un autre acteur que l’éditeur est proposée pour le pilote.

## Modèle et contrats proposés

| Entité | Identité et relations |
|---|---|
| Société | Symbole normalisé unique, statut, nom et secteur. Racine des contenus par société. |
| Source | Fournisseur, référence et état des droits, familles autorisées, conditions, cadence et expiration. |
| Collecte | Source, société, famille, état, compteurs et clé d’idempotence. Référence éventuellement une collecte précédente. |
| Révision candidate | Société, famille, clé métier, contenu normalisé, empreinte, source et éventuelle collecte. La décision horodatée est rattachée à la révision exacte. |
| Contenus diffusables | Présentation par société et langue, courbe par titre et séance, finances par période, périmètre et indicateur, document par référence source et société. Stocker la précision, l’unité et l’horodatage d’origine. |
| Événement sur titre | Symbole, type, date d’effet, source et facteur validé si applicable. Le facteur n’altère pas les cours d’origine. |
| Publication et journal | Révision active par clé de diffusion, historique des décisions et événements horodatés en ajout seul côté application. |
| Habilitation | Utilisateur Auth, rôle, état, permissions, auteur et dates d’attribution ou de révocation. |

- **Lecture des fiches.** Un service de lecture authentifié renvoie les seules révisions diffusées du symbole et de la rubrique demandés. La réponse inclut source, période, unité et horodatage lorsque disponibles. Un contenu absent conserve un état indisponible. Contrat de lecture proposé via `MarketServices` pour le marché et contrats de rubrique dédiés pour les fiches.
- **Administration.** Listes filtrables et paginées par curseur stable. Les commandes sensibles portent l’identifiant et la version de la révision attendue. En cas de version obsolète, le serveur refuse la commande et demande un rafraîchissement. Les erreurs sont des codes stables traduits dans React.
- **Transitions.** Brouillon → soumis → approuvé, refusé ou à corriger. La publication relie atomiquement une version approuvée à une clé de diffusion et inscrit son action dans le journal. La dépublication retire ce lien. La restauration repointe vers une ancienne version encore autorisée et journalise l’opération.
- **Plan d’indexation.** Indexer les listes par société, famille, état et date pertinente, ainsi que les clés étrangères utilisées par les filtres. Garder l’unicité métier et l’idempotence indépendantes des index de pagination. Confirmer les plans d’exécution sur un volume représentatif en recette.
- **Isolation.** Les tables de collecte et de brouillon restent en schéma privé avec RLS et privilèges minimaux. Les fonctions de lecture n’exposent aucune table interne directement. Les traitements de collecte ont des droits distincts de ceux de publication. Ils accèdent uniquement aux sources configurées et autorisées.

## Validation avant la Phase 3

1. Confirmer que les fiches diffusées restent dans l’espace privé et approuver les groupes de navigation et les écrans.
2. Valider la matrice des droits, le contrôle multifacteur, la séparation édition/validation et le mode d’attribution du premier compte habilité.
3. Valider la source du pilote, le maintien des PDF externes, les durées de conservation et la cadence autorisée.
4. Préparer les tests de recette pour les accès interdits, la révocation, les conflits de versions, la publication répétée, la dépublication, la reprise du collecteur, les droits expirés, les réglages de visibilité et la séparation des quatre rubriques.

La conception ne crée aucun compte, table, bucket, fonction distante ou planification. Les traitements réels seront ajoutés par phases après validation.
