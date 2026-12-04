# SIRAX — Phase 10 · Cadrage de l’Espace client

Projet SIRAX · 4 décembre 2026 · Proposition à valider

Audit réalisé sur le commit `50935ecd59008099864cd11062b567334f87efa8` de `main`.

## 1. Base existante et éléments réutilisables

| Constat vérifié | Conséquence pour l’Espace client |
| --- | --- |
| Le site React et TypeScript génère ses pages publiques FR et EN avec esbuild. Supabase est initialisé sur les pages qui utilisent les services publics connectés. | Réutiliser les traductions, les composants de formulaire, les styles et les contrats du cœur métier. Prévoir une entrée privée distincte sur le même domaine Vercel. |
| Supabase Auth gère la connexion par e-mail, la confirmation et la déconnexion locale. Le brouillon du simulateur reste dans l’onglet. | Réutiliser le même compte Supabase et conserver le brouillon pendant le retour depuis la connexion. Valider le mode de session et son partage entre les deux espaces en Phase 11. |
| Deux migrations sont appliquées. Les quatre tables de `sirax_private` ont la RLS activée et forcée. | Garder les données métier privées. Étendre uniquement les permissions nécessaires au portail. |
| Les trois Edge Functions `submit-inquiry`, `transfer-requests` et `process-notifications` sont actives. L’API de transfert vérifie le JWT, rattache la demande à l’utilisateur et lit un dossier par référence. | Réutiliser la soumission et la propriété des transferts. Prévoir une liste paginée et une vue de suivi. Une fonction active atteste son déploiement. La livraison d’e-mails est un contrôle distinct. |
| Les consultations et contacts publics sont enregistrés sans identifiant Auth. La table `notification_logs` suit des tentatives d’expédition. | Lier les futures consultations privées au compte dès leur création. Créer une boîte de notifications client distincte du journal d’expédition. |
| Aucun bucket Supabase Storage n’apparaît dans le catalogue du projet de production. Aucun écran privé, profil client ou flux documentaire n’est présent dans le dépôt. | Concevoir les profils, la gestion documentaire et les opérations d’équipe avant le développement. |

L’audit de production a consulté le catalogue des tables, politiques, buckets, migrations et fonctions, sans accéder aux dossiers clients. Les dépendances d’ouverture restent la validation Auth en conditions réelles, la capacité d’envoi aux clients publics et l’existence d’un canal opérationnel et audité pour les agents SIRAX.

## 2. Navigation et contrat fonctionnel proposé

Préfixes proposés `/fr/espace-client/` et `/en/client-area/`. Une navigation latérale sur ordinateur et une navigation repliable sur mobile donnent accès aux mêmes rubriques. Les compteurs du tableau de bord proviennent des données autorisées du compte. Les pages prévoient chargement, état vide, erreur, session expirée et confirmation des actions sensibles.

| Rubrique | Chemins FR et EN après le préfixe | Actions et critères fonctionnels |
| --- | --- | --- |
| Tableau de bord | racine | Afficher le nom disponible, le compte des demandes ouvertes et clôturées, les notifications récentes et l’activité. Les dossiers filtrés par propriétaire alimentent à la fois les compteurs et les listes. |
| Mon profil | `profil` · `profile` | Lire le profil et mettre à jour nom, prénom, téléphone de contact et pays. Afficher l’adresse postale si un service en justifie la collecte. L’e-mail de connexion est affiché depuis Auth et sa modification suit le mécanisme de vérification Supabase. |
| Mes services | `services` · `services` | Reprendre le catalogue public et sa disponibilité pour la BRVM, le patrimoine, le financement, le conseil, les stablecoins et les transferts. Chaque service indique son action réelle et son état de disponibilité. |
| Mes demandes | `demandes` · `requests` | Lister et filtrer les dossiers, ouvrir un détail par référence, consulter le type, la date, le statut, les événements visibles et les documents associés. Le contact public demeure un canal d’assistance tant qu’aucun rattachement vérifié n’est prévu. |
| Mes transferts | `transferts` · `transfers` | Réutiliser le simulateur public et la soumission authentifiée, puis suivre la demande et répondre à une demande de complément. L’acceptation ou la clôture qualifie le dossier d’examen. Une future mention d’exécution exigerait une preuve opérationnelle et un périmètre approuvé. |
| Mes consultations | `consultations` · `consultations` | Déposer une demande liée au compte et suivre ses échanges et statuts. Une date et une heure confirmées sont affichées uniquement après saisie de l’équipe. Afficher le fuseau, conserver l’instant en UTC. |
| Mes documents | `documents` · `documents` | Déposer, classer, lier à un dossier détenu, consulter l’état de vérification, télécharger ou demander un retrait selon les règles applicables. Afficher seulement les actions disponibles. |
| Notifications | `notifications` · `notifications` | Lister les annonces privées, afficher la date et l’état de lecture, marquer ses propres notifications comme lues et ouvrir leur destination après contrôle d’accès. |
| Historique | `historique` · `activity` | Afficher les événements visibles réellement enregistrés. Les journaux d’audit d’équipe restent réservés aux rôles habilités. |
| Assistance | `assistance` · `support` | Demande d’assistance générale ou liée à un dossier détenu. Afficher la référence après enregistrement. La consultation des réponses dans le portail est une décision de lancement à valider. Une boîte de support peut être utilisée sans messagerie intégrée. |
| Paramètres et sécurité | `parametres` · `settings` | Gérer la session et se déconnecter. Afficher une demande de suppression soumise à examen. Proposer une fermeture des autres sessions si le mécanisme existant est validé en recette. Le parcours par e-mail ne nécessite pas d’écran de mot de passe à ce stade. |

Les liens profonds par dossier ou document conservent la langue et ne révèlent que des références opaques. Les formulaires restent accessibles au clavier et la navigation est testée sur ordinateur, tablette et mobile. Le site public fournit ses liens vers les sections privées au moment de leur ouverture.

## 3. Parcours et comportements

1. **Accéder à une page privée.** Rediriger vers la connexion localisée en conservant uniquement un chemin privé interne autorisé. Après confirmation et validation de la session, revenir à la page demandée. Les autres destinations reviennent au tableau de bord. En cas de lien expiré, proposer un nouvel envoi. Après déconnexion ou expiration, effacer les données privées de l’interface et écarter les réponses déjà en transit.
2. **Déposer une demande.** Vérifier l’identité et les données côté serveur. Enregistrer la demande et son premier événement ensemble. Utiliser une clé d’idempotence afin qu’un double clic ou un nouvel essai après interruption renvoie la même référence. Le formulaire de transfert enregistre un dossier pour examen humain.
3. **Répondre à une demande de complément.** L’équipe publie un message visible distinct de ses notes internes. Le client peut apporter les éléments demandés. Seule une action autorisée de l’équipe peut faire évoluer le statut. En cas d’annulation demandée par le client, enregistrer l’intention puis appliquer la règle d’éligibilité côté serveur.
4. **Déposer un document.** Créer un dépôt réservé au propriétaire, vérifier le fichier puis publier son état. Un fichier rejeté explique le motif sans exposer les détails techniques. Un document en cours de contrôle n’est pas téléchargeable. Pour une pièce associée à un dossier ou sous obligation de conservation, proposer une demande de retrait selon la politique approuvée.
5. **Gérer les erreurs.** Une session absente ou expirée demande une reconnexion. Un dossier inexistant ou détenu par un autre compte retourne la même réponse. Les formulaires conservent les informations non sensibles en mémoire lors d’une erreur récupérable. Les fichiers et données privées ne sont jamais conservés dans le brouillon public. Un service indisponible propose une reprise sans annoncer une soumission réussie.

## 4. Statuts et événements

| Flux | Règle proposée |
| --- | --- |
| Demandes | **Reçue → En cours d’examen → Informations complémentaires requises → En cours d’examen** lorsque le traitement reprend. L’équipe peut accepter ou refuser depuis l’examen. Une demande acceptée peut être terminée. Une annulation autorisée est possible selon le type et l’étape, avec acteur, date et motif. Tout état final est figé pour le client. |
| Transferts existants | `pending_review` devient « Reçue » et `under_review` devient « En cours d’examen ». `closed` devient « Clôturée » pour les données historiques. Un dossier clôturé sans événement source conserve ce libellé neutre. |
| Consultations | La demande suit le flux commun. Le rendez-vous a une date confirmée distincte du statut de dossier. L’équipe enregistre les modifications d’horaire ou annulations. |
| Documents | **En attente → En cours de vérification → Vérifié ou Refusé**. Passer à « À renouveler » à partir d’une échéance ou d’une décision enregistrée. L’état de sécurité du fichier, tel que quarantaine ou analyse réussie, reste distinct de la vérification métier. |
| Événements | Statut, horodatage, acteur et raison exploitable sont enregistrés dans la même transaction que la modification. Les événements lisibles par le client sont filtrés. Les notifications sont créées une seule fois par événement et destinataire. |

Le volume d’activité distingue les dossiers ouverts des dossiers clôturés. Une éventuelle statistique « Terminées » ne compte que les dossiers dont l’état métier est effectivement « Terminée ».

## 5. Données et relations à instruire en Phase 11

| Entité logique | Données minimales et relations |
| --- | --- |
| Profil particulier | Clé liée à `auth.users.id`, données de contact, pays, langue, dates de mise à jour. E-mail Auth comme source de référence. Éviter des champs supplémentaires avant d’identifier leur usage. |
| Demandes et consultation | Conserver le transfert et sa clé existante. Ajouter une propriété Auth pour les consultations privées au moment de l’enregistrement. Les consultations publiques antérieures restent sans propriétaire portail jusqu’à une procédure de rattachement vérifiée et approuvée. |
| Vue unifiée des demandes | Projeter les dossiers existants derrière un contrat de lecture commun. Pour l’historique et les documents, privilégier une référence avec intégrité relationnelle. Une entité commune n’est justifiée que si elle est nécessaire pour les relations partagées. Préserver les références publiques historiques. |
| Historique et audit | Événement lié au dossier ou à la ressource, visibilité, type, horodatage et identifiant de l’acteur. Journal d’audit append-only pour les changements sensibles et accès documentaires autorisés. |
| Document et dossier | Identifiant, propriétaire, clé Storage opaque, catégorie, taille, type détecté, état de contrôle, état métier et informations de conservation. L’association ne peut réunir que des ressources appartenant au même client. |
| Notification personnelle | Destinataire, événement source, destination autorisée, date et `read_at`. Les livraisons d’e-mail restent liées au système opérationnel d’expédition. |
| Habilitation d’équipe | Adhésion et droits attribués côté serveur, avec périmètres de dossiers et de fonctions. Le modèle de particuliers peut ensuite accueillir un modèle d’organisation distinct si les comptes professionnels sont approuvés. |

Prévoir la pagination et les index adaptés à la propriété, à la chronologie et aux clés étrangères. La Phase 11 tranchera les structures physiques, les permissions par fonction et les scénarios de migration additive. Le lien existant du transfert à `auth.users` utilise `ON DELETE RESTRICT`. Une demande de suppression de compte doit donc suivre une procédure de conservation et de traitement des dépendances avant toute suppression Auth.

## 6. Autorisations et sécurité

| Action | Anonyme | Client particulier | Équipe habilitée |
| --- | --- | --- | --- |
| Lire une ressource privée | Refus | Ses ressources uniquement | Dossiers et champs autorisés par sa mission |
| Modifier le profil | Refus | Champs autorisés du compte, changements sensibles via Auth ou contrôle renforcé | Accès exceptionnel selon un droit explicite et audité |
| Déposer ou compléter une demande | Refus | Sur son compte et ses dossiers | Assistance selon son périmètre |
| Modifier un statut ou confirmer un rendez-vous | Refus | Refus | Action autorisée et journalisée |
| Déposer, lier ou télécharger un document | Refus | Ses documents, selon leur état | Droit documentaire et périmètre du dossier requis |
| Vérifier une pièce ou traiter un retrait | Refus | Demande de retrait si autorisée | Droit explicite, décision et accès audités |
| Lire ou marquer une notification | Refus | Boîte du compte uniquement | Visibilité opérationnelle limitée à ses habilitations |

- Protéger l’entrée privée avant affichage du contenu. Étudier en Phase 11 une garde Vercel côté serveur compatible avec la session Supabase et les redirections existantes. Appliquer systématiquement le contrôle côté API. Une garde React améliore l’expérience et ne dispense d’aucun contrôle serveur. Éviter la mise en cache publique des réponses privées et leur indexation.
- Dériver l’identité du JWT validé. Limiter les RPC et rôles SQL à leurs opérations. Le contexte existant `sirax.user_id` est défini par un rôle technique et reste un contexte interne, pas une identité indépendante prouvée par PostgreSQL. Les clés privilégiées demeurent côté serveur. Les droits d’équipe viennent de données contrôlées côté serveur.
- Pour les fichiers PDF, JPG et PNG, décider avant lancement des limites par fichier et par compte. Vérifier l’extension, la taille réelle, le type détecté et le contenu, puis soumettre le fichier à un contrôle antimalware en quarantaine. Libérer le téléchargement seulement après contrôle réussi. Fournir des URL signées de courte durée après vérification en serveur, sans jeton ni URL dans les journaux. Les liens déjà émis restent utilisables jusqu’à leur échéance et doivent donc avoir une durée courte. [Contrôle d’accès et stockage privé Supabase](https://supabase.com/docs/guides/storage/security/access-control)
- Définir la rétention par catégorie, les retraits, les cas de conservation obligatoire et la purge des fichiers et métadonnées avant l’ouverture. Les coordonnées, identifiants de pièces, noms d’objets sensibles et jetons restent hors télémétrie et des messages d’erreur. L’équipe SIRAX valide ces règles et le dispositif d’accès des agents.

## 7. Vérification et conditions d’ouverture

| Contrôle | Preuve attendue en recette avant ouverture |
| --- | --- |
| Auth et navigation | Deux comptes dédiés. Vérifier confirmation, récupération par e-mail, expiration, actualisation, déconnexion, liens profonds, impossibilité de retour externe et nettoyage des données à la fermeture de session. Vérifier un envoi Auth vers une adresse cliente autorisée par la configuration retenue. |
| Isolation des demandes | A crée un dossier puis B tente lecture, action et accès par référence directe. L’anonyme subit les mêmes vérifications d’accès. B ne peut ni rattacher une consultation publique par e-mail ni changer un statut. |
| Isolation documentaire | B tente de lier un document de A, de signer son URL et de télécharger par clé d’objet. Un fichier surdimensionné, corrompu ou à extension trompeuse est refusé. Un fichier en quarantaine et une URL expirée restent inutilisables. |
| Statuts et événements | Rejouer une soumission, une transition et une notification. Vérifier l’unicité, les refus de transition illégale, les compteurs et l’absence d’événements fictifs. |
| Équipe et exploitation | Compte agent sans droit sensible, droit accordé puis révoqué, contrôle des journaux et visibilité limitée au périmètre de travail. Tester le canal de traitement avant d’ouvrir les demandes et dépôts au public. |
| Site public et livraison | Régression FR et EN, simulateur anonyme, reprise du brouillon, formulaires publics, production sans écriture lors des tests. Exécuter l’analyse TypeScript, les tests et le build en local, puis valider la recette avant publication manuelle. |

## 8. Décisions soumises à validation

1. **Rattachement historique.** Réutiliser les transferts déjà rattachés au compte. Garder les anciens contacts et consultations publiques hors du portail, sauf procédure exceptionnelle avec preuve de propriété.
2. **Traitement par l’équipe.** Désigner les responsables, les périmètres de visibilité, le canal de traitement initial et les décisions pour lesquelles un contrôle renforcé est requis. L’interface d’administration fera l’objet d’un cadrage distinct.
3. **Documents.** Approuver les catégories effectivement nécessaires, tailles et quotas, durée des liens signés, service de contrôle des fichiers et règles de conservation, de refus et de retrait.
4. **Communication et services.** Valider les services réellement ouverts, les annulations autorisées, le canal de réponse de l’assistance et les horaires de consultation. Ouvrir la boîte de notifications privée avec les événements réels. La livraison par e-mail dépend du service d’expédition validé séparément.
5. **Accès et ouverture.** Valider le parcours Auth e-mail des clients externes, la stratégie de session, le dispositif de recette et l’arborescence FR/EN. Confirmer ensuite les responsabilités de recette et la date d’ouverture.

## 9. Responsabilités et séquence

Le développeur prépare les livrables locaux, les tests et les preuves. SIRAX constate les résultats, valide chaque étape, autorise les commits locaux et effectue lui-même les publications. Le pipeline actuel réagit aux push sur `main`. Toute livraison future doit en tenir compte dans la validation de publication.

La validation écrite de ce cadrage ouvre la Phase 11, consacrée au modèle et à l’architecture technique. Les maquettes, le développement frontend, le backend, l’intégration puis la recette de production suivent chacun leur propre validation. Cette Phase 10 livre un cadrage fonctionnel et un audit en lecture seule.
