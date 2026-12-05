# Recette e-mail et portefeuille SIRAX

## Réglages du projet de recette

Utiliser un projet Supabase distinct de Production. Dans Auth, activer la confirmation e-mail, fixer la longueur minimale à 12 caractères et vérifier les modèles de confirmation et de réinitialisation. Les liens doivent utiliser `{{ .ConfirmationURL }}`. Vérifier que le SMTP accepte la boîte dédiée et, si utilisés, ses alias. Éviter le suivi automatique des clics sur les liens à usage unique.

Définir la Site URL sur `http://127.0.0.1:4173` et ajouter ces URL exactes à la liste des redirections autorisées.

| Usage | FR | EN |
| --- | --- | --- |
| Confirmation | `http://127.0.0.1:4173/fr/inscription/` | `http://127.0.0.1:4173/en/sign-up/` |
| Récupération | `http://127.0.0.1:4173/fr/connexion/` | `http://127.0.0.1:4173/en/sign-in/` |

Configurer `SIRAX_SITE_URL`, `SIRAX_SUPABASE_URL` et `SIRAX_SUPABASE_PUBLISHABLE_KEY` dans le terminal de recette, puis lancer le build et le serveur local.

```powershell
$env:SIRAX_SITE_URL = 'http://127.0.0.1:4173'
$env:PORT = '4173'
npm run build
npm run start
```

Pour la vérification du portefeuille local, arrêter le serveur statique et lancer le serveur de recette à sa place avec `node .preview/recette-wallet.mjs` depuis le même terminal. Il utilise Deno et PGlite dans l’espace local ignoré. Le frontend contacte le projet de recette pour Auth, et le serveur local relaie uniquement les appels du portefeuille à la fonction exécutée sur ce poste. Les données synthétiques locales sont recréées à chaque démarrage.

## Scénarios et preuves attendues

1. Inscrire un nouveau compte dans chaque langue. Relever l’heure de réception et le chemin final de la redirection, sans copier le lien. Vérifier ensuite la confirmation et la connexion par mot de passe dans une nouvelle session.
2. Créer dans le projet de recette un compte témoin à l’aide du parcours OTP Supabase, puis ouvrir une première session. Noter un identifiant de compte masqué et l’état du portefeuille synthétique local. Demander une réinitialisation depuis SIRAX, définir un premier mot de passe puis se reconnecter. Vérifier que le même compte retrouve le même capital et le même historique, y compris après actualisation. Une seconde identité ne doit pas accéder au portefeuille témoin.
3. Ouvrir un lien consommé dans une session vierge. Pour la variante expirée, attendre la durée du projet ou utiliser une durée courte uniquement en recette, puis rétablir le réglage initial. Vérifier le message dans chaque langue, l’absence de nouvelle session et la possibilité de demander un nouveau lien.
4. Vérifier que la tentative de recréer un compte avec la même adresse conserve l’identité et les données du compte existant. Vérifier aussi qu’une déconnexion redirige vers la connexion lors d’un nouvel accès direct au portefeuille.

Pour la preuve côté navigateur, consigner le parcours et le résultat observé. Pour la preuve côté données, comparer l’identifiant masqué, le solde et les références synthétiques avant et après la récupération. Les journaux et les captures ne doivent contenir ni adresse e-mail, ni jeton, ni lien à usage unique.

## Contrôles locaux distincts

`npm test` couvre notamment les routes de retour, la validation et le rendu bilingue des formulaires. `npm run build` vérifie le typage et la génération des pages. Le contrôle SQL de `supabase/checks/virtual-wallet-integration.sql` vérifie le capital, les opérations, l’idempotence, la pagination et les permissions sur une base locale isolée. Un scénario local avec jetons de test couvre la fonction Edge et PostgreSQL, indépendamment de la livraison SMTP et de Supabase Auth hébergé.

## Résultats du contrôle local

| Vérification | Résultat observé |
| --- | --- |
| Tests automatisés | 19 réussis |
| Build | 54 pages générées |
| Chrome avec réponses Auth de test | Connexion, confirmation, récupération, lien expiré, session après actualisation et retour vers le portefeuille ou la demande de transfert vérifiés |
| Visibilité du mot de passe | Bouton œil utilisable au clavier, deux champs indépendants à l’inscription |
| Mise en page | Contrôlée sur ordinateur, tablette et mobile, avec captures de l’accueil et de la connexion |
| Fonction Edge et PostgreSQL locaux | Jeton invalide refusé, isolation entre les deux utilisateurs témoins et portefeuille identique après renouvellement de session |
| Projet Supabase de recette et réception réelle | En attente de création du projet et de vérification des réglages Auth et SMTP |
