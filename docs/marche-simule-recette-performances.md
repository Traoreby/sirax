# SIRAX · Validation des performances du Marché simulé

La livraison passe par `Traoreby/sirax` sur `main`, puis par le workflow existant vers `sirax-psi.vercel.app` et Supabase `ntonjvdvgrmqbzlcrlqy`. Les tests fonctionnels et de sécurité utilisent le banc natif local avec des comptes de test. Les seules mesures hébergées prévues concernent la version livrée sur le site existant, avec un compte existant autorisé et des parcours de lecture. Les budgets de performance restent ouverts jusqu’à cette mesure.

## État de la validation au 15 décembre 2026

La recherche Vercel par domaine `sirax-psi.vercel.app` renvoie le déploiement `dpl_GaPCemeWCppo2JodTjwbqNxb5B8N`, `READY` en Production, au commit `149727979fa6a1d8ece2257fb34f4d688f0f8866`. La lecture directe du marqueur HTTP a expiré depuis le terminal. Le projet Vercel SIRAX ne liste aucun déploiement Preview. Sur les comptes Supabase consultés, aucun projet actif identifié comme recette SIRAX n’est disponible. Le projet SIRAX Production `ntonjvdvgrmqbzlcrlqy` est en région `ap-northeast-1`. Il liste `brvm-simulation` v13 comme active.

La stabilisation du CLS, la ventilation détaillée de l’API et l’ouverture du marché sur la première réponse serveur vérifiée sont dans le candidat local. Le marqueur de build, la référence Auth réellement appelée et l’identifiant de version Edge doivent être relevés à chaque série.

## Références disponibles

| Parcours | Audit antérieur | Local Phase 1.2 P50 / P95 / max | Cible P95 | Candidat hébergé |
| --- | --- | --- | --- | --- |
| Catalogue avec cotations à froid | 4–7,5 s | 4 405 / 5 151 / 5 509 ms | 2 000 ms | Non mesuré |
| Catalogue avec cotations à chaud | — | 2 897 / 3 310 / 7 148 ms | — | Non mesuré |
| Positions vers catalogue | 7,2 s, un essai | 1 967 / 2 242 / 2 355 ms | 500 ms | Non mesuré |
| Fiche depuis le catalogue | 80–650 ms | 65 / 77 / 84 ms | 500 ms | Non mesuré |
| Fiche vers catalogue | — | 66 / 81 / 82 ms | 500 ms | Non mesuré |
| Ouverture du ticket | 80–660 ms | 22 / 38 / 39 ms | 500 ms | Non mesuré |
| API principale ES256, appel direct | 5,70 s de moyenne | 29 / 31 / 39 ms | 1 500 ms | Non mesuré |
| LCP à froid | — | 160 / 220 / 224 ms | — | Non mesuré |
| CLS à froid | 0,50–0,65 | 0 / 0,0014 / 0,0014 | 0,10 | Non mesuré |
| CLS à chaud | — | 0,0014 / 0,0059 / 0,0104 | 0,10 | Non mesuré |
| INP de laboratoire | — | 40 / 48 / 56 ms | — | Non mesuré |

Le banc local comporte 24 essais Chromium, quatre par profil FR/EN et 1440/768/390 px. Les chiffres de l’API directe proviennent de 20 appels. Les références d’audit et les résultats locaux relèvent de conditions différentes.

### Ouverture du marché sur la première réponse vérifiée

Cinq essais desktop complets sur le nouveau candidat, quatre FR et un EN, comparés aux cinq profils correspondants du banc précédent. Le P95 est le maximum de ces petits échantillons.

| Parcours | Avant, P50 / P95 | Candidat, P50 / P95 |
| --- | --- | --- |
| Catalogue à froid | 4 590 / 4 802 ms | 337 / 370 ms |
| Catalogue à chaud | 3 046 / 3 310 ms | 328 / 414 ms |
| Retour depuis Positions | 1 973 / 2 215 ms | 208 / 662 ms |

Les cinq ouvertures du candidat passent par l’API du marché sans appel navigateur à `/auth/v1/user`. Le CLS maximal vaut 0,0014 à froid et à chaud sur cette série. Un essai isolé de la première série interrompue a mesuré 710 ms à froid et 524 ms depuis Positions. La série comparative a été arrêtée pendant la navigation EN, lorsque le banc a perdu le lien avant le clic. Les valeurs donnent une tendance locale, avec un retour Positions encore au-dessus de 500 ms sur certains essais.

La relance fonctionnelle indépendante a réussi en FR et EN sur les trois largeurs. Elle couvre la navigation, le filtre restauré, le ticket, les achats et ventes, l’historique, le portefeuille, la perte réseau et la reprise. La lecture directe du marché avec une session AAL1 pour un compte TOTP vérifié est refusée, puis acceptée en AAL2. La lecture du marché et des ordres échoue dès la requête suivant la révocation du compte témoin.

| Profil local | Catalogue froid / chaud, P50 | LCP froid, P50 | CLS max froid / chaud | INP max |
| --- | --- | --- | --- | --- |
| 1440 FR | 4 410 / 2 921 ms | 168 ms | 0,0014 / 0,0014 | 48 ms |
| 1440 EN | 4 452 / 2 900 ms | 184 ms | 0,0014 / 0,0104 | 56 ms |
| 768 FR | 4 405 / 2 886 ms | 160 ms | 0 / 0 | 48 ms |
| 768 EN | 4 538 / 2 897 ms | 164 ms | 0 / 0 | 48 ms |
| 390 FR | 2 194 / 1 610 ms | 72 ms | 0 / 0,0035 | 48 ms |
| 390 EN | 2 293 / 1 489 ms | 84 ms | 0 / 0,0034 | 40 ms |

Avec ES256 en local, le P50/P95/max vaut 2,3/2,9/3,1 ms pour la vérification JWT, 6,6/7,6/7,8 ms pour le contrôle SQL de session et 14,1/17,3/17,7 ms pour la transaction SQL de lecture. Dans le navigateur, `/auth/v1/user` a pris 4 010/4 657/5 114 ms lors des 24 ouvertures à froid. La requête Edge a pris 52/75/103 ms dans ces mêmes ouvertures. La sonde HS256 locale de fiche attribue 1 572/1 707/1 791 ms à `getClaims()`, qui passe par l’endpoint utilisateur. Les tests natifs ont vérifié la révocation immédiate et les contrôles MFA/AAL2. La rotation effective de clés et l’équivalence de ces résultats dans une recette hébergée restent à vérifier.

## Exécution après livraison autorisée

1. Vérifier le SHA en ligne et l’identité des API sur le site officiel. Mesurer avec une session autorisée d’un compte existant dont le portefeuille contient déjà une position. Conserver la même origine réseau, la même version de Chromium et les mêmes réglages dans les comparaisons. Relever la région Supabase et le point de présence Vercel. Les scénarios qui révoquent une session, modifient un facteur MFA ou effectuent un ordre sont exécutés à part sur le banc local.
2. Faire 30 essais froids et 30 chauds par combinaison largeur/langue et par version comparée, soit 360 essais par version. Garder le compte connecté. Pour un essai froid, désactiver le cache HTTP navigateur et retirer uniquement l’instantané de marché local. Pour un essai chaud, réactiver le cache et amorcer la navigation avec un instantané valide. Documenter le cache des clés de signature séparément. Alterner les séries pour limiter les effets de l’heure et de la charge. Laisser les requêtes de chaque scénario se terminer avant de démarrer l’essai suivant.
3. Mesurer le chargement de l’espace personnel jusqu’au tableau de bord prêt, puis le marché jusqu’aux premières lignes et à l’apparition des cotations horodatées. Chronométrer le clic depuis Positions, l’ouverture de la fiche SNTS, son retour au catalogue et l’ouverture du ticket sans soumettre d’ordre. Relever séparément le premier affichage en cache et la confirmation du serveur. Vérifier l’horodatage des cotations, le maintien du filtre et le comportement en reprise réseau.
4. Capturer avec Chromium DevTools les timings document, Auth et Edge, les réponses HTTP, l’initiateur, les étapes DNS/TLS lorsqu’elles sont accessibles, ainsi que LCP, CLS, les nœuds déplacés et l’INP de laboratoire. Définir les mêmes interactions pour toutes les répétitions. Sur desktop, vérifier en particulier les liens déplacés lors de l’hydratation du menu. Rapporter par profil et scénario le nombre d’essais valides, les erreurs, P50, P95 et max. Utiliser le rang plafond du percentile. Avec 30 échantillons, le P95 est le 29e résultat trié.

## Ventilation et preuves de sécurité

Sur le candidat, corréler la requête au navigateur avec `Server-Timing` lorsqu’il est disponible, ou avec des logs Edge horodatés et corrélés. Distinguer `/auth/v1/user` du navigateur, vérification d’identité et des claims dans l’Edge Function, contrôle SQL de session active, acquisition PostgreSQL, requêtes métier, sérialisation et affichage. Rapporter la durée totale HTTP et la durée mesurée dans Edge séparément. La vérification du code source de référence montre un `getUser()` suivi de `getClaims()` côté Edge. À l’échelle du navigateur, une nouvelle page peut aussi relancer la vérification de session avant d’afficher l’instantané.

La comparaison HS256/ES256 reste locale. En hébergement, relever uniquement l’algorithme et le `kid` du jeton déjà émis, sans enregistrer le jeton. Sur le banc local, répéter les tests de session expirée ou révoquée, d’accès AAL1/AAL2 avec TOTP, de droits et d’isolation entre comptes témoins. Le test de révocation doit vérifier le refus du jeton déjà émis lors de la requête suivante sur le marché et sur une lecture privée. Utiliser le second client pour contrôler qu’une référence de portefeuille ou d’ordre extérieure à son compte ne lui donne accès à aucune donnée. [Supabase · Vérification des claims](https://supabase.com/docs/reference/javascript/auth-getclaims) · [Supabase · Clés de signature et rotation](https://supabase.com/docs/guides/auth/signing-keys)

Exporter une trace assainie par série et joindre au tableau les erreurs et échantillons exclus avec leur raison. Retirer les en-têtes `Authorization`, cookies, clés d’API, corps de requête Auth, identifiants de comptes et réponses privées de tout fichier partageable. Le code et les journaux de mesure doivent conserver uniquement les routes utiles et les timings. Une clé publique visible dans JWKS ne prouve pas l’algorithme actif d’un jeton utilisateur.

## Effets du prochain push sur `main`

Le workflow existant lance le précontrôle et le build, puis vérifie les migrations distantes. Il applique les migrations admissibles si le plan distant en contient. Le candidat de performance ne change aucun fichier de migration. Le job suivant vérifie les quatre connexions PostgreSQL, synchronise les secrets Edge et déploie les fonctions du circuit ordinaire. Le contrôle du backend appelle le worker, puis le job de publication vérifie ou configure le Cron et promeut le build Vercel après vérification. Le worker et le Cron peuvent actualiser l’état du simulateur. Ces opérations font partie de la livraison déclenchée par le push du propriétaire. La configuration des clés JWT reste hors du workflow.

Le contrôle SQL en lecture seule sur `ntonjvdvgrmqbzlcrlqy` a retrouvé les treize versions du dépôt dans l’historique distant. Les quinze tables de `sirax_brvm_simulation` ont RLS et `FORCE RLS` actifs. `active_session(uuid,uuid,text)` possède un `search_path` fixé à `pg_catalog`. Son exécution est autorisée au rôle passerelle et refusée à `anon`, `authenticated` et `service_role`. Un seul job Cron correspondant est actif et l’entrée Vault existe. Sa valeur n’a pas été lue. Le plan calculé par la CLI lors du push reste le contrôle de livraison.

Le circuit ordinaire cible `brvm-simulation`, `brvm-simulation-tick`, `process-notifications`, `submit-inquiry`, `transfer-requests` et `virtual-wallet`. Le circuit manuel `brvm-admin` reste séparé. Une signature valide, une session active et les contrôles MFA sont requis pour obtenir le premier instantané du marché. Le cache d’affichage ne décide jamais d’un accès.
