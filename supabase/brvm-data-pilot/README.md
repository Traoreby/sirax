# Pilote de données BRVM

## Périmètre et conditions

Le pilote traite un lot structuré par séance. Il contient le cours de clôture de Sonatel (SNTS) en XOF et la valeur du BRVM Composite en points, avec les variations et le volume SNTS lorsqu’ils sont fournis. Le fichier SQL ne contient aucune licence, aucun prix et aucun jeu de démonstration. Le jeu synthétique du test PostgreSQL reste en mémoire.

Obtenir un accord écrit couvrant les deux séries, les dates de séances, le stockage de la saisie structurée et l’affichage dans l’espace authentifié. Saisir la référence du contrat, la fenêtre de validité et les dates de séances autorisées dans **Administration BRVM → Données de marché**. Les dates et heures de saisie sont en UTC. Vérifier avant activation que la conservation des versions et du journal est compatible avec le contrat, y compris après expiration. Ce candidat masque immédiatement les publications non autorisées mais ne purge pas les données stockées. Une exigence contractuelle de purge ou une restriction supplémentaire impose un traitement dédié avant mise en service.

## Installation en recette

- Utiliser un projet isolé avec les objets Phase 3A déjà installés, puis appliquer explicitement `001_closing_pilot.sql` dans une transaction avec le rôle de migration. Le fichier reste hors de `supabase/migrations`, que le workflow historique peut appliquer lors d’un push.
- Préparer trois comptes habilités différents, chacun avec un facteur TOTP vérifié et une session AAL2. Utiliser par exemple un éditeur pour importer, un validateur pour contrôler le bulletin et approuver et un administrateur BRVM pour publier. Le Super Administrateur enregistre le droit et peut consulter le journal. Les trois décisions restent séparées même si un compte possède les droits de plusieurs actions.
- Comparer les données saisies au bulletin officiel avant approbation. Une valeur différente sur une séance existante crée une nouvelle révision et apparaît dans la liste des contradictions. Vérifier les jours de séance, les unités et les variations inhabituelles à partir du document officiel. Un rejeu de la même saisie est sans effet.
- Contrôler la clôture datée sur le **Marché BRVM** et dans **Informations boursières** sur la fiche Sonatel. Les classements globaux restent indisponibles en couverture pilote. Vérifier ensuite le retrait explicite et la révocation d’une autorisation. Le service peut alors afficher la clôture précédente encore autorisée, avec sa propre date, ou un état indisponible.
- En cas d’arrêt, révoquer le droit concerné ou retirer la publication via le pilote. Pour arrêter toutes les lectures et commandes sans perdre l’audit, retirer en recette le droit EXECUTE des deux RPC dédiées. Toute restauration suit une nouvelle vérification des droits et une décision tracée.

## Contrats et prochaines étapes

Les deux RPC suivent le contrôle d’accès du projet Supabase authentifié. Les mutations relisent l’habilitation et la session TOTP AAL2 de la Phase 3A sous le verrou des habilitations. Les données privées et les brouillons ne sont pas exposés directement. Le journal du pilote est distinct du journal des habilitations et chaque mutation exige son événement d’audit dans la même transaction. La lecture client utilise la publication active et les droits courants. Les références de contrats restent réservées au stockage interne.

La saisie manuelle conserve l’URL officielle, l’empreinte des champs normalisés, les dates de séance et de collecte et la version publiée. Elle ne conserve pas un exemplaire du bulletin original. Les historiques complets, ajustements de fractionnement, dividendes, autres opérations sur titres, résultats financiers et documents versionnés relèvent des lots suivants. Le temps réel et l’import automatique nécessitent également un contrat et un format fournisseur confirmés. Le jour venu, faire passer le nouvel adaptateur par les mêmes contrôles de droits, de normalisation et de validation. La valorisation des portefeuilles dépend de l’autorisation d’usage dérivé et de ses propres règles de calcul.

## Vérification locale

Exécuter `npm test`, `npm run build` et `node supabase/brvm-data-pilot/tests/postgres.mjs`. Le test SQL utilise le même PostgreSQL embarqué que le test Phase 3A et accepte le chemin du module PGlite en argument. Vérifier aussi la Phase 3A avec `node supabase/brvm-phase-3a/tests/postgres.mjs`. Les scénarios SQL locaux simulent des sujets Auth et des sessions. La recette hébergée doit encore vérifier les vrais JWT, les sessions MFA, les permissions effectives, les deux langues et les deux écrans du portefeuille.
