# SIRAX — Repositionnement du site public

## Routes publiques

Les pages commerciales de transferts, le répertoire des corridors et l’aperçu éditorial consacré au transfert ont été retirés en FR et EN. Le conseil financier est intégré à l’offre de structuration et de financement de projets, avec le formulaire de consultation existant. La page de conseil financier autonome a été retirée. Les anciennes URL retirées ne sont plus générées et répondent 404 sur le serveur de prévisualisation.

La rubrique Services garde ses adresses historiques `/fr/expertises/` et `/en/expertise/`. La page des opérations de change garde ses adresses `/fr/stablecoins/` et `/en/stablecoins/`. Le titre, le résumé et les métadonnées affichent les nouvelles appellations.

## Portefeuille et continuité technique

Le bouton du portefeuille ouvre la page de connexion Supabase existante avec le contexte portefeuille dans l’URL. Cette page vérifie la session. Une session absente affiche la connexion et l’accès à l’inscription. Une session active affiche une confirmation et une indication provisoire sur la suite du parcours. La destination authentifiée définitive dépend du futur cadrage de l’Espace client.

Le simulateur et le formulaire de demande de transfert restent joignables par leurs adresses techniques historiques. Ces adresses sont exclues de la navigation publique, du sitemap et de l’indexation. Elles préservent les brouillons dans l’onglet, les calculs, l’identification de l’utilisateur et la soumission pour examen humain. Les mécanismes Supabase, migrations, fonctions Edge, règles tarifaires et conditions d’accès au formulaire existant restent en place.

Le contexte technique ou portefeuille est conservé dans l’onglet pendant l’authentification. Les URL de retour Supabase continuent d’utiliser les pages exactes déjà autorisées. Un lien e-mail ouvert dans un autre onglet ou appareil reprend le portefeuille par défaut lorsque le brouillon technique de l’onglet d’origine n’est pas disponible.
