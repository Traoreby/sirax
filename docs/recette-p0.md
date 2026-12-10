# SIRAX · Suivi de la recette P0

Contrôle du 10 décembre 2026 sur le dépôt `2303d90`. Les scénarios locaux utilisent des données de test. Les vérifications de Production se limitent à la lecture.

| Contrôle | Preuve obtenue | Critère restant |
|---|---|---|
| Auth et MFA client | Suites Node et Edge réussies, y compris le retrait sélectif d’un facteur et le refus AAL1 pour un compte TOTP. | Inscription, e-mails, récupération, renouvellement et cycle MFA avec de vrais comptes sur un projet isolé. Le connecteur ne montre qu’un projet accessible, celui de Production. |
| BRVM 3A | `brvm-admin` active, un Super Administrateur actif et un événement d’initialisation en Production. PostgreSQL local valide l’isolation, l’audit et la suspension suivie d’une récupération. | Depuis le site officiel, un compte SADMIN ouvre le registre et l’audit, un compte ordinaire est refusé et une session expirée demande une reconnexion. Utiliser le compte de test et les facteurs de leur titulaire. |
| Continuité | La procédure opérateur BRVM existe. | Désigner un répondant de récupération. Vérifier dans le tableau de bord Supabase la dernière sauvegarde disponible et sa rétention. Rejouer la restauration sur une cible isolée autorisée, puis vérifier Auth, les migrations et les droits. |
| Demandes et e-mail interne | Les fonctions de soumission et d’expédition sont actives. Les tests SQL locaux vérifient l’enregistrement des demandes et de leurs notifications. Le journal Production est vide et `cron.job` est absent. | Confirmer le destinataire et le propriétaire du suivi, puis vérifier le fournisseur et le déclenchement planifié en recette. Une preuve d’envoi doit relier la référence du dossier, l’état `sent` et la réception dans la boîte de test. Une planification externe reste possible. |
| Confidentialité | Les textes du site sont identifiés comme provisoires dans le dépôt. | Obtenir la validation des textes et de la collecte avant son élargissement. |

## Exécution et preuves

1. Confirmer la référence du projet de recette et son origine avant d’exécuter [la recette Auth](recette-auth.md) et [la matrice MFA](mfa-recette.md). Enregistrer les résultats par langue avec des captures expurgées. Les mots de passe, liens, codes, QR et jetons restent hors du rapport.
2. Pour la recette d’administration, utiliser [le parcours de la Phase 3A](brvm-admin-phase-3a.md). Relever les états du registre et du journal, ainsi que le résultat de la connexion ordinaire et d’une session expirée. Les scénarios de suspension et de récupération utilisent des comptes de recette autorisés.
3. Pour la continuité, consigner le répondant, la date de la dernière sauvegarde et les résultats d’un exercice de restauration isolé. En cas de perte d’un facteur administratif, vérifier l’identité hors bande et utiliser la procédure opérateur existante. Le rétablissement exige une nouvelle session AAL2 avec un facteur TOTP vérifié. [Sauvegardes Supabase](https://supabase.com/docs/guides/platform/backups)
4. Pour le traitement des demandes, utiliser [le worker existant](public-services.md), avec un destinataire et des secrets de recette. Tester une demande synthétique, la référence affichée, la réception interne et un rejeu idempotent. Préserver l’examen humain du transfert.

## État côté client

Le portefeuille privé prend en charge la création, les apports en XOF virtuels, le solde et les mouvements d’espèces. Le catalogue Marché BRVM et la fiche Sonatel sont consultables après connexion. Le fournisseur de données `MarketServices` reste à raccorder. Les cotations, ordres, positions valorisées et rendements attendent le pilote des données autorisées. Le pilote reste conditionné à la validation de la Phase 3A et aux droits d’usage des sources. [Portefeuille BRVM](portefeuille-brvm.md)
