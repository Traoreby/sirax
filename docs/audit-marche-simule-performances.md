# SIRAX — Inventaire technique et audit de performance du Marché simulé

## A. État et périmètre

Référence Production `5a7fcaa389303d3206ecfe5f019209b5c8ee26c2`, configuration actuelle. Vérifications en lecture seule du site et des métriques Supabase. La base du moteur montre une dernière cotation au 18 décembre 2026, 14 h 55 UTC. Cette date décrit l'état des données consultées. Les transactions virtuelles de recette utilisent le PostgreSQL natif local existant.

| Fonction | État constaté |
|---|---|
| Catalogue | 48 identités, 46 actifs, 2 suspendus. Recherche alphabétique insensible aux accents et alias, filtres secteur et compartiment, 20 entrées par page, URL pour conserver la recherche. Tri alphabétique, aucun tri interactif par cours ou volume. |
| Fiches | Quatre onglets distincts, cotations OHLC, statut, variation, volume et liquidité. Description détaillée, finances et PDFs documentés seulement pour SNTS. |
| Graphiques | Les historiques sont chargés à la demande via une requête séparée. Graphique Composite et graphiques individuels. Couverture courte et rendements de période indisponibles lorsque les séances attendues manquent. |
| Ticket | Accessible depuis une fiche éligible. Achat/vente, marché/limite, estimation et confirmation serveur. Les deux titres suspendus restent consultables. La séance hébergée consultée est fermée. |
| Historique | Statuts, exécutions, commissions, pagination et annulation dans le composant d'ordres. L'historique intégré au parcours du simulateur conserve les données privées côté serveur. Le volume important reste à tester en charge représentative. |
| Interface | Retour fiche/catalogue sans rechargement de document. Accès positions et historique par liens. Le retour depuis le portefeuille remonte un nouveau document. |

Le parcours connecté Production a été testé à environ 801 × 686 px. Deux clics automatiques sur BICB après une recherche n'ont pas changé l'URL. L'ouverture de son lien exact a réussi. La cause du clic reste indéterminée. Les tests locaux utilisent des interactions et vérifient les liens et la séparation des marchés.

## B. Mesures de référence

### Production

Trois rechargements du catalogue depuis la session déjà connectée, cache HTTP du navigateur conservé. Le temps est relevé par le pilote navigateur jusqu'à la visibilité du composant, avec sa propre latence d'automatisation. La collecte des timings Navigation/Resource Timing dans ce navigateur n'était pas accessible. La première ouverture depuis l'espace personnel a pris 5 835 ms jusqu'au ticker. L'échantillon de trois valeurs donne les médianes et maximums suivants.

| Parcours (ms) | Essais | P50 | Max | Cible |
|---|---|---:|---:|---:|
| Catalogue rechargé, première cotation | 4696 / 2882 / 2145 | 2882 | 4696 | ≤ 2000 |
| Fiche SNTS, cours déjà disponibles | 621 / 441 / 417 | 441 | 621 | ≤ 500 |
| Ticket, titre visible | 760 / 899 / 786 | 786 | 899 | ≤ 500 |
| Espèces et positions du ticket, attente après titre | 2183 / 1273 / 1722 | 1722 | 2183 | — |
| Retour fiche vers catalogue | 529 / 545 / 555 | 545 | 555 | ≤ 500 |

La séance étant fermée, les validations et exécutions d’ordres ont lieu dans la recette locale. Aucun portefeuille client n’est utilisé pour une mutation de test. Le P95 de trois mesures serait peu informatif.

Journaux de la fonction Edge sur la fenêtre de consultation disponible, statistiques calculées sur les requêtes réussies. L'agrégation comprend les requêtes des utilisateurs de la plateforme et ne constitue pas un échantillon contrôlé pour chaque écran.

| Endpoint logique | n | P50 ms | P95 interpolé ms | Max ms |
|---|---:|---:|---:|---:|
| Résumé du marché | 13 | 2555 | 5540 | 6213 |
| Historique de cotations | 6 | 1859 | 2011 | 2049 |
| Lecture privée combinée | 7 | 1663 | 2802 | 2812 |

Le résumé montre un P95 de 2102 ms pour le contrôle de session et de 2383 ms pour la transaction de lecture du marché. Le temps de métadonnées de cette lecture atteint 498 ms au P95. En comparaison, les statistiques cumulées de PostgreSQL donnent 2,00 ms en moyenne pour `active_session` (808 appels, max 55,48 ms), 13,44 ms pour les métadonnées (63 appels, max 94,58 ms) et 7,92 ms pour les agrégations de cotations/historique (708 appels, max 287,73 ms). Le coût de connexion, les échanges avec la passerelle PostgreSQL et l'éventuelle attente réseau dominent le délai Edge mesuré. La part exacte de chaque composante distante reste à isoler. Les journaux consultés comptent des 403 sur d'autres appels et un 404, sans 5xx répertorié dans cet échantillon instrumenté.

### Banc natif local

Protocole existant `verify-orders-native.mjs --integration` avec Auth natif ES256, Chromium et PostgreSQL local. Quatre répétitions FR et EN par largeur 1440, 768 et 390 px, cache HTTP vide puis chaud, session déjà authentifiée. La première cotation est observée après le ticker et le rendu des liens, sans charge réseau distante. Les mesures de LCP, CLS et INP sont des observations de laboratoire. Les données financières et les mutations restent représentatives de la recette locale.

Les fichiers de mesure bruts se trouvent sous `.preview/market-audit-baseline.log` et `.preview/market-audit-after-reprise.log` pour le premier candidat (référentiel et cache des graphiques). Les mesures du candidat final sont consignées dans `.preview/market-audit-final.log`.

Premier candidat, 24 essais par version (ms, P50 / P95 / maximum, rang supérieur). Les mesures locales ne subissent pas la latence de Production.

| Parcours | Avant | Premier candidat |
|---|---:|---:|
| Identités visibles | Non relevé séparément | 267 / 311 / 356 |
| Cotations à froid | 235 / 428 / 485 | 374 / 470 / 529 |
| Cotations à chaud | 222 / 492 / 722 | 397 / 426 / 452 |
| Fiche | 41 / 260 / 279 | 62 / 87 / 99 |
| Ticket | 13 / 90 / 119 | 22 / 37 / 44 |
| Retour de fiche | 39 / 78 / 118 | 62 / 84 / 85 |
| Retour des positions | 262 / 515 / 586 | 433 / 617 / 695 |
| LCP | 124 / 212 / 216 | 160 / 220 / 236 |
| INP observé | 40 / 48 / 48 | 40 / 48 / 48 |
| CLS maximum | 0,00139 | 0,00139 |

Le premier candidat rend les identités avant les cotations (267 contre 374 ms en médiane dans la même série) et évite une nouvelle requête historique à la réouverture immédiate. Les temps des cotations et du retour des positions ne montrent pas de gain systématique sur ce banc. Les médianes de plusieurs parcours augmentent. Une validation de session dédiée a donc été ajoutée pour réutiliser l'instantané récent au lieu de relire systématiquement le résumé du marché.

Mesures HTTP natives sur le catalogue des 46 titres négociables, 20 appels avant et 20 appels avec le candidat final. Les appels utilisent des jetons Supabase Auth réels émis localement. Valeurs en ms (P50 / P95 / max).

| Étape | Avant | Candidat final |
|---|---:|---:|
| JWT ES256 | 0,7 / 1,1 / 1,3 | 0,7 / 0,9 / 0,9 |
| Session active | 2,2 / 2,9 / 3 | 2 / 2,7 / 2,7 |
| Acquisition de connexion | 0,2 / 0,3 / 0,3 | 0,2 / 0,3 / 0,3 |
| Sélection du rôle | 0,5 / 0,6 / 0,7 | 0,4 / 0,7 / 0,8 |
| Métadonnées du marché et cotations | 3,2 / 3,9 / 4 | 3 / 3,4 / 3,5 |
| Transaction de lecture | 4,5 / 5,1 / 5,2 | 4,2 / 4,8 / 5,1 |
| HTTP jusqu'à réponse complète | 9 / 10 / 10 | 9 / 10 / 12 |

Le P95 de la transaction de lecture locale est voisin de 5 ms dans les deux versions. Les lectures de fiche complète (4 101 octets) et légère (457 octets) affichent respectivement 40 et 22 ms au P95 dans la dernière série de 20 essais chacune. Ces tests de fiche ont varié par rapport aux séries initiales (17 et 11 ms) sans changement du plan SQL. Cela illustre aussi l'effet de la charge locale. La lecture d'accès seul supprime un aller-retour SQL de marché quand l'instantané est récent. Les logs Production montrent que ce coût peut être bien supérieur aux mesures natives, mais le gain distant réel doit encore être mesuré après livraison.

### Candidat final — comparaison du navigateur

24 essais par version, soit huit par largeur et quatre par langue et largeur. Les P95 globaux sont des percentiles empiriques de laboratoire avec un échantillon limité. Un P95 par profil de quatre essais n'est pas suffisamment représentatif. Le tableau suivant utilise P50 / P95 / maximum en ms.

| Parcours | Avant | Après final | Variation du P95 |
|---|---:|---:|---:|
| Identités visibles | — | 256 / 313 / 336 | Première mesure |
| Cotations à froid | 235 / 428 / 485 | 388 / 451 / 672 | +5 % |
| Cotations à chaud | 222 / 492 / 722 | 390 / 502 / 595 | +2 % |
| Fiche | 41 / 260 / 279 | 58 / 77 / 78 | −70 % |
| Ticket | 13 / 90 / 119 | 24 / 43 / 46 | −52 % |
| Retour de fiche | 39 / 78 / 118 | 61 / 83 / 86 | +6 % |
| Retour des positions | 262 / 515 / 586 | 416 / 467 / 629 | −9 % |
| LCP | 124 / 212 / 216 | 172 / 228 / 252 | +8 % |
| INP observé | 40 / 48 / 48 | 40 / 56 / 56 | +17 % |
| CLS | 0 / 0,00139 / 0,00139 | 0 / 0,00139 / 0,00139 | Stable |

Le retour au catalogue après les positions respecte la cible P95 de 500 ms en recette native. Les médianes et plusieurs P95 régressent. Aucun gain généralisé sur les chargements à froid et à chaud ne peut donc être attribué aux modifications sur ce banc. L'optimisation de lecture réduit cependant effectivement le travail distant, car les 24 rechargements chauds du candidat final ont chacun observé une requête `access` sans résumé de marché supplémentaire avant le ticker. Deux ouvertures successives d'historique ont produit un seul appel. Les identités sont visibles en médiane 132 ms avant les premières cotations dans cette série.

| Largeur | Catalogue froid avant → après | Catalogue chaud avant → après | Retour positions avant → après | Fiche après | Ticket après |
|---|---:|---:|---:|---:|---:|
| 1440 | 220/347/347 → 416/672/672 | 206/235/235 → 403/502/502 | 238/264/264 → 335/629/629 | 55/77/77 | 29/46/46 |
| 768 | 211/353/353 → 383/411/411 | 219/372/372 → 389/595/595 | 262/386/386 → 415/463/463 | 51/63/63 | 22/37/37 |
| 390 | 296/485/485 → 344/407/407 | 377/722/722 → 382/410/410 | 344/586/586 → 416/460/460 | 59/78/78 | 24/43/43 |

Par langue et format, médiane / maximum du candidat final (ms), CLS maximum. Chaque ligne représente quatre essais.

| Format | Langue | Identités | Catalogue froid | Chaud | Fiche | Ticket | Retour fiche | Retour positions | LCP | INP | CLS |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1440 | FR | 243/270 | 409/672 | 376/502 | 74/77 | 17/30 | 66/82 | 335/467 | 168/228 | 40/48 | 0,00139 |
| 1440 | EN | 252/298 | 417/451 | 403/455 | 51/55 | 29/46 | 59/86 | 323/629 | 204/252 | 40/56 | 0,00139 |
| 768 | FR | 256/281 | 269/388 | 389/404 | 51/63 | 17/29 | 60/83 | 428/463 | 132/172 | 40/56 | 0 |
| 768 | EN | 249/266 | 386/411 | 263/595 | 49/63 | 22/37 | 58/65 | 409/443 | 160/204 | 24/40 | 0 |
| 390 | FR | 251/313 | 317/397 | 325/405 | 58/69 | 24/40 | 52/74 | 340/460 | 148/192 | 40/40 | 0 |
| 390 | EN | 256/336 | 390/407 | 382/410 | 76/78 | 20/43 | 57/74 | 451/459 | 196/200 | 40/48 | 0 |

Le navigateur a relevé une première réponse document de 18 / 35 / 36 ms, 26 / 26 / 27 requêtes de ressources et une durée de l'appel Edge de 45 / 55 / 58 ms à froid (P50/P95/max). La première lecture ne fait pas d'appel séparé à `/auth/v1/user`. La réponse du ticket et ses données privées nécessitent leur propre vérification serveur. L'INP estimé par les trois interactions du parcours est un indicateur de laboratoire, utile pour comparaison et insuffisant pour produire une statistique d'usage terrain. Le navigateur hébergé ne permettait pas la collecte des mêmes traces et les mesures locales passent par des services sur la boucle locale.

Le scénario fonctionnel distinct attend également le décompte des 48 titres après consultation du service de catalogue officiel de la recette locale. Ce mode `hostedSimulation=false` effectue une lecture complémentaire que le mode hébergé n'effectue pas. Les valeurs observées avant → après sont 10 026 → 10 287 ms en desktop FR (première ouverture), 1 986 → 1 906 ms desktop EN, 2 163 → 2 047 ms tablette FR, 2 278 → 1 862 ms tablette EN, 2 413 → 1 783 ms mobile FR, 2 169 → 2 577 ms mobile EN. Les contrôles étaient utilisables en 266 à 446 ms dans ces six essais finaux. Le premier chargement du référentiel officiel local reste lent et nécessite une mesure spécifique de ce service si ce mode est destiné à la livraison. Ces mesures sont distinctes de la première cotation et empêchent d'affirmer que l'ensemble du catalogue apparaît toujours en moins de deux secondes.

### Ressources du build

| Ressource initiale référencée | Avant (brut / gzip) | Après (brut / gzip) | Nombre |
|---|---:|---:|---:|
| JavaScript | 526 082 / 159 214 o | 535 621 / 161 266 o | 19 |
| CSS | 85 171 / 16 198 o | 85 171 / 16 198 o | 1 |

Compression gzip calculée localement sur les fichiers référencés dans le HTML du catalogue. Les ~2 ko gzip supplémentaires proviennent principalement du référentiel public embarqué. Celui-ci permet d'afficher les identités avant la réponse des cotations.

## C. Inventaire des 48 fiches

Identité comprend nom, symbole, pays, secteur, compartiment et référence source datée du catalogue. Le complément « admission » indique la présence d'une date d'introduction et « source » une référence individuelle. Les informations détaillées de présentation, financières et documentaires sont vérifiées dans les données du dépôt. Les archives externes éventuelles ne sont pas considérées comme des documents intégrés. Les chiffres de cotations et séances proviennent de la base Production contrôlée. Le nombre de cotations journalisées correspond aux créneaux de simulation. « — » signifie que le contenu intégré est indisponible. Toutes les cotations sont fictives.

| Symbole | Société | Négociation | Présentation | Cotations / séances | Graphique | Finances | Documents intégrés |
|---|---|---|---|---|---|---|---:|
| ABJC | Servair Abidjan | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BBGC | Bridge Bank Group Côte d’Ivoire | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| BICB | Banque Internationale pour l’Industrie et le Commerce du Bénin | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| BICC | Banque Internationale pour le Commerce et l’Industrie de la Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BNBC | Bernabé Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BOAB | Bank of Africa Bénin | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BOABF | Bank of Africa Burkina Faso | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BOAC | Bank of Africa Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BOAM | Bank of Africa Mali | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| BOAN | Bank of Africa Niger | Actif | Identité | 432 / 6 | 6 séances | — | — |
| BOAS | Bank of Africa Sénégal | Actif | Identité | 432 / 6 | 6 séances | — | — |
| CABC | SICABLE Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| CBIBF | Coris Bank International Burkina Faso | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| CFAC | CFAO Motors Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| CIEC | Compagnie Ivoirienne d’Électricité | Actif | Identité | 432 / 6 | 6 séances | — | — |
| ECOC | Ecobank Côte d’Ivoire | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| ETIT | Ecobank Transnational Incorporated | Actif | Identité | 432 / 6 | 6 séances | — | — |
| FTSC | FILTISAC Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| LNBB | Loterie Nationale du Bénin | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| NEIC | NEI-CEDA Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| NSBC | NSIA Banque Côte d’Ivoire | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| NTLC | Nestlé Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| ONTBF | ONATEL Burkina Faso | Actif | Identité | 432 / 6 | 6 séances | — | — |
| ORAC | Orange Côte d’Ivoire | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| ORGT | Oragroup | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| PALC | PALM Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| PRSC | Tractafric Motors Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SAFC | SAFCA Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SCRC | Sucrivoire | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| SDCC | Société de Distribution d’Eau de la Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SDSC | Africa Global Logistics Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SEMC | Sonoco Metal Packaging SIEM | Suspendu | Identité + source | 0 / 0 | Indisponible | — | — |
| SGBC | Société Générale Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SHEC | Vivo Energy Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SIBC | Société Ivoirienne de Banque | Actif | Identité + admission + source | 432 / 6 | 6 séances | — | — |
| SICC | Société Ivoirienne de Coco Râpé | Suspendu | Identité + source | 0 / 0 | Indisponible | — | — |
| SIVC | Erium Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SLBC | SOLIBRA Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SMBC | Société Multinationale de Bitumes | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SNTS | Sonatel | Actif | Enrichie + admission + source | 432 / 6 | 6 séances | Oui | 14 |
| SOGC | Société des Caoutchoucs de Grand-Béréby | Actif | Identité | 432 / 6 | 6 séances | — | — |
| SPHC | Société Africaine de Plantations d’Hévéas | Actif | Identité | 432 / 6 | 6 séances | — | — |
| STAC | SETAO Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| STBC | Société Ivoirienne des Tabacs | Actif | Identité | 432 / 6 | 6 séances | — | — |
| TTLC | TotalEnergies Marketing Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| TTLS | TotalEnergies Marketing Sénégal | Actif | Identité | 432 / 6 | 6 séances | — | — |
| UNLC | Unilever Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |
| UNXC | Uniwax Côte d’Ivoire | Actif | Identité | 432 / 6 | 6 séances | — | — |

**Bilan.** 48 identités, 12 dates d'admission, 14 références individuelles. Le référentiel dynamique n'a aucune description FR/EN enrichie, mais SNTS dispose d'une fiche de présentation dédiée dans le code, de données financières et de 14 documents. Les 47 autres fiches nécessitent un complément documentaire vérifié et autorisé. Les 46 titres actifs ont six séances complètes de 72 créneaux (432 cotations). SEMC et SICC ne disposent d'aucune cotation ni possibilité de négociation. UNLC apparaît dans l'univers simulé, conformément aux règles de formation du produit, avec un statut de cote historique distinct.

La fixture comporte également 11 sites institutionnels avec leur provenance. Le générateur de la table pédagogique omet les champs `website` et `websiteSource` du lot hébergé. La restitution de ces liens mérite d'être traitée lors de l'enrichissement documentaire avec vérification datée des sites.

## D. Anomalies, causes, impacts

| Référence | Gravité | Problème et cause | Impact | Correction |
|---|---|---|---|---|
| P1 | Élevée | Catalogue à froid suspendu à la validation réseau et à la récupération complète des cotations. | Un écran peu informatif pendant plusieurs secondes. | Afficher les seules identités publiques du référentiel daté dès le HTML. L'accès aux fiches et les cotations dépendent de l'autorisation du serveur. |
| P2 | Élevée | Le résumé appelle la passerelle de session puis le lecteur de marché par deux rôles techniques. Les mesures distantes dépassent largement le temps d'exécution SQL. | Latence initiale persistante des cours. | Mesurer acquisition, région Edge et temps de passerelle. Une évolution des rôles ou de la configuration requiert une décision technique et l'autorisation préalable. |
| P3 | Moyenne | Le graphique est détruit lors du changement d'onglet et rappelait le serveur chaque fois qu'il remontait. | Requêtes répétées et scintillement. | Cache en mémoire limité à la session et à une période courte, clé symbole/date/version selon le graphique. Réinitialisé à la perte d'accès ou au changement de compte. |
| P4 | Élevée | 47 fiches manquent de description, finances et documents intégrés. | Intérêt informatif limité. | Enrichissement documenté avec les sources officielles et les droits correspondants. |
| P5 | Moyenne | Le choix de période 30 séances est supérieur aux six séances existantes. | Rendement de période indisponible. | Conserver le message de couverture insuffisante et poursuivre l'accumulation des séances. |
| P6 | Moyenne | Deux clics automatisés BICB n'ont pas navigué sur le navigateur hébergé. Son lien exact et le parcours natif fonctionnent. | Possible friction pour un appareil. | Reproduire au pointeur sur tablette réelle et isoler une éventuelle zone d'interception. |
| P7 | Faible | Bandeau long réitéré dans le marché et dans la vue Performance. | Espace vertical et surcharge visuelle. | Mention courte sur le marché et retrait du bandeau de cette vue Performance explicitement désignée. |

## E. Modifications locales

- `src/web/components/simulation/catalogue.tsx` et `market.tsx` rendent les identités publiques de la fixture existante avec l'horodatage de référence. Les cours, les liens opérationnels et les statuts de négociation sont fournis après la validation serveur. L'indication du caractère fictif reste visible.
- `charts.tsx`, `market.tsx` et `page.tsx` partagent une mémoire de graphiques éphémère et bornée en fraîcheur. Les historiques sont conservés pendant un intervalle de polling au maximum. La mémoire est réinitialisée à la perte de session/compte. Elle porte exclusivement sur les historiques de marché.
- L'onglet Documents Sonatel réutilise directement son archive et ses métadonnées vérifiées présentes dans le dépôt. Cela supprime le RPC d'archive redondant dont une erreur pouvait bloquer les documents déjà disponibles.
- `portfolio-ui.tsx` retire le bandeau redondant dans la vue Performance désignée.
- `simulationMarketCache.ts`, `page.tsx`, `market.tsx` et `supabase/brvm-simulation/integration/command.ts` permettent de réutiliser un instantané récent après une requête `market/access` qui vérifie le JWT et la session active. L'instantané conserve son horodatage original et le polling reste actif. Le serveur ne relit pas les cotations dans ce mode. La livraison nécessitera la mise à jour de l'Edge Function `brvm-simulation` avec le frontend.
- `scripts/brvm-simulation/verify-integration-browser.mjs`, `scripts/brvm-simulation/verify-integration.mjs` et `tests/public-functions.test.mjs` adaptent les vérifications aux identités publiques en attente, au cache d'historiques, à la nouvelle mention et à la vérification d'accès seul (anonyme, AAL1 avec MFA, session révoquée). Les règles financières et les migrations restent celles de la référence.

## F. Priorités restantes

### Tests et non-régression

| Contrôle | Résultat |
|---|---|
| `npm test` | 59/59 réussis |
| `npm run build` | TypeScript validé, 66 pages localisées générées |
| `deno check --node-modules-dir=none --frozen` sur les deux entrées simulation | Réussi |
| PostgreSQL natif / Supabase Auth natif ES256, intégration HTTP | 5 inscriptions locales, sessions et rotation, TOTP, AAL2, CORS, catalogue 48, lecture, achats, ventes, limites, commissions, portefeuille, indisponibilité TWR, isolation, administration, validés |
| Contrôle `market/access` | Session autorisée acceptée, anonyme et AAL1 avec TOTP vérifié refusés, révocation de session immédiatement prise en compte |
| Chromium, intégration | FR/EN 1440/768/390, recherche, filtres, retour avec cache, réseau interrompu puis reprise, SNTS/BICB, achat/vente, positions, historique, performance, administration, séparation du marché officiel réussis |
| Historique cache | 1 appel pour 2 ouvertures rapprochées |
| Catalogue / univers | 46 titres actifs et 2 suspendus, activation à l'ouverture, version Composite, préservation des historiques, idempotence concurrente et désactivation vérifiées |
| Session révoquée et opérateur révoqué | Accès immédiatement refusé par Supabase Auth / contrôle SQL |
| `verify-orders-native.mjs --portfolio` | Réussi après relance indépendante. Concurrence sur la liquidité commune (5/5 titres), deux achats simultanés, clé d'idempotence identique et conflictuelle, réservations concurrentes, vente rejouée, annulation/clôture en concurrence, PRU 952 XOF, commissions, valorisations et TWR vérifiés. Gains réalisé 195 et latent 197 XOF, valorisation indisponible au créneau manquant. Audit atomique et permissions administratives vérifiés. |
| Contrôle Git diff | Pas d'erreur de whitespace, avertissements CRLF Windows uniquement |

Les tests natifs utilisent des comptes et des données temporaires locaux. Une première tentative navigateur a subi un arrêt Windows, puis la suite a réussi lors de sa relance. Après succès de l'intégration finale, le lancement enchaîné de `--portfolio` a échoué au démarrage d'un cluster temporaire sur un port local refusé par Windows. La relance indépendante a réussi avec un nouveau port. Les sessions hébergées utilisées pour constater l'état de l'interface n'ont exécuté aucun ordre. Aucun nouveau projet, aucune migration hébergée, aucun commit, aucun push et aucun déploiement n'a été effectué.

Élevé — confirmer la performance des cours sur le domaine après autorisation de publication, isoler la latence de la passerelle et compléter les 47 fiches à l'aide de documents vérifiables. Moyen — qualifier les clics sur une tablette réelle, recueillir davantage de mesures hébergées par appareil, tester l'historique volumineux, effectuer une inspection visuelle individuelle des 48 fiches (l'inventaire des 48 est fondé sur leurs données, les parcours visuels utilisent SNTS, BICB et SICC). Faible — vérifier les détails ergonomiques après usage.

Les optimisations supplémentaires des agrégations SQL, le remplacement du contrôle de session par un cache d'autorisation et l'augmentation de la fréquence de cache ont été écartés pour cette intervention. Les mesures SQL sont faibles et la validation de session reste requise. Le JavaScript initial croît légèrement, le gain du rendu anticipé vient du référentiel embarqué, dont le poids a été mesuré. Aucun changement de configuration d'Auth, de pooler, de secret ou d'algorithme de signature n'a été introduit.

## G. Conclusion

**Verdict — fonctionnel en recette locale, performances et complétude non validées pour clôture définitive.** Le catalogue et les parcours sont utilisables en recette, les calculs et la sécurité passent les tests, et la couverture des cours simulés est confirmée. Les temps natifs de fiche et ticket sont satisfaisants. La complétude documentaire des 47 fiches hors Sonatel et les performances hébergées du candidat restent ouvertes. La latence de la passerelle distante est la priorité technique. Toute mesure du candidat en Production suppose une livraison autorisée du frontend et de l'Edge Function `brvm-simulation`, puis un relevé comparable des mêmes parcours sans transactions sur des comptes clients.
