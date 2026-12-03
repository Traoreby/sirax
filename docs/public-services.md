# SIRAX — Services publics Supabase

Le simulateur conserve son calcul local et reste accessible sans authentification. Les formulaires transmettent leur contenu aux fonctions Edge et affichent une référence uniquement après confirmation de PostgreSQL. Une demande de transfert est un dossier d’examen humain. La validation d’un taux ou la présence d’un devis ne déclenche aucun paiement.

## Déploiement et opérabilité

- La migration `20261203010000_public_request_services.sql` conserve les quatre tables, enrichit les demandes de transfert et ajoute quatre RPC réservées à `service_role`. Les fonctions SQL s’exécutent comme `sirax_public_api`, un rôle privé sans connexion ni contournement RLS. La liaison de l’utilisateur au dossier provient du JWT vérifié côté serveur. Les demandes et notifications sont créées dans une seule transaction, avec un identifiant réutilisé pour les reprises.
- `submit-inquiry` accepte les formulaires publics et limite le débit côté base. `transfer-requests` vérifie le JWT puis l’identité Supabase avant toute lecture ou écriture. `process-notifications` utilise un secret machine et envoie uniquement la catégorie et la référence à un destinataire interne.
- Pour Auth, régler la Site URL sur `https://sirax-psi.vercel.app/fr/connexion/`. Autoriser précisément les chemins `/fr/connexion/`, `/fr/inscription/`, `/en/sign-in/` et `/en/sign-up/` sur ce domaine. Le navigateur transmet la route de la langue et de l’action en cours. Pour une invitation depuis un service d’administration, fournir une route de connexion autorisée dans `redirectTo`. Une invitation sans redirection utilise la Site URL.
- Conserver `{{ .ConfirmationURL }}` dans les modèles de confirmation, de connexion et d’invitation pour utiliser la vérification Supabase. Un lien refusé peut être remplacé depuis le formulaire d’inscription ou de connexion. Le frontend accepte aussi la saisie d’un code si le modèle d’e-mail inclut `{{ .Token }}`. Le SMTP intégré impose des restrictions de destinataires et de débit. Un SMTP vérifié est nécessaire pour ouvrir le parcours à toutes les adresses du public.
- Pour activer les notifications sortantes, renseigner `SIRAX_NOTIFICATION_WORKER_TOKEN`, `SIRAX_RESEND_API_KEY`, `SIRAX_NOTIFICATION_FROM` et `SIRAX_NOTIFICATION_TO`, puis planifier un appel `POST` à la fonction. Le worker prend une notification par appel. Les notifications restent `pending` avant traitement. Une notification `sent` a été acceptée par le fournisseur. Les tentatives transitoires réutilisent la même clé d’idempotence et la reprise du bail est contrôlée par SQL. Aucun envoi n’a lieu au moment de la soumission.
- Le domaine de production est autorisé pour les appels du navigateur. Pour une recette, configurer son origine dans `SIRAX_PUBLIC_ORIGINS` et utiliser un projet et une clé publiable de recette adaptés à cette version du frontend.

## Vérifications

- `npm test` et `npm run build` vérifient le frontend et le simulateur.
- `deno test --allow-env --node-modules-dir=manual supabase/tests/public-edge.deno.ts` vérifie les réponses de garde des fonctions.
- `supabase/checks/public-services-integration.sql` vérifie les transactions, le rejeu, la lecture par le propriétaire, la RLS et les baux sur une base isolée après les migrations. Le script annule ses données de test.
