# Jauge conso pour Claude Code

Une ligne discrète au-dessus de la zone de saisie de Claude Code, qui affiche en permanence, sans rien cliquer :

- **Conversation X %** : la taille de la conversation (100 % = le résumé automatique, ou 400 000 tokens s'il vient plus tard). Dès 75 %, cette partie passe en orange et affiche « → nouvelle conversation conseillée » : au-delà, chaque réponse relit un très long historique et consomme beaucoup plus de votre forfait ;
- **5 h Y %** et **Semaine Z %** : vos limites d'utilisation de l'abonnement Claude, avec le temps restant avant leur remise à zéro (↻) ;
- **(prévu P %)** après la semaine : la part de la semaine déjà écoulée, c'est-à-dire le niveau où vous devriez être pour arriver à 100 % pile au moment de la remise à zéro.

Exemple :

```
Conversation 54 %  ·  Semaine 72 % (prévu 50 %) ↻ 3 j 13 h
```

Chaque partie a sa propre couleur : grise, orange à partir de 80 % (dès 75 % pour la conversation, dès 5 points d'avance sur le rythme prévu pour la semaine), rouge à partir de 95 %. Une semaine à 100 % s'affiche en rouge sans colorer la conversation, qui garde la sienne. Elle s'affiche dans l'application de bureau (onglet Code) comme dans le terminal, et se met à jour toute seule après chaque réponse ; les comptes à rebours avancent chaque minute.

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
- Le module n'envoie rien nulle part : il lit les chiffres que Claude Code fournit déjà.
- Tests : `claude plugin test .` dans le dossier du module.

## English

A discreet line above the Claude Code prompt that always shows how long the conversation is (100 % = auto-compact, or 400,000 tokens if that comes first; from 75 % it suggests starting a new conversation), plus your 5-hour and weekly plan limits with reset countdowns. Next to the weekly limit, "prévu" is the share of the week already elapsed: the pace that lands you at exactly 100 % when the week resets. Each part has its own colour: grey, orange from 80 % (from 75 % for the conversation, or once the week runs 5 points ahead of that pace), red from 95 %; a full week turns only the week red. Install with the commands above.

## Licence

MIT, voir [LICENSE](LICENSE).
