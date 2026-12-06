# Administration BRVM SIRAX — Phase 2 révisée

**Statut.** Conception soumise à validation avant la Phase 3. Les noms de tables, les interfaces et les contrôles décrivent une cible. La maquette reste locale. L’audit de la Phase 1 a recensé les tables privées des demandes et du portefeuille. Le socle BRVM décrit ici est distinct de ces données.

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

## Sécurité et premier super administrateur

### Contrôle de chaque requête

1. La fonction serveur vérifie la signature, l’expiration, l’émetteur du projet Supabase attendu et l’audience du jeton. Elle établit l’identité Auth à partir de ce jeton, puis exige le niveau d’assurance `aal2` émis par Supabase après un défi MFA réussi. Un état React, un paramètre de formulaire ou un jeton simplement décodé ne constitue aucune preuve.
2. La fonction vérifie côté serveur que le compte est actif, que la session `session_id` appartient au `sub` vérifié et qu’un facteur vérifié demeure enregistré. La présence d’une ligne de session complète le contrôle du jeton. Elle ne prouve à elle seule ni le MFA ni la fraîcheur de l’authentification. La recette vérifie aussi le maintien du refus après la suppression du dernier facteur.
3. L’autorité d’accès est le registre BRVM dans PostgreSQL. Le serveur lit le rôle actif et ses permissions pour chaque requête administrative. Il ne les déduit ni de `user_metadata`, ni d’une adresse e-mail, ni d’un rôle mis en cache dans un JWT. Une requête débutée après la validation d’une révocation est refusée même avec un jeton AAL2 encore valide. Les mutations vérifient à nouveau cette habilitation dans la transaction pour ordonner proprement les courses entre retrait d’accès et écriture.
4. Les erreurs se limitent à des codes prévisibles traduits dans l’interface. Une session absente ou invalide reçoit `401`. Une identité valide sans permission ou sans MFA reçoit `403`. Une dépendance de sécurité indisponible entraîne un refus fermé. Les autorisations sont exigées pour les lectures, exports, prévisualisations et écritures.

Le schéma BRVM demeure hors des schémas exposés à la Data API, avec RLS et privilèges minimaux. Les rôles `anon` et `authenticated` n’ont ni accès au schéma ni droit d’écriture ou d’exécution de fonctions internes. Les identités techniques de lecture publique, de traitement et d’administration ont des droits distincts. Une identité technique pouvant fixer un contexte SQL constitue une frontière de confiance. Ses secrets restent côté serveur, le contexte est dérivé de l’identité vérifiée et borné à la transaction. La recette vérifiera les privilèges effectifs, y compris les droits `EXECUTE` éventuellement hérités de `PUBLIC`. [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa) · [Sessions Supabase](https://supabase.com/docs/guides/auth/sessions) · [Sécuriser la Data API](https://supabase.com/docs/guides/api/securing-your-api)

### Initialisation et récupération

| Étape | Procédure proposée |
|---|---|
| Désignation | Le propriétaire confirme hors bande l’environnement, la personne, l’adresse communiquée séparément et un moyen de récupération indépendant. L’adresse sert à l’invitation ou au rapprochement manuel. Le registre d’autorisation utilise l’UUID Auth. |
| Identité et MFA | Inviter un compte administratif nominatif par le parcours Supabase autorisé, ou examiner explicitement toute réutilisation d’un compte existant avant attribution. Vérifier la confirmation de l’adresse, faire enrôler un TOTP et vérifier une nouvelle session AAL2. Prévoir un second facteur vérifié conservé séparément. Le propriétaire effectue ces étapes de connexion. Aucun secret n’est collecté dans le dépôt ou le journal. |
| Attribution initiale | Une personne habilitée côté infrastructure exécute une opération ponctuelle après autorisation explicite. Elle vérifie le projet, l’UUID Auth, le compte confirmé, le facteur vérifié et l’absence de super administrateur initial. La création de l’habilitation et l’événement d’audit sont atomiques. L’opération est à usage unique, réservée à l’exploitation et inaccessible depuis le navigateur. |
| Contrôle de mise en service | Vérifier en recette que cet UUID ouvre l’administration à AAL2 et que le même UUID à AAL1, puis un compte client distinct à AAL2, sont refusés. Documenter la référence du ticket, l’opérateur, l’UUID cible, l’heure et le résultat. |
| Facteur perdu ou suspicion de compromission | Utiliser le facteur secondaire lorsque l’identité reste sûre. En cas de compromission ou de perte de tous les facteurs, suspendre d’abord l’habilitation, révoquer les sessions affectées et vérifier l’identité hors bande. Un opérateur autorisé suit l’intervention Supabase de réinitialisation, puis le titulaire enrôle un nouveau facteur et prouve une connexion AAL2 avant réactivation par l’opérateur. |
| Absence de super administrateur actif | Le propriétaire de l’infrastructure et l’opérateur de récupération désigné vérifient l’identité, l’environnement et le ticket. Ils effectuent une récupération hors interface, à privilège borné et journalisée. La restauration se limite à une identité nominative avec MFA vérifié. Un passage temporaire en AAL1, une habilitation automatique par e-mail ou un recours au compte client sont exclus. |

Les commandes ordinaires refusent les modifications de sa propre habilitation et la révocation du dernier super administrateur actif. Une suspension d’urgence du dernier compte relève de la récupération hors interface. Les paramètres du site public et les comptes existants restent indépendants de cette procédure.

## Séparation entre édition, validation et publication

| Action côté serveur | Super administrateur | Administrateur BRVM | Éditeur | Validateur |
|---|---|---|---|---|
| Attribuer ou révoquer l’accès d’un autre compte | Oui | — | — | — |
| Approuver des droits de source ou une règle de diffusion | Oui | Sur habilitation | — | — |
| Gérer sociétés et collectes | Oui | Oui | — | — |
| Créer ou corriger une révision | Oui | Oui | Oui | — |
| Prévisualiser dans son périmètre | Oui | Oui | Oui | Oui |
| Examiner et approuver une révision | Oui, hors contribution | Sur habilitation, hors contribution | — | Oui, hors contribution |
| Publier ou rétablir une révision approuvée | Oui, sous séparation des acteurs | Sur habilitation, sous séparation des acteurs | — | — |
| Dépublier une version en urgence | Oui, avec motif | Sur habilitation, avec motif | — | — |
| Consulter l’audit complet | Oui | Sur habilitation | — | — |

- **Sensibilité.** Toute révision publiable du pilote est traitée comme sensible, y compris une traduction, une correction de document, une cotation et un ajustement. L’approbateur ne peut figurer parmi ses contributeurs. Les contributions dont le contenu est repris lors d’une correction restent attribuées à leurs auteurs. Une révision modifiée après soumission ou approbation devient un nouveau brouillon, avec sa propre décision.
- **Publication.** Proposition pour le pilote · le publieur doit être différent de l’approbateur et des contributeurs de la version. Un cumul de rôles ne change pas cette règle. Le serveur vérifie la révision exacte, son approbation, la version active attendue et les droits actuels de ses sources. Si les personnes habilitées sont insuffisantes, la révision attend.
- **Urgence.** Le super administrateur peut retirer immédiatement un contenu avec un motif obligatoire, la référence de l’incident et un événement d’audit. Ce retrait peut être fait par un ancien contributeur ou approbateur, puisqu’il retire une diffusion. L’urgence ne permet ni l’auto-approbation, ni la publication d’un contenu refusé ou non approuvé, ni la restauration d’une source périmée. Une restauration suit le circuit de publication.

## Données privées et services de lecture publics

### Cycle de vie

| État | Contenu et accès |
|---|---|
| Brute | Trace d’une réception, empreinte, origine et horodatage. La copie de la réponse ou du fichier est facultative et soumise aux droits de stockage. Accès technique ou administratif limité. |
| Candidate | Valeurs extraites et normalisées, issues d’une réception identifiée, avec contrôles et anomalies. La machine prépare une proposition. |
| Brouillon | Version éditoriale créée à partir d’une candidate, d’une révision précédente ou d’une saisie sourcée. Chaque révision soumise est immuable. Accès administratif selon habilitation. |
| Approuvée | Décision humaine portant sur l’identifiant et l’empreinte exacts de la révision. Le contenu demeure interne à cette étape. |
| Publiée | Projection à champs autorisés d’une révision approuvée, attachée à un pointeur de diffusion actif. La dépublication ferme ce pointeur et conserve son historique. L’accès public cesse si les droits correspondants expirent. |

Le catalogue et les fiches de portefeuille existants restent dans leur parcours actuel. La cible prévoit également une lecture visiteur sans connexion pour les versions explicitement publiées avec des droits de diffusion publique. La mise en place des URL de fiches publiques et leur indexation restent à valider. Les réponses publiques filtrent par société active, famille, langue si applicable, pointeur actif et droits de diffusion au moment de la lecture. Les endpoints sélectionnent leurs champs côté serveur. Les tables, révisions, journaux, collectes et données clients restent hors d’accès direct. Les jetons de prévisualisation ou identifiants de brouillon ne sont pas acceptés par ces services.

| Service de lecture proposé | Périmètre de la réponse publique |
|---|---|
| `GET /brvm/companies/{symbol}/profile?lang=fr` | Identité et texte institutionnel publiés dans la langue demandée, secteur, implantation et références institutionnelles. |
| `GET /brvm/companies/{symbol}/market` | Cotations publiques, séance, devise, événements sur titres et série explicitement demandée d’origine ou ajustée. La réponse indique la base, la couverture et les dates de référence. |
| `GET /brvm/companies/{symbol}/financials` | Résultats et états financiers publiés, exercices, indicateurs sourcés, ratios documentés et détails des dividendes. Les exercices annuels et périodes intermédiaires restent distincts. |
| `GET /brvm/companies/{symbol}/documents` | Liste paginée des métadonnées publiées et URL des originaux officiels. Aucun tableau de résultats ni série de cours. |

Les URL ci-dessus décrivent les contrats logiques. Une rubrique sans version diffusable présente un état indisponible. Une valeur inconnue reste absente ou nulle au sens de `null`. Les lectures de liste utilisent un curseur stable, une taille bornée et des filtres validés. La Phase 3B utilise des réponses sans cache partagé afin qu’une expiration ou un retrait soit visible dès la lecture suivante. Une mise en cache ultérieure exigera une stratégie d’invalidation et une durée bornée par l’échéance des droits.

## Schéma de données proposé

Les identifiants techniques sont des UUID, sauf les clés composites indiquées. Tous les modèles ci-dessous sont internes au schéma BRVM privé. Les références aux utilisateurs pointent vers `auth.users(id)` lorsque l’acteur existe dans Auth. Les références historiques ne sont pas supprimées en cascade. Les valeurs monétaires utilisent `numeric`, une devise ISO 4217 et une unité explicite, avec précision conservée à l’importation.

### Référentiel, droits et collecte

| Table | Colonnes et relations essentielles | Unicité et contraintes |
|---|---|---|
| `admin_memberships` | `user_id` PK/FK Auth, `role_code`, `state`, `version`, `granted_by` FK Auth ou opérateur d’exploitation enregistré dans l’audit, `granted_at`, `revoked_at`. | Une habilitation courante par UUID. Cas possible · état suspendu ou révoqué. Rôles et permissions explicites côté serveur. Historique intégral dans l’audit. |
| `companies` | `id` PK, `market`, `symbol`, `legal_name`, `sector`, `state`, dates de création et de modification. | `(market, symbol)` unique après normalisation. Archiver une société conserve les références. |
| `sources` | `id` PK, `code`, `publisher`, `canonical_origin`, `state`, `created_at`. | Code unique. Désactivation sans perte d’historique. |
| `source_rights` | `id` PK, `source_id` FK, `family`, `scope_key` défini par société ou ensemble approuvé, `version`, modes de collecte et de diffusion, stockage autorisé, usage dérivé, public autorisé, cadence, `valid_from`, `expires_at`, `revoked_at`, preuve et approbateur. | Unicité de `(source_id, family, scope_key, version)`. Publication et collecte citent le droit exact contrôlé. Accès conditionné à sa période de validité, y compris ses restrictions de format et d’audience. |
| `collection_runs` | `id` PK, FKs société, source et droit, famille, clé d’idempotence, état, créneau, `started_at`, `finished_at`, type de déclenchement, tentative précédente FK, compteurs et code d’erreur. | Clé unique par source, société et famille, avec une même clé pour la relance réseau de la même demande. Une nouvelle tentative d’une collecte échouée reçoit sa propre référence et conserve le lien à l’original. |
| `raw_items` | `id` PK, FKs collecte et source, `external_key`, `checksum`, `origin_at` si connue, `collected_at`, pointeur de stockage facultatif et échéance de conservation. | `(run_id, external_key, checksum)` unique. Un lien et une empreinte peuvent suffire selon les droits. |
| `candidates` | `id` PK, `raw_item_id` FK, `content_key_id` FK, version du parseur, empreinte normalisée, état, anomalies et `normalized_at`. | Unicité de la matière normalisée par élément brut, clé métier, version du parseur et empreinte. Une correction de source avec une nouvelle empreinte peut former une nouvelle candidate. |

### Versions, publication et audit

| Table | Colonnes et relations essentielles | Unicité et contraintes |
|---|---|---|
| `content_keys` | `id` PK, `company_id` FK, `family`, `business_key` canonique construite selon la famille et la langue si applicable. | `(company_id, family, business_key)` unique. Les FKs composites garantissent l’appartenance des révisions et diffusions à la même clé. |
| `revisions` | `id` PK, FK clé de contenu, `version`, `parent_revision_id` FK de même clé, `candidate_id` FK facultative de même clé, empreinte, état, auteur FK, `created_at`, `submitted_at`. | `(content_key_id, version)` unique. Les versions soumises sont figées. Une candidate peut servir à un brouillon portant la même clé. |
| `revision_contributors` | FKs révision et contributeur Auth, nature de la contribution et éventuelle révision d’origine. | `(revision_id, user_id)` PK. Inscription effectuée par le serveur à partir des éditions et du contenu repris. |
| `revision_sources` | FKs révision, source et droit, type de référence, URL officielle, identifiant externe et empreinte si disponible. | PK composite `(revision_id, source_right_id, reference_key)`. Plusieurs sources sont possibles. Toutes les références sous licence nécessaires à la réponse doivent autoriser sa diffusion. |
| `review_decisions` | `id` PK, FK révision, empreinte contrôlée, examinateur FK, décision, motif et `decided_at`. | Une décision finale par révision. Une demande de correction ou un refus impose une nouvelle révision avant nouvelle validation. |
| `publication_history` | `id` PK, FKs clé, révision, décision approuvée et publication précédente, état de diffusion, audience, acte et auteur FK, projection publique figée, `published_at`, `ended_at`, motif. | Une seule diffusion active par `(content_key_id, audience)`. La décision et la révision référencées correspondent à la même version. L’historique conserve les intervalles de diffusion. |
| `admin_command_receipts` | `actor_user_id` FK, action, clé d’idempotence, empreinte de la commande normalisée, identifiant du résultat, `created_at`. | PK `(actor_user_id, action, idempotency_key)`. La même clé avec une autre empreinte est refusée. |
| `audit_events` | `id` PK, `occurred_at`, type d’acteur, UUID Auth si applicable, identifiant d’opérateur technique si applicable, action, type et identifiant d’objet, versions avant/après, code résultat, motif, identifiant de requête. | Ajout seul pour les rôles applicatifs. Index par date, acteur et objet. Conservation de l’identité stable et des références de version sans recopier les données sensibles. |

Les opérations de publication verrouillent la clé de contenu et vérifient la version active attendue. Une différence renvoie un conflit `409` accompagné d’une instruction de rafraîchissement. La même commande rejouée avec la même clé et la même empreinte renvoie le résultat initial après contrôle d’accès. Publier avec une autre clé une révision déjà active produit le même état sans nouveau doublon. Retrait et restauration inscrivent chacun un nouvel acte traçable. Les listes administratives utilisent des index sur les clés étrangères fréquentes, l’état, la société et la date, avec un dernier critère stable de pagination.

### Contenu par famille

| Table proposée | Colonnes essentielles et clé métier |
|---|---|
| `profile_revisions` | `revision_id` PK/FK, langue, résumé, activités, implantation, `source_published_at` si connu. Clé de contenu par société et langue. |
| `original_quotes` | `revision_id` PK/FK, société, `session_date`, `exchange_timezone`, `quoted_at` si connu, devise, ouverture, haut, bas, clôture, unité d’échange, volume, valeur négociée et précision source. Clé de contenu par société et séance pour la clôture quotidienne du pilote. Une correction officielle crée une nouvelle révision d’origine. |
| `corporate_actions` | `revision_id` PK/FK, société, type, identifiant externe, date d’annonce, `effective_date`, facteur exact numérateur/dénominateur si applicable. Clé de contenu par société et événement stable. La référence au dividende indique l’événement. Le détail financier demeure dans le service Finances. |
| `adjusted_quotes` | `revision_id` PK/FK, FK vers la révision de cours d’origine, `adjustment_set_id`, base de comparaison, version de méthode, cours ajustés et `calculated_at`. L’ensemble d’ajustement énumère par FK les événements approuvés utilisés. Clé métier par séance, base et série. Unicité de l’origine, de l’ensemble de facteurs et de la méthode. |
| `financial_periods` | `id` PK, société FK, début, fin, type de période, indicateur cumulée ou isolée, périmètre comptable et libellé d’exercice. Unicité du tuple société, bornes, type, mode et périmètre. Les comparatifs retraités sont des révisions liées aux mêmes clés. |
| `financial_revisions` | `revision_id` PK/FK, période FK, code d’indicateur, valeur, unité, devise si applicable, méthode des ratios, `source_published_at`, et pour le dividende, dates de détachement et de paiement, statut et base par action. Clé par société, période et indicateur. Les dividendes distincts d’un même exercice ajoutent la référence de l’événement à la clé. |
| `document_revisions` | `revision_id` PK/FK, référence officielle, titre, catégorie, langue, période, date de publication de la source, éditeur, URL officielle, format, taille ou empreinte si vérifiables, `last_checked_at`. Clé par société, identifiant documentaire stable et édition. Les liens miroirs sont des références supplémentaires à une même édition. |

Un cours d’origine reste tel que publié. Une nouvelle information d’origine ou un facteur corrigé engendre de nouvelles révisions, sans écraser les anciennes. Une série ajustée ne combine que des données de même base. Le calcul et sa publication doivent respecter les droits de la cotation d’origine et de chaque source d’ajustement.

Les événements système utilisent `timestamptz` en UTC. Les dates d’exercice, de séance, d’annonce et d’effet sont des dates civiles lorsque la source ne donne pas d’heure. Conserver séparément la date de publication de la source, l’horodatage de cotation, la réception, la décision et la diffusion SIRAX. En cas de date inconnue, conserver l’absence. Une unité par action, un compte d’actions, une valeur en millions XOF et un ratio en pourcentage sont des types distincts.

### Règles d’audit et de conservation

- Toute mutation administrative passe par une commande serveur autorisée. Validation, publication, retrait, restauration, changement d’habilitation ou de droits et leur événement d’audit sont écrits dans la même transaction. Si l’audit échoue, la mutation échoue. Les refus sensibles sont consignés à part, sans entraîner de mutation. Les collectes journalisent leurs transitions avec une identité technique.
- Les comptes administratifs ordinaires, y compris le super administrateur applicatif, peuvent consulter l’audit selon leur habilitation. Aucun ne peut modifier, supprimer ou tronquer le journal. Les rôles techniques d’exécution passent par les opérations prévues. Aucun accès générique d’écriture en base n’est distribué à l’application. Toute intervention privilégiée hors interface relève de l’exploitation, est rapprochée d’un ticket et d’une trace indépendante. La protection applicative ne rend pas le journal immuable face au propriétaire de la base.
- Retenir une politique par catégorie. Garder les versions approuvées et leur historique tant que les obligations d’audit et de licence le permettent. Limiter les données brutes au délai contractuel et opérationnel minimal. La purge autorisée est exécutée par l’exploitation, journalisée et préserve une trace minimale lorsque permise. Les renouvellements de licence ne réactivent aucune diffusion automatiquement. Les durées chiffrées et le choix d’une copie d’audit protégée hors base restent à valider.

## Sources, échéances et documents Sonatel

Les droits sont évalués séparément pour la collecte manuelle ou automatique, le stockage, l’usage dérivé, la publication et son audience. La preuve approuvée décrit la famille, la société, la cadence, l’échéance et les restrictions applicables. Un lien accessible ou un fichier téléchargeable ne vaut pas autorisation de collecte ou de redistribution.

À l’échéance, désactivation ou révocation, le serveur bloque les nouvelles collectes, les reprises, les validations ou publications qui dépendent de ce droit. Il revérifie la collecte avant récupération et avant traitement, puis bloque toute publication issue d’une exécution devenue non autorisée. La lecture publique masque les références dont le droit de diffusion ne s’applique plus, sans attendre une tâche de nettoyage. Une prolongation fait l’objet d’une nouvelle décision tracée, puis d’une nouvelle validation de diffusion. Les droits d’accès public et privé sont évalués selon l’audience correspondante.

Pour le pilote Sonatel, conserver les PDF sur les sites officiels. SIRAX enregistre les références et métadonnées autorisées, puis ouvre l’original chez l’éditeur. Les redirections et l’origine seront vérifiées avant publication d’un lien. En cas de lien indisponible ou d’origine douteuse, signaler l’indisponibilité et demander une vérification humaine. Le pilote exclut la mise en miroir et la collecte ou publication automatique avant approbation préalable du droit correspondant. [Services BRVM](https://brvm.org/fr/services/catalogues-de-services) · [Publications Sonatel](https://sonatel.sn/finances/publications/)

## Découpage et critères de passage

| Étape | Livrables, après autorisation | Critères d’acceptation en recette |
|---|---|---|
| **Phase 3A · Socle sécurisé** | Structure FR/EN de l’administration, garde serveur, Auth et MFA, registre de rôles, procédure du premier compte, socle de données de sécurité, journal et preuves de recette. Les futurs modèles BRVM sont validés sur document à ce stade. | Refus pour client, AAL1 et accès directs. Révocation effective avec jeton encore valide. Auto-attribution impossible. Mutation et audit atomiques. Parcours public et données des portefeuilles isolés. Récupération du premier compte répétée en recette. |
| **Phase 3B · Gestion réelle des sociétés** | Référentiel, droits des sources, révisions, comparaison, validation, publication, dépublication, restauration et quatre lectures publiques contrôlées. Rapprochement des références Sonatel pour le pilote. | Un cycle Sonatel traçable de bout en bout avec des personnes distinctes, des droits vérifiés, aucun brouillon en lecture publique, une reprise idempotente et des résultats isolés par rubrique. Toute cotation dépourvue de source autorisée reste indisponible. |

La Phase 3B commence après recette et validation explicite de la Phase 3A. La collecte automatique opérationnelle et l’ouverture publique en Production feront l’objet d’une décision distincte.

## Matrice de recette

Exécuter la recette dans un environnement dédié, avec des comptes nominatifs de test, une société et des sources de test dont les droits sont maîtrisés. Capturer le résultat HTTP, l’état de la base et la référence d’audit sans exposer de jetons.

| Contrôle | Scénario | Résultat attendu | Étape |
|---|---|---|---|
| Utilisateur non administrateur | Utiliser un compte client AAL2 pour appeler directement l’API admin. | `403`, aucune donnée retournée. | 3A |
| MFA serveur | Rejouer une demande avec session AAL1, jeton invalide ou session dont le dernier facteur a été retiré. | Refus côté serveur, aucune lecture ni écriture administrative. | 3A |
| Attribution et révocation | Attribuer une habilitation à un autre compte, vérifier son périmètre, révoquer et rejouer avec le même JWT. | Accès accordé selon le rôle, puis refus dès la requête suivante. Les deux décisions sont tracées. | 3A |
| Auto-attribution | Tenter de modifier son propre rôle et envoyer un rôle forgé dans les métadonnées. | Refus. Registre inchangé. | 3A |
| Premier compte | Tester deux tentatives d’initialisation et la récupération simulée après perte de tous les facteurs. | Une attribution initiale. Suspension et réactivation tracées. Réactivation après nouvelle preuve AAL2. | 3A |
| Accès direct aux données internes | Interroger REST, RPC ou stockage comme visiteur ou simple client. | Aucun accès aux tables, fonctions internes, candidats et brouillons. | 3A, 3B |
| Journal | Tenter la modification et la suppression d’une entrée puis simuler un échec d’insertion du journal pendant une mutation. | Journal protégé. Échec atomique de la mutation et rapprochement possible des événements. | 3A, 3B |
| Isolation des clients | Deux comptes de test lisent leurs portefeuilles et tentent de consulter celui de l’autre via leurs accès normaux. | Données propres seulement. Les permissions BRVM ne donnent aucun accès supplémentaire aux portefeuilles. | 3A, 3B |
| Approbation par l’éditeur | Faire approuver une révision par son contributeur disposant aussi d’un rôle de validateur ou de super administrateur. | Refus avec la même règle dans tous les rôles. | 3B |
| Révision non approuvée | Tenter de publier une candidate, un brouillon, une révision soumise et une révision refusée. | Aucune diffusion ni modification du pointeur actif. | 3B |
| Publication répétée | Rejouer la même commande, puis republier la révision déjà active. | Une seule diffusion active et un seul acte de publication pour le changement d’état. | 3B |
| Conflit de versions | Exécuter deux publications concurrentes avec la même version active attendue, puis réutiliser une clé d’idempotence avec un autre contenu. | Une seule modification compatible. Les commandes concurrentes ou contradictoires reçoivent un conflit. | 3B |
| Dépublication et restauration | Dépublier, vérifier la lecture anonyme, restaurer une version valide puis tenter une version aux droits expirés. | Retrait visible dès la lecture suivante, restauration admissible tracée et seconde restauration refusée. | 3B |
| Expiration des droits | Faire expirer un droit de collecte puis un droit de diffusion d’une publication existante. | Collecte bloquée, publication non autorisée absente des réponses, historique préservé selon rétention. | 3B |
| Isolation des rubriques | Lire publiquement les quatre services d’une société, comparer leurs champs et tenter de demander une autre famille ou une révision candidate. | Champs publiés de la rubrique demandée uniquement. Les candidates et révisions approuvées non publiées restent invisibles. | 3B |
| Cours et périodes | Publier une série ajustée, appliquer une correction et tester un trimestre cumulé et un trimestre isolé. | Le cours d’origine reste intact, la base d’ajustement est identifiable et les périodes restent distinctes. | 3B |

## Décisions restant à valider

1. **Avant 3A** · Confirmer la recette cible, l’identité nominative du premier super administrateur, le responsable de la récupération hors interface et le second facteur de secours. Choisir le compte administratif dédié proposé ou autoriser expressément la réutilisation d’un compte existant après vérification.
2. **Avant 3A** · Approuver la matrice d’habilitations, le traitement du dernier super administrateur et la séparation stricte entre contributeur, approbateur et publieur. Désigner les personnes nécessaires au pilote.
3. **Avant 3B** · Valider les contrats de lecture publique, les futures URL FR/EN et leur indexation, ainsi que la référence officielle admissible par rubrique. Confirmer le maintien des PDF externes et les termes écrits des licences de cotations avant leur collecte.
4. **Avant 3B** · Fixer les durées de rétention, la procédure de purge, l’éventuelle copie d’audit protégée hors base, ainsi que les limites de fréquence des lectures et d’une éventuelle collecte.

La révision est documentaire. Aucun code applicatif, accès, environnement ou objet Supabase n’est créé ou modifié par cette livraison. Le développement attend une autorisation explicite.
