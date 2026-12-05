# Portefeuille BRVM — Phase 2

Le même compte Supabase Auth ouvre `/fr/portefeuille/` ou `/en/portfolio/` depuis le bouton du portefeuille. La version précompilée contient uniquement l’enveloppe de la page. Après vérification de la session, l’interface charge le portefeuille. Les pages restent hors sitemap. Le contexte de transfert conserve sa propre destination après la connexion.

## Flux et sécurité

- La création enregistre un capital initial minimum de 100 000 XOF. Les apports sont des montants entiers positifs. PostgreSQL utilise `numeric` et l’API transporte les montants en chaînes décimales pour éviter une perte de précision. Les montants n’entraînent aucun mouvement de fonds.
- `virtual-wallet` supporte `read`, `create` et `deposit`. La lecture renvoie les 20 dernières écritures puis un curseur privé pour les écritures plus anciennes. L’utilisateur est identifié par la session vérifiée côté serveur. Le navigateur ne fournit aucun identifiant de propriétaire.
- La création est unique par compte. Les écritures sont sérialisées par verrouillage du portefeuille. Une clé réutilisée pour la même action et le même montant restitue le portefeuille sans ajouter une opération. Une clé réutilisée avec un autre contenu est refusée. L’interface garde la clé d’une tentative non confirmée dans l’onglet.
- Les tables sont dans `sirax_private`, avec RLS forcée, et le rôle technique ne peut modifier ni le capital initial ni l’historique. Le rôle technique peut définir son contexte de propriétaire interne. Seules les fonctions Edge côté serveur appellent les RPC privilégiées.

## Vérification locale

- Lancer `npm test`, `npm run build` et `deno check --node-modules-dir=manual supabase/functions/virtual-wallet/index.ts`.
- Appliquer les migrations uniquement sur un PostgreSQL de recette où les rôles Supabase et `auth.users` sont présents. Exécuter `supabase/checks/virtual-wallet-integration.sql` et `supabase/checks/public-services-integration.sql`. Les scénarios transactionnels annulent leurs données.
- Vérifier deux comptes de recette et les redirections Auth FR/EN. Configurer l’origine du frontend de recette dans `SIRAX_PUBLIC_ORIGINS` et employer les identifiants publiables d’un projet de recette pour ce test.

Les données de marché, les achats et ventes simulés, les positions et les rendements relèvent des phases suivantes. Avant leur développement, la piste des clôtures officielles BRVM reste soumise à la validation des droits de réutilisation, de l’historique, de la couverture et des conditions d’accès aux données.

## Tableau de bord et navigation

La page privée ouvre le tableau de bord en français ou en anglais. Le Marché BRVM dispose de sa propre page privée, `/fr/portefeuille/marche/` ou `/en/portfolio/market/`. Les autres rubriques utilisent les ancres du tableau de bord. L’accès se fait par la navigation latérale sur ordinateur, un volet sur tablette et une barre inférieure sur mobile. Le compte permet de changer de langue et de se déconnecter. Découvrir relie les contenus publics SIRAX.

Le solde, les apports et l’historique utilisent le service du portefeuille existant. La valeur totale porte la mention « Espèces uniquement » tant que le portefeuille est constitué de cash virtuel. Les cours, positions, gains, pertes et graphiques de valorisation ont des états d’indisponibilité. Ils seront raccordés après validation des données de marché, de la valorisation et des règles de calcul.

La page Marché utilise le contrat de lecture `MarketServices`. Elle affiche l’état d’indisponibilité tant qu’aucun service de cotations autorisé ne lui est fourni. Les classements utilisent la date de référence du bulletin, et la date d’un cours reste visible dans le catalogue. Aucune heure n’est ajoutée quand la source n’en fournit pas.
