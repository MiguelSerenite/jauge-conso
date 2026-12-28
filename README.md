# Jauge conso pour Claude Code

Une ligne discrète au-dessus de la zone de saisie de Claude Code, qui affiche en permanence, sans rien cliquer :

- **Conversation X %** : la taille de la conversation (100 % = le résumé automatique, ou 400 000 tokens s'il vient plus tard). Dès 75 %, cette partie passe en orange et affiche « → nouvelle conversation conseillée » : au-delà, chaque réponse relit un très long historique et consomme beaucoup plus de votre forfait. Ce conseil est un bouton (voir plus bas) ;
- **5 h Y %** et **Semaine Z %** : vos limites d'utilisation de l'abonnement Claude, avec le temps restant avant leur remise à zéro (↻) ;
- **(prévu P %)** après la semaine : la part de la semaine déjà écoulée, c'est-à-dire le niveau où vous devriez être pour arriver à 100 % pile au moment de la remise à zéro ;
- **Crédit épuisé (X € utilisés)**, en rouge et seulement quand le crédit payant ne paie plus : crédit acheté épuisé, ou « Plafond de crédit atteint » si un plafond mensuel est réglé. Tant qu'il reste du crédit, la jauge n'en parle pas ;
- **en vert**, seulement quand il y en a : une réinitialisation gratuite des limites, ou un crédit gratuit (crédit promotionnel, offre de la semaine). Elle disparaît une fois utilisée.

Exemple :

```
Conversation 54 %  ·  Semaine 100 % (prévu 65 %) ↻ 2 j 11 h  ·  Réinitialisation gratuite disponible
```

Chaque partie a sa propre couleur : grise, orange à partir de 80 % (dès 75 % pour la conversation, dès 5 points d'avance sur le rythme prévu pour la semaine), rouge à partir de 95 %. Une semaine à 100 % s'affiche en rouge sans colorer la conversation, qui garde la sienne. Le crédit épuisé s'affiche toujours en rouge. Elle s'affiche dans l'application de bureau (onglet Code) comme dans le terminal, et se met à jour toute seule après chaque réponse ; les comptes à rebours avancent chaque minute.

## Nouvelle conversation en un clic

Dans l'application de bureau (onglet Code), appuyez sur « nouvelle conversation conseillée ». Claude écrit alors un résumé de passation (objectif, ce qui est fait, ce qui reste, les questions en attente), ouvre une nouvelle conversation qui repart de ce résumé et l'affiche à l'écran, puis archive l'ancienne. L'archive se rouvre depuis la liste des conversations archivées.

- Le bouton n'apparaît pas pendant que Claude travaille : le conseil reste affiché en texte, et le bouton revient à la fin de la réponse.
- L'application peut demander de confirmer l'archivage d'un clic, selon le mode d'autorisation.
- Dans un worktree avec des changements non commités, Claude s'arrête et demande d'abord s'il faut les commiter : l'archivage supprimerait le worktree.
- Même procédure en tapant `/jauge-conso:nouvelle-conversation`. Claude ne la lance jamais de lui-même.
- Dans le terminal, où l'application n'est pas là pour ouvrir et archiver les conversations, la commande propose `/compact` à la place.

## Installation

À l'invite d'une session Claude Code dans un terminal :

```
/plugin install jauge-conso --marketplace MiguelSerenite/jauge-conso
```

Répondez `y` pour ajouter la source, puis validez la portée « utilisateur » avec Entrée. La jauge apparaît aussitôt, puis dans chaque nouvelle session.

Depuis un shell :

```bash
claude plugin install jauge-conso --marketplace MiguelSerenite/jauge-conso
```

Dans l'application de bureau, où `/plugin` ne fonctionne pas : cliquez sur **+** à côté de la zone de saisie, puis **Plugins**, **Add marketplace** avec `MiguelSerenite/jauge-conso`, puis **Add plugin**.

## Bon à savoir

- Les chiffres 5 h et Semaine n'apparaissent qu'avec un abonnement Claude, après la première réponse de la session.
- Sans seuil de résumé automatique connu, la ligne affiche « Contexte X % », c'est-à-dire la part de la fenêtre complète du modèle.
- Le module n'envoie rien nulle part : il lit les chiffres que Claude Code fournit déjà, et, en lecture seule, le fichier `.claude.json` du profil utilisé (dans `CLAUDE_CONFIG_DIR` s'il est réglé, sinon `~/.claude.json`) où Claude Code garde les crédits du compte (relu chaque minute ; le chiffre a l'âge de la dernière mise à jour qu'y a faite Claude Code, quelques minutes au plus).
- Tests : `claude plugin test .` dans le dossier du module.

## English

A discreet line above the Claude Code prompt that always shows how long the conversation is (100 % = auto-compact, or 400,000 tokens if that comes first; from 75 % it suggests starting a new conversation, and in the desktop app that suggestion is a button that writes a handoff summary, opens a new conversation from it and archives the old one, also available as `/jauge-conso:nouvelle-conversation`), plus your 5-hour and weekly plan limits with reset countdowns. Next to the weekly limit, "prévu" is the share of the week already elapsed: the pace that lands you at exactly 100 % when the week resets. Each part has its own colour: grey, orange from 80 % (from 75 % for the conversation, or once the week runs 5 points ahead of that pace), red from 95 %; a full week turns only the week red. Only once paid usage credits run out (or a monthly cap is reached) does it show, in red, the amount spent this billing period; while credit remains it says nothing about it. And in green and only while available, a free limit reset or free credit (promotional credit, feature of the week), read from the active profile's `.claude.json` (in `CLAUDE_CONFIG_DIR` when set, otherwise `~/.claude.json`). Install with the commands above.

## Licence

MIT, voir [LICENSE](LICENSE).
