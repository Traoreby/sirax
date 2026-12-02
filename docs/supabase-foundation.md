# SIRAX — Préparation de la fondation Supabase hébergée

## Référence Git du frontend

`docs/frontend-baseline.sha256` décrit les fichiers du frontend à inclure dans le premier commit. Le manifeste contient les empreintes SHA-256 des fichiers locaux. Les captures de démonstration restent hors du premier commit pour permettre une revue séparée. Les fichiers de la fondation Supabase feront l’objet d’un second commit.

L’audit local relève une branche sans commit, aucun dépôt distant et des arbres internes Codex. Les objets Git locaux, y compris ceux sans référence, et les fichiers candidats au versionnement ont été examinés pour les formats courants de secrets. Ce contrôle est heuristique. Avant le commit et le push, revérifier la sélection et le diff indexé avec un outil de détection de secrets et valider l’identité Git destinée à apparaître dans l’historique public.

```powershell
$baseline = Get-Content docs/frontend-baseline.sha256 | ForEach-Object {
    $expected, $path = $_ -split '  ', 2
    $actual = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) { throw "Empreinte différente pour $path" }
    $path
}
git ls-files --others --exclude-standard -- .gitignore $baseline
```

Les commandes locales de création du premier commit, après vérification de l’identité et du diff, sont les suivantes. Vérifier l’index avant de poursuivre après chaque commande.

```powershell
git add -- .gitignore $baseline
git diff --cached --check
git diff --cached --stat
git commit -m "Versionner le frontend public SIRAX validé"
```

## Migrations et tests SQL

Le projet Supabase existant est la cible à inventorier. Ce dépôt contient une migration SQL versionnable et des tests pgTAP. L’environnement distant et sa version PostgreSQL restent à confirmer. La revue actuelle porte sur les contraintes, les droits et les assertions SQL.

Les tests pgTAP utilisent deux utilisateurs synthétiques et une transaction annulée après les assertions. Ils couvrent la lecture de A et de B, l’insertion au nom d’un autre utilisateur, l’absence de contexte, les permissions de mise à jour et de suppression, et les relations des notifications. Leur exécution nécessite une base de test autorisée où la migration a été appliquée. Le test HTTP avec deux JWT sera ajouté avec les Edge Functions. [Tests RLS Supabase](https://supabase.com/docs/guides/database/postgres/testing-row-level-security)

### Contexte SQL et rôles

La future Edge Function doit vérifier le JWT, extraire le `sub` et renseigner `set_config('sirax.user_id', …, true)` par une requête paramétrée dans la même transaction que la demande. La valeur expire en fin de transaction. Elle ne doit provenir ni du corps de la requête ni des métadonnées éditables de l’utilisateur. Avec le pooler, toute nouvelle transaction rétablit le contexte à partir du JWT vérifié.

**Le rôle SQL technique peut définir `sirax.user_id` lui-même.** RLS applique l’identité fournie par la fonction et couvre notamment l’oubli d’un filtre dans une requête. Un attaquant détenant les identifiants de ce rôle pourrait se faire passer pour un autre utilisateur auprès de PostgreSQL. Les secrets restent strictement côté serveur, réservés aux fonctions autorisées. La migration prévoit un rôle de transfert `NOLOGIN`, sans propriété des tables et sans contournement de RLS. Elle révoque les accès au schéma privé pour les rôles de l’API. [Contexte transactionnel PostgreSQL](https://www.postgresql.org/docs/current/functions-admin.html) · [RLS PostgreSQL](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)

### Demandes et notifications

Une demande de transfert est un enregistrement pour examen humain. Ce périmètre exclut toute instruction de paiement, exécution de transfert et mouvement de fonds.

La contrainte `notification_exactly_one_request` exige `num_nonnulls(contact_request_id, consultation_request_id, transfer_request_id) = 1`. Les clés étrangères exigent une demande existante. Les états `pending`, `sent` et `failed` sont distincts de l’enregistrement de la demande. La migration prépare les tables. La soumission via API, la file transactionnelle, l’idempotence, la reprise et le prestataire e-mail seront traités avec leurs services respectifs.

### Règles financières à valider par SIRAX

| Décision commerciale | Proposition |
| --- | --- |
| Base de conversion | Convertir uniquement le montant envoyé. Ajouter séparément les frais et la commission en devise d’envoi. |
| Total à payer | Montant envoyé + frais arrondis + commission arrondie. |
| Arrondi | À l’unité mineure la plus proche, demi vers le haut. Arrondir séparément les deux charges et arrondir le montant reçu une seule fois après la conversion. |
| Validité | Cinq minutes au maximum. Retenir l’échéance la plus proche entre le taux, le tarif, le corridor et les cinq minutes. Exiger un nouveau devis si la version est remplacée ou retirée. |

Les taux et tarifs réels seront fournis par SIRAX. Cette migration ne contient aucune donnée tarifaire.

## Plan soumis à validation avant accès distant

| Étape | Actions et commandes proposées | Fichiers concernés |
| --- | --- | --- |
| Vérification GitHub et publication | Confirmer la visibilité dans GitHub et vérifier les références avec `git ls-remote https://github.com/Traoreby/sirax.git`. Après revue, publier uniquement le commit frontend approuvé avec `git push https://github.com/Traoreby/sirax.git <commit-frontend-validé>:refs/heads/main`. | `.gitignore` et fichiers listés dans `docs/frontend-baseline.sha256`. Le périmètre du push exclut les références internes Codex et les fichiers restés hors de l’index. |
| Inventaire Supabase hébergé | Dans le Dashboard, confirmer l’organisation et son propriétaire, la désignation de l’environnement et la liste des fonctions. Après autorisation de lecture, exécuter `SHOW server_version`, consulter `information_schema.tables` et l’historique des migrations s’il existe, puis vérifier la présence de données avec des comptages ciblés. | Aucun fichier projet à modifier. Rapport d’inventaire expurgé de secrets et de données personnelles. |
| Éventuelle exécution en recette | Après inventaire et autorisation distincte, soumettre la référence exacte, la méthode d’application et les commandes de test adaptées à l’environnement identifié. Ce lot ne prévoit aucune réinitialisation. | Migration SQL et tests pgTAP, avec un relevé d’exécution. |

Le projet hébergé existant reste en attente tant que son propriétaire, son environnement et son contenu n’ont pas été inventoriés. L’autorisation de lecture et celle d’appliquer une migration sont distinctes. Le passage en production fera l’objet d’une validation séparée.
