# Administration BRVM SIRAX — Phase 3A

## Dossier préalable à toute application Supabase

Le chantier ajoute une administration indépendante en FR/EN et un socle privé pour ses accès. Le site public, les portefeuilles, les workflows, les données métier et les réglages Production conservent leur périmètre actuel.

| Changement proposé | Justification et effets attendus |
|---|---|
| Schéma privé `sirax_brvm_admin` et rôle SQL `sirax_brvm_admin_api` sans connexion | Isoler les habilitations et l’audit du portefeuille et des demandes SIRAX. Deux fonctions booléennes privées, détenues par l’opérateur de migration, établissent l’admissibilité du compte et la validité de la session sans donner au rôle BRVM un accès au schéma Auth. |
| Tables `memberships` et `audit_events` | Autoriser à partir du registre courant, conserver les décisions et protéger l’historique par RLS forcée et privilèges minimaux. La création du schéma laisse les deux tables vides. |
| RPC privée `sirax_brvm_admin_command` et rôle `sirax_brvm_admin_edge` | Exécution réservée au rôle de connexion dédié, désactivé lors de la migration. Aucun droit pour les rôles navigateur ou `service_role`. Contrôle du compte, de la session, du facteur et de l’habilitation PostgreSQL. Une mutation et son audit sont dans la même transaction. |
| Opération privée `operate_membership` | Initialisation unique, suspension de secours ou réactivation contrôlée, réservées à un opérateur de base authentifié. Aucun endpoint navigateur correspondant. |
| Fonction Edge `brvm-admin` et interface de recette indépendante | La fonction vérifie le JWT Supabase et le MFA AAL2. Production refuse toute origine navigateur pendant la Phase 3A. La prévisualisation locale reste réservée à la recette. Aucun changement aux fonctions existantes. |

La migration versionnée est dans `supabase/migrations/` et la fonction dans `supabase/functions/brvm-admin/`. Le workflow Production isole la première migration et le déploiement Edge derrière deux décisions manuelles distinctes. Le push ordinaire ne déploie jamais la fonction BRVM. Si sa migration est absente de l’historique distant, le runner met temporairement le fichier de côté pour le circuit ordinaire. Une migration ultérieure est bloquée tant que BRVM n’est pas installée, afin de respecter l’ordre de l’historique.

### Intégration au site SIRAX

Les routes FR/EN `/fr/administration-brvm/` et `/en/administration-brvm/` réutilisent le composant sécurisé et la session Supabase du site. Elles sont exclues du sitemap et des moteurs de recherche. Le lien dans le portefeuille apparaît après une réponse `access` confirmant le rôle `super_admin`. Le registre et l’audit appellent leurs propres actions et restent contrôlés côté serveur. Les entrées qui relèvent de la Phase 3B indiquent leur indisponibilité.

La fonction Production déployée refuse les origines navigateur. Le préflight HTTPS de `https://sirax-psi.vercel.app` reçoit `403 forbidden_origin`. Le build du site ne modifie pas cette règle. L’ouverture du parcours en Production exige une autorisation distincte pour approuver l’origine exacte du site et livrer ce changement dans la seule Edge Function `brvm-admin`. La recette authentifiée doit ensuite vérifier AAL2, le registre, l’audit et les refus d’accès.

### Installation contrôlée sur Production

Après publication du workflow, utiliser **Run workflow** sur `main` pour chaque étape. Le job de décision compare les deux inputs au payload GitHub et inscrit les valeurs validées dans le journal. Le job BRVM affiche les modes demandé et exécuté avant tout appel Supabase et échoue s’ils diffèrent. Une relance d’un ancien run réutilise son événement initial.

Dans le préflight, `query_role` désigne le compte de lecture de l’API de gestion. Les privilèges affichés sont ceux de `migration_role`, le rôle `postgres` utilisé par la CLI liée. Les contrôles interrogent ses droits effectifs dans les catalogues PostgreSQL sans changer de rôle ni accorder de privilèges.

Pour diagnostiquer un blocage, lancer le workflow sur `main` avec `livraison_brvm=preflight` et `initialiser_production=false`. Cette action utilise uniquement l’API de gestion en lecture seule. Elle consulte l’historique et contrôle le schéma installé ou les prérequis d’installation selon que la version est enregistrée ou absente. Le journal indique notamment le rôle SQL, la version PostgreSQL, les privilèges, les objets en collision et les colonnes Auth indisponibles. En cas de collision avec une version absente, examiner l’installation existante avant toute action sur l’historique.

1. Dans l’environnement GitHub `production`, conserver `SUPABASE_ACCESS_TOKEN` et `SUPABASE_DB_PASSWORD`. Vérifier avant la livraison que le responsable dispose d’un canal sécurisé pour configurer ensuite le rôle Edge et les secrets Supabase. Les identifiants du rôle Edge ne sont jamais transmis à GitHub Actions.
2. Lancer sur `main` le workflow **CI main et livraison Supabase** avec `livraison_brvm=schema` et `initialiser_production=false`. Le job vérifie la référence du projet et la tête de `main`, la migration initiale historique et le préflight. Il exige un plan à blanc limité à `20261207090000_brvm_admin.sql`, applique la migration, vérifie son enregistrement et utilise `verify-installed-readonly.sql` pour contrôler les ACL, la RLS, les propriétaires et les réglages `search_path`. Les deux tables initiales doivent être vides. Le rôle de connexion Edge demeure `NOLOGIN`.
3. Une fois le schéma validé, provisionner un mot de passe fort généré pour le rôle Edge et activer sa connexion via un canal qui ne le publie ni dans Git, ni sur la ligne de commande, ni dans les journaux. Stocker `SIRAX_BRVM_DATABASE_URL` dans les secrets Supabase, avec une URI `postgresql` vers le pooler de transactions du projet, port `6543`, compte `sirax_brvm_admin_edge.ntonjvdvgrmqbzlcrlqy`, base `postgres` et aucun paramètre d’URI. La fonction exige TLS avec vérification du certificat et exécute des requêtes paramétrées sans préparation. Régler `SIRAX_BRVM_PRODUCTION_REF` à `ntonjvdvgrmqbzlcrlqy`. Les clés Auth sont fournies par Supabase.
4. Relancer manuellement le même workflow avec `livraison_brvm=edge` et `initialiser_production=false`. Le job exige la migration enregistrée, des ACL conformes, le rôle Edge activé et la présence des deux noms de secrets. Il déploie uniquement `brvm-admin`, puis exige une nouvelle version `ACTIVE` avec vérification JWT, un inventaire inchangé pour les autres fonctions et le rejet des appels sans jeton ou avec un jeton invalide. Ces sondes ne prouvent pas la validité du secret de connexion ou du parcours MFA. Elles peuvent être arrêtées à la passerelle. La vérification authentifiée, la création de comptes et toute habilitation restent hors de cette livraison.

### Retour arrière envisagé

En cas d’échec, arrêter l’installation. Si l’accès BRVM doit être fermé, exécuter uniquement `disable-access.sql` après vérification de la référence. Il retire `EXECUTE` et coupe la connexion du rôle Edge. Rendre indisponible la seule fonction `brvm-admin` si elle a été déployée. Conserver les tables et le journal en lecture opérateur pour analyse. Le retour arrière ne touche à aucun compte, objet historique ou migration existante.

## Contrôles réalisés dans le socle candidat

- Le serveur valide le JWT via Supabase Auth, puis exige l’émetteur de recette, l’audience, le rôle Auth attendu, l’expiration, un UUID utilisateur, un UUID de session et `aal2`. Aucun rôle applicatif n’est lu dans le jeton. La requête SQL relit le registre actif et vérifie le compte confirmé, l’association de la session, sa date limite lorsqu’elle est définie et le facteur TOTP vérifié associé à cette session. Une indisponibilité de vérification refuse l’accès. [MFA Supabase](https://supabase.com/docs/guides/auth/auth-mfa) · [Sessions Supabase](https://supabase.com/docs/guides/auth/sessions)
- La RPC et les fonctions Auth restent dans le schéma privé. La fonction Edge vérifie l’identité avant l’appel de la RPC via le rôle SQL dédié. Le navigateur reçoit uniquement sa clé publiable de recette. L’Edge BRVM ne lit pas la clé `service_role`. La RPC d’exploitation reste réservée à l’opérateur SQL habilité. [Privilèges Auth sur Supabase hébergé](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7)
- Le navigateur peut demander l’attribution, la suspension ou la révocation d’un autre UUID uniquement avec une habilitation Super administrateur active. La version attendue empêche une écriture fondée sur un état dépassé. Une habilitation suspendue ne peut être ni révoquée ni réattribuée par l’API. Le rétablissement relève de l’opérateur. L’attribution du rôle Super administrateur exige un TOTP vérifié. Une révocation, suspension ou rétrogradation ordinaire doit laisser un autre super administrateur actif, confirmé et équipé d’un TOTP vérifié. Le registre invalide les sessions antérieures au dernier retrait d’accès, y compris après rétablissement.
- Les opérations de modification de rôle sont sérialisées et écrivent les versions avant/après et le motif dans le journal. Le rejet de l’écriture d’audit annule la mutation. Le rôle SQL d’administration peut ajouter et lire l’audit, sans le modifier, le supprimer ni le tronquer. La fonction Edge journalise séparément les refus d’autorisation, les conflits et les échecs de service ou d’audit avec un identifiant généré côté serveur, une action autorisée ou générique et un code. Les réponses POST exposent `X-Request-Id` aux origines autorisées pour le rapprochement. Les événements techniques ne contiennent ni jeton, ni code MFA, ni identité, ni corps de requête. Un échec d’écriture du journal transactionnel est signalé dans ce flux séparé. Contrôler en recette que la collecte des journaux Edge est active.
- Les quatre rôles sont disponibles. Dans la Phase 3A, l’accès au registre nominatif et au journal complet est réservé au Super administrateur. Les fonctions d’édition, d’approbation et de publication de révisions ne sont pas exposées. La règle de séparation des acteurs demeure spécifiée dans la note de conception et sera testée dans la Phase 3B si celle-ci est autorisée.

## Procédure opérateur

1. Obtenir la validation nominative de l’identité administrative dédiée, du répondant opérationnel et du second facteur. Faire inscrire et confirmer le compte de recette via Supabase Auth, puis faire vérifier un TOTP par son titulaire. L’opérateur rapproche, dans le projet autorisé, l’UUID Auth et l’UUID d’une session AAL2 associée à un facteur TOTP vérifié. Un e-mail ne confère aucun privilège.
2. Vérifier que les deux tables sont vides et que l’opérateur est bien celui autorisé par le dossier. En exploitation SQL, la commande privée `operate_membership` avec l’action `initialize` reçoit l’UUID, la session et la référence du ticket. Vérifier ensuite le rôle et l’événement d’audit. Le second appel est refusé. L’action n’existe pas côté Edge.
3. En cas de perte de contrôle, utiliser `emergency_suspend` depuis l’exploitation et consigner la référence de l’incident. Révoquer les sessions Auth de l’utilisateur par le processus Supabase approuvé, vérifier l’identité hors bande et suivre la procédure de remise à zéro du facteur si nécessaire. Le titulaire s’authentifie dans une nouvelle session et vérifie le nouveau TOTP. L’opérateur appelle `recover` avec cette session AAL2 créée après la suspension, puis vérifie que l’ancienne session reste refusée.
4. Conserver les références d’audit et la preuve de l’autorisation. Les identifiants de session ne sont pas inscrits dans le journal. Ne déposer ni mot de passe, ni secret TOTP, ni code de vérification ou de récupération dans Git ou dans les motifs d’audit.

## Vérifications réalisées localement

| Contrôle | Résultat local | Preuve encore attendue en recette Supabase |
|---|---|---|
| JWT, AAL2, origine et données entrantes | Tests Edge réussis avec vérificateur injecté. Émetteur incorrect, AAL1, métadonnées forgées, identité soumise et origine non autorisée sont refusés. | Jetons réels signés par le projet, montée AAL1 → AAL2 et refus de la passerelle ou de la fonction. |
| Compte client, session et facteur | PostgreSQL éphémère · refus sans habilitation, sur session d’un autre compte, session expirée, AAL1 ou facteur retiré. | Vérifier les mêmes cas avec les tables Auth et le cycle de vie réel de Supabase. |
| Attribution, révocation et conflits | PostgreSQL éphémère · l’éditeur accède au socle et ne peut gérer les droits ni lire le journal. Auto-attribution, version obsolète et réattribution ou révocation ordinaire d’un compte suspendu refusées. L’attribution Super administrateur exige un facteur vérifié. Le même identifiant de session est refusé après révocation. | Rejouer avec JWT de recette encore valide et personnes de test autorisées. |
| Initialisation et récupération | PostgreSQL éphémère · registre vide au départ, initialisation unique, route Edge indisponible pour l’opération privée, suspension puis réactivation sur nouvelle session, refus de l’ancienne. | Jouer la procédure avec MFA et comptes dédiés, après autorisation nominative. |
| Audit | PostgreSQL éphémère · cinq événements vérifiés pour le scénario initial, opérations `UPDATE`, `DELETE` et `TRUNCATE` refusées au rôle technique. Un échec d’insertion d’audit annule l’attribution. Les tests Edge contrôlent le code et l’identifiant de corrélation du refus MFA et de l’échec d’audit, avec des événements limités aux champs prévus. | Vérification des privilèges, des journaux Edge et d’une transaction de recette avec des données synthétiques. |
| Frontière Auth | PostgreSQL éphémère · préflight exécuté, lecture directe Auth refusée au rôle BRVM, résultats booléens accessibles par les fonctions privées et accès à celles-ci refusé aux rôles navigateur. | Vérifier les privilèges du rôle de migration sur l’Auth gérée et les propriétaires et droits d’exécution effectifs après application. |
| Isolation SIRAX | PostgreSQL éphémère · les rôles BRVM et existants ne peuvent accéder aux objets métier de l’autre périmètre. Les deux scénarios SQL historiques, demandes publiques et portefeuille, passent avec le brouillon chargé. Les fonctions de collecte, de publication et de portefeuille sont absentes de l’API BRVM. | Contrôler les privilèges REST/RPC sur le projet hébergé et vérifier à nouveau les deux comptes clients de recette. |
| Navigation FR/EN | Le navigateur affiche la connexion FR et EN lors d’un accès direct à la rubrique des rôles sans session. La navigation administrative reste masquée. Vérification faite sans fournir d’identifiants. | Tester la navigation des comptes habilités et l’enrôlement TOTP avec les comptes autorisés. |

Commandes reproductibles depuis le dépôt.

```powershell
npm.cmd test
npm.cmd run build
deno check --node-modules-dir=none --no-lock supabase/functions/brvm-admin/index.ts
deno test --cached-only --no-lock --allow-env supabase/brvm-phase-3a/tests/Edge.deno.ts supabase/tests/public-edge.deno.ts
node supabase/brvm-phase-3a/tests/postgres.mjs
bash supabase/brvm-phase-3a/tests/workflow.sh
```

Le test PostgreSQL utilise PGlite 0.3.14 sous `.preview/brvm-postgres`, hors des dépendances de l’application. Il reconstruit un schéma Auth minimal en mémoire. Ce test valide les instructions SQL et leurs interactions dans PostgreSQL. Il ne démontre pas que l’opérateur Supabase hébergé dispose des droits requis sur le schéma Auth ni que le projet de recette représente les sessions et facteurs de manière identique.

La recette navigateur se lance avec `node scripts/admin-preview.mjs --secure` après configuration de `SIRAX_ADMIN_STAGING_REF` et de `SIRAX_ADMIN_PUBLISHABLE_KEY`. Elle écoute sur `127.0.0.1:4181` par défaut. Côté Edge de recette, configurer la même référence, `SIRAX_BRVM_DATABASE_URL` pour son propre rôle dédié et `SIRAX_ADMIN_ORIGINS` pour ses origines approuvées. L’adaptateur ignore ces origines en Production. La session navigateur reste en mémoire.

**État de livraison.** Candidats locaux uniquement. Aucun objet Supabase hébergé ni compte créé. Aucun déploiement ni Phase 3B. Les listes sont limitées aux 50 entrées les plus récentes. En recette, vérifier aussi le comportement réel des politiques de durée et d’inactivité Supabase. La suppression d’une session ou de son facteur est contrôlée directement. La présence d’une ligne de session avec un jeton encore valide ne démontre pas, à elle seule, l’application immédiate d’une limite de durée ou d’inactivité du projet.
