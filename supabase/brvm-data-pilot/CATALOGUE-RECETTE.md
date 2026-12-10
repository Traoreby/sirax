# Catalogue des sociétés BRVM en recette locale

Le lot du 9 décembre 2026 décrit 48 émetteurs, dont 12 au compartiment Prestige, 36 au Principal et deux suspendus. UNLC est inscrit et porte un état de séance « non coté ». Le lot contient des métadonnées et des liens de référence. Les droits sont à vérifier pour chaque usage avant tout affichage hors recette.

## Installation candidate

Sur une base isolée, appliquer le socle portefeuille et BRVM Phase 3A. Appliquer ensuite `002_issuer_catalogue.sql` et les candidats de simulation 001 à 005, puis `006_instrument_universe.sql`. Ce chemin n’est pas référencé par les migrations ou workflows automatiques. Le pilote des clôtures `001_closing_pilot.sql` continue de fonctionner indépendamment.

## Publication et activation

1. Dans **Administration BRVM → Sociétés**, un Super Administrateur enregistre une autorisation applicable au lot et son échéance.
2. Un éditeur importe `fixtures/catalogue-2026-12-09.json` comme brouillon. Un deuxième intervenant inspecte et approuve la révision. Un troisième la publie. Chacun utilise sa session AAL2.
3. Le Marché BRVM et les fiches lisent le catalogue publié. Les rapports, profils et cotations existants de Sonatel suivent leurs sources habituelles. Les données absentes sont signalées.
4. Dans **Marché simulé → Administration**, un Super Administrateur programme l’activation des titres admissibles pour la prochaine ouverture logique. Les prix proviennent du moteur simulé. Chaque nouveau périmètre crée une version du Composite. Les anciennes observations sont conservées.
5. Le retrait d’une publication, la révocation ou l’échéance des droits ferment sa lecture. Les nouveaux ordres sur les titres devenus inadmissibles sont bloqués. Les vérifications à l’exécution terminent les ordres en attente selon les règles du moteur. Une désactivation administrative explicite termine les ordres restants et libère leurs réservations dans la même transaction. Sonatel reste actif.

## Exécution des contrôles

Configurer `SIRAX_PG_BIN` vers le répertoire des binaires PostgreSQL natifs, et `SIRAX_AUTH_BIN` vers le binaire Supabase Auth natif pour les tests TOTP réels. `SIRAX_BROWSER_BIN` permet la recette navigateur. Avec Deno et les dépendances du projet installées, lancer `node scripts/brvm-simulation/verify-orders-native.mjs --integration`. Le script crée une base temporaire sur la boucle locale, utilise ses propres comptes et vérifie le dépôt de migrations. L’autorisation créée par le test est réservée à cette base.

## Fichiers de l’intégration

- **Catalogue et données** · `002_issuer_catalogue.sql`, `fixtures/catalogue-2026-12-09.json`, `src/core/market.ts` et `src/config/marketCompanies.ts`.
- **Interface officielle** · `src/admin/BrvmCatalogue.tsx`, `src/admin/BrvmSecureAdmin.tsx`, `src/web/companyRoute.ts`, `src/web/supabaseServices.ts`, `src/web/components/{companyPage,companyDocuments,marketPage,layout,transferRequest}.tsx` et `src/styles.css`.
- **Simulation** · `supabase/brvm-simulation/006_instrument_universe.sql`, `src/core/marketSimulation.ts`, `supabase/brvm-simulation/integration/{command,index,store,worker}.ts` et `src/web/components/simulation/{instruments,market,orders-ui,page,portfolio-ui}.tsx`.
- **Recette** · `tests/brvm-catalogue.test.mjs`, `scripts/build.mjs`, `scripts/brvm-simulation/{native-auth-recipe,verify-integration,verify-integration-browser}.mjs` et `supabase/brvm-simulation/README.md`.
