# Marché simulé SIRAX · Phase 1

Le moteur est indépendant du pilote de données officielles. Cette recette locale ne contacte aucun fournisseur, aucun compte client et aucun projet Supabase hébergé. Les scripts de recette ne sont pas intégrés au build public.

## Lancer la recette

- Paramètre préalable. Utiliser le module PGlite local déjà utilisé par la recette BRVM, situé sous `.preview/brvm-postgres/node_modules/@electric-sql/pglite/dist/index.js`. Si ce module se trouve ailleurs, indiquer son chemin local dans `SIRAX_SIMULATION_PGLITE`.
- Depuis la racine du dépôt, exécuter `node scripts/brvm-simulation/preview.mjs --accelerated`. Ouvrir `http://127.0.0.1:4192/fr/marche-simule/` et cliquer sur **Ouvrir une session de recette**. La version anglaise se trouve sous `/en/simulated-market/`.
- Sans `--accelerated`, l’ordonnanceur suit l’heure UTC. En accéléré, une étape intervient toutes les cinq secondes réelles. Après la clôture, l’étape suivante saute directement à l’ouverture suivante. Les cotations restent inchangées entre les étapes.
- `SIRAX_SIMULATION_PORT` permet de choisir un autre port. `SIRAX_SIMULATION_VOLATILITY_BPS` permet de choisir la volatilité de référence en points de base, par défaut 100. Les données et la configuration sont conservées sous `.preview/brvm-simulation/`, dans une base par port et mode. Pour expérimenter avec une autre volatilité, choisir un port libre. Le moteur refuse de changer les paramètres d’une série existante.
- L’accès repose sur une session de recette locale. Le serveur écoute exclusivement sur `127.0.0.1`. Les comptes Auth SIRAX et les routes de production ne sont pas utilisés.

## Données et limites

La commande installe uniquement le SQL candidat `001_local_market.sql` dans la base locale de simulation. Elle constitue 30 séances fictives au premier démarrage. Chaque créneau enregistre le cours et la quantité commune en une transaction avec l’horloge. Le volume de séance additionne ces quantités. Le graphique affiche les séances terminées et ne relie pas deux séances séparées par une lacune. Les rendements de période exigent une couverture complète.

Sonatel est le seul titre du catalogue versionné actuel. Le Composite simulé suit donc son rendement. BRVM 30, BRVM Prestige et la performance du portefeuille restent indisponibles. L’achat, la vente et la consommation de la liquidité restent inactifs dans la recette Phase 1.

## Vérifier

Exécuter `node scripts/brvm-simulation/verify.mjs`, `npm test` et `npm run build`. Le test PostgreSQL recrée une base temporaire, vérifie l’isolation SQL, les horloges, la clôture, la concurrence, la liquidité et le redémarrage. Pour une vérification manuelle, ouvrir deux sessions de recette indépendantes, comparer les cotations portant le même horodatage, ouvrir la fiche Sonatel et changer de langue.

## Phase 2 · Ordres virtuels

Lancer `node scripts/brvm-simulation/preview.mjs --orders --accelerated` depuis la racine. Le mode `--orders` choisit une autre base locale. Il y installe le schéma existant du portefeuille avec des identités Auth fictives, puis applique `002_virtual_orders.sql`. Chaque nouvelle session de recette reçoit un portefeuille XOF avec 100 000 XOF virtuels. Ouvrir deux navigateurs ou profils distincts pour comparer deux comptes. Une nouvelle session après un redémarrage reçoit un nouveau portefeuille de recette.

La recette utilise l’adresse et le port configurés pour le serveur local. Ouvrir la fiche SNTS via le catalogue pour placer un ordre. Les achats et ventes partagent la quantité disponible du créneau. Un ordre au marché utilise le cours du créneau courant et libère le reliquat non exécuté. Un ordre limité réserve les espèces ou les titres et attend un créneau admissible. La clôture annule tout reliquat. La commission de 0,20 % s’arrondit au XOF supérieur sur le montant cumulé exécuté. Le PRU inclut les frais d’achat.

Le journal espèces conserve un mouvement par exécution. La lecture historique du service de financement reste limitée à la création et aux apports pour conserver la compatibilité de son interface. L’historique des achats et ventes se consulte dans les ordres virtuels. Les fonctions qui reçoivent une identité appartiennent à une frontière serveur. La passerelle locale associe le cookie à un compte de recette et ignore tout identifiant utilisateur transmis dans une demande. Une éventuelle intégration au site authentifié devra réutiliser la validation de session Supabase avant d’appeler ces fonctions.

Exécuter `node scripts/brvm-simulation/verify-orders.mjs` pour la recette transactionnelle dans PostgreSQL embarqué. Pour vérifier la concurrence avec plusieurs connexions indépendantes, renseigner `SIRAX_PG_BIN` avec le dossier des exécutables d’une installation **native PostgreSQL 16+**, puis exécuter `node scripts/brvm-simulation/verify-orders-native.mjs`. Ce test initialise une instance temporaire sur un port de boucle locale. Avant toute écriture, il vérifie que la connexion pointe vers le répertoire créé pour le test.
