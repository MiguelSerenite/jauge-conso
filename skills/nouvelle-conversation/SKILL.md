---
name: nouvelle-conversation
description: Passe la main à une nouvelle conversation quand celle-ci est devenue trop longue — résumé de passation, nouvelle conversation ouverte à l'écran avec ce résumé, puis archivage de celle-ci. Lancée par le bouton « nouvelle conversation conseillée » de la jauge, ou en tapant /jauge-conso:nouvelle-conversation.
disable-model-invocation: true
---

# Nouvelle conversation

La personne a appuyé sur « nouvelle conversation conseillée » dans la jauge (ou tapé cette commande) : cette conversation est devenue trop longue. Ce geste demande et autorise, dans cet ordre et sans autre question tant que rien ne bloque :

1. un résumé de passation ;
2. une nouvelle conversation qui reprend le travail à partir de ce résumé, ouverte à l'écran ;
3. l'archivage de cette conversation-ci.

Les outils viennent de l'application de bureau Claude : `mcp__ccd_session__start_session`, `mcp__ccd_window__open_session_in`, `mcp__ccd_session_mgmt__get_session`, `mcp__ccd_session_mgmt__detach_session`, `mcp__ccd_session_mgmt__archive_session`. S'ils sont différés, charge-les tous en un seul appel ToolSearch (`select:` suivi des cinq noms séparés par des virgules). S'ils n'existent pas (Claude Code en terminal), dis-le en une ligne, propose `/compact`, et arrête-toi là.

## 0. Avant de résumer

- Ne commence aucun travail nouveau. Si une étape est à moitié faite (une modification de fichier, une commande en arrière-plan), termine cette étape seulement, ou note exactement où elle s'est arrêtée.
- Ne commite, ne pousse et ne publie rien qui n'ait pas été demandé.
- Lis `mcp__ccd_session_mgmt__get_session` avec `"self"` : titre, dossier, worktree, branche. Si cette conversation travaille dans un worktree et que `git status --short` y montre des changements non commités, arrête-toi : l'archivage supprimerait le worktree. Demande en une ligne s'il faut les commiter, et rien d'autre.
- Si des faits durables (décisions prises, état d'un projet, préférences exprimées) ne sont pas encore dans la mémoire, mets-la à jour d'abord, selon ses règles habituelles.

## 1. Le résumé de passation

Écris-le pour quelqu'un qui n'a rien vu de cette conversation : la nouvelle part de zéro. En français, concret et exact : chemins, branches, commits, versions, liens, identifiants, chiffres. Pas de secret (clé, mot de passe, jeton). Pas d'historique des fausses pistes déjà réglées. 800 mots au plus, dans ces rubriques :

- **Objectif** : ce que la personne veut, avec ses mots quand ils comptent.
- **Fait** : ce qui est terminé et vérifié (fichiers, commits, ce qui est publié ou installé, tests).
- **En cours** : l'étape exacte où le travail s'est arrêté.
- **Reste à faire** : les prochaines étapes, dans l'ordre.
- **En attente de la personne** : les questions posées sans réponse et les décisions qui lui reviennent ; la dernière question mot pour mot.
- **À savoir** : décisions prises, contraintes, pièges rencontrés et leur solution, ce qu'il ne faut pas refaire ni proposer de nouveau.

## 2. Ouvrir la nouvelle conversation

Appelle `mcp__ccd_session__start_session` avec :

- `initiation` : `"user_asked"` (le bouton est la demande) ;
- `context` : `"fresh"` ;
- `title` : le sujet en moins de 60 caractères (le titre de cette conversation s'il le dit bien) ;
- `background` : le résumé de passation ;
- `prompt` : « Tu reprends une conversation devenue trop longue, archivée juste après ton démarrage ; le résumé de passation est ci-dessus. Commence par dire en deux ou trois lignes où on en est et ce qui reste. Ensuite, si une tâche déjà demandée est en cours et n'attend aucune réponse, continue-la ; sinon, attends le prochain message. Ne refais rien de ce qui est marqué fait. »
- Dans un worktree seulement : `source_branch` = la branche de cette conversation, pour repartir du travail commité. Ne passe ni `use_worktree`, ni `model`, ni `effort`, ni `permission_mode` : ils suivent ceux d'ici.

Si l'appel est refusé ou échoue, dis pourquoi en une ligne, n'archive rien et arrête-toi. S'il est refusé parce que ce tour n'a pas été lancé par la personne, dis-lui de taper elle-même `/jauge-conso:nouvelle-conversation` puis Entrée.

## 3. La montrer, puis la détacher

1. `mcp__ccd_window__open_session_in` avec l'identifiant reçu et `target` `"focus"` : la nouvelle conversation s'affiche à la place de celle-ci. Si c'est refusé (curseur dans un champ de texte), ne réessaie pas : elle est en haut de la barre latérale.
2. `mcp__ccd_session_mgmt__detach_session` avec le même identifiant : sinon l'archivage de celle-ci l'emporterait aussi, ou serait refusé tant qu'elle travaille.

## 4. Archiver celle-ci

Écris d'abord une ligne : « Nouvelle conversation ouverte : [titre](#identifiant). J'archive celle-ci. » Puis appelle `mcp__ccd_session_mgmt__archive_session` avec `session_id` `"self"` et `reason` « Remplacée par « titre » ». C'est le dernier appel : la conversation s'arrête après lui.

Si l'archivage est refusé (conversation épinglée, refus sur la carte de l'application, travail encore en cours), dis-le en une ligne avec le lien vers la nouvelle conversation, et arrête-toi sans réessayer.
