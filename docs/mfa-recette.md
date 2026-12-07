# SIRAX · Recette de la double authentification

## Préparation

Utiliser un projet Supabase de recette distinct de `ntonjvdvgrmqbzlcrlqy`, avec Auth TOTP actif et un frontend de recette relié à ce projet. Tester les fonctions `virtual-wallet` et `transfer-requests` de la même révision que le frontend. Préparer deux comptes de test distincts pour Google Authenticator et Microsoft Authenticator, ainsi qu’un compte témoin sans MFA. Utiliser uniquement des portefeuilles et des demandes de transfert de recette.

Relever le commit, le navigateur, la langue, le scénario, l’heure UTC et le résultat. Garder hors des captures et des rapports les QR d’enrôlement, clés TOTP, codes à six chiffres et jetons. Les seules preuves nécessaires sont les états de l’interface, les statuts HTTP et les journaux techniques expurgés.

## Matrice de recette

| Scénario | Manipulation et résultat attendu |
|---|---|
| 1. Google Authenticator | Depuis Sécurité du compte, scanner le QR avec Google Authenticator et valider le code. Le facteur devient actif après la réponse de Supabase. |
| 2. Microsoft Authenticator | Sur le deuxième compte, répéter avec Microsoft Authenticator et vérifier l’activation. |
| 3. QR et clé manuelle | Vérifier que le QR est lisible et que la clé peut être saisie manuellement dans l’application. Vérifier qu’un autre compte n’accède ni au QR ni à la clé du premier. |
| 4. Code incorrect | Saisir un code incorrect. Le facteur reste en attente et l’utilisateur peut réessayer. |
| 5. Code expiré ou rejoué | Saisir un code hors de la fenêtre acceptée par Supabase. Après une connexion réussie, vérifier le comportement du rejeu dans un autre challenge. Consigner le comportement réel et sa conformité à la politique retenue. |
| 6. Confirmation d’activation | Vérifier l’état avant validation, après une erreur Auth et après réussite. Seule la vérification suivie d’une session AAL2 doit afficher « Activée ». |
| 7. Reconnexion | Fermer la session, se reconnecter par mot de passe et vérifier l’apparition du code. Actualiser avant de saisir le code, puis vérifier le retour vers la destination demandée. |
| 8. Protection AAL1 | Avec le compte MFA, appeler les deux API de recette pendant l’étape de vérification. Attendre un refus et aucune lecture ou écriture métier. Vérifier aussi que modifier un indicateur de l’interface ne donne aucun accès. |
| 9. Portefeuille en AAL2 | Valider le second facteur et charger le portefeuille de test. Vérifier le retour des données de ce compte et la persistance après actualisation. |
| 10. Transfert en AAL2 | Reprendre un brouillon de recette, enregistrer une demande pour examen humain, puis vérifier sa référence. Vérifier le refus de consultation de cette référence depuis l’autre compte. |
| 11. Compte témoin | Vérifier la connexion et l’accès au portefeuille sans demande de code pour le compte dépourvu de facteur actif. |
| 12. Désactivation | Confirmer le retrait d’un facteur de test. Vérifier qu’une session AAL1 doit d’abord valider le code du facteur choisi, et qu’une session AAL2 valide peut procéder après confirmation. Refuser un code incorrect, expiré ou rejoué, ainsi qu’une session expirée. Vérifier que les autres facteurs restent présents, et que l’état affiché correspond à la liste Auth après renouvellement et rechargement. |
| 13. Sessions et erreurs | Simuler une coupure réseau à l’enrôlement et à la vérification. Vérifier déconnexion, rechargement, renouvellement normal AAL2, expiration réelle et récupération du compte. Vérifier l’absence de QR ou de code résiduel en changeant de compte. |
| 14. FR et EN | Exécuter les parcours dans les deux langues sur ordinateur, tablette et téléphone. Vérifier les messages d’erreur, la navigation clavier et le retour vers la rubrique après changement de langue. |

## Points d’audit

- L’application garde le QR et la clé dans l’état du composant pendant l’enrôlement. Le code est lu dans le formulaire et transmis à Supabase Auth. Aucune écriture de ces valeurs dans les stockages du navigateur, les métadonnées utilisateur ou les journaux SIRAX n’a été relevée dans le code examiné. Le stock de session du SDK et le stockage serveur du facteur par Supabase Auth sont distincts.
- Les deux Edge Functions protégées passent par le même garde serveur. Il récupère l’utilisateur et ses facteurs par Supabase Auth et valide les claims du JWT pour exiger AAL2 lorsqu’un TOTP est vérifié. Le corps de la requête ne fournit ni l’identité ni le niveau d’assurance.
- Le retrait contrôle la liste Auth des facteurs du compte connecté, la sélection et le niveau AAL2 avant `unenroll`. Le succès exige la réponse de suppression, le renouvellement de session et une seconde liste Auth sans le facteur supprimé. Pour un compte BRVM, la session administrative liée au facteur retiré est refusée par le contrôle SQL existant, même si son ancien jeton porte encore AAL2.
- La durée effective de la fenêtre TOTP, le traitement du rejeu et le comportement du renouvellement sont des vérifications de l’environnement hébergé. Les réponses simulées reproduisent les états attendus de l’interface et les refus du garde Edge.

## Résultats locaux

- Chrome avec Auth simulé, 1 440, 768 et 375 px en FR et EN. Affichage du QR de test et de la clé manuelle, absence de clé dans les stockages du navigateur testés, refus simulés de code incorrect et de challenge expiré, activation après confirmation, reprise de la demande de code après rechargement, retour au portefeuille, renouvellement AAL2 et retour à la connexion lorsque le renouvellement échoue.
- 33 tests frontend, 11 tests Edge et build TypeScript réussi avec 58 pages générées. Le test du garde partagé vérifie l’accès AAL1 d’un compte sans facteur actif, le refus AAL1 après validation d’un TOTP, l’accès AAL2 et le refus d’un jeton invalide. Il ne réalise pas de soumission de demande sur une base hébergée.
- Retrait TOTP ajouté et vérifié localement. La suite Node compte désormais 38 tests, dont cinq tests du transport MFA avec le SDK réel et une API Auth simulée. Chrome a vérifié en FR/EN la confirmation, l’annulation, le refus Auth, la sélection d’un seul facteur, le challenge AAL1 et l’état après rechargement. Le test PostgreSQL BRVM vérifie que la suppression physique du facteur associé à une session AAL2 entraîne un refus immédiat de cette session.
- Passage en recette hébergée requis pour les deux applications d’authentification, le contrôle réel du renouvellement après retrait et du rejeu, les API avec de vrais jetons et l’isolation entre comptes. Vérifier avec deux facteurs TOTP, puis avec le dernier facteur, et confirmer qu’une session BRVM liée au facteur retiré est refusée.

Référence [Supabase Auth · MFA avec TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp).
