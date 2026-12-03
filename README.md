# Jauge conso pour Claude Code

Une ligne discrète au-dessus de la zone de saisie de Claude Code, qui affiche en permanence, sans rien cliquer :

- **Conversation X %** : où en est la conversation avant son résumé automatique (100 % = le résumé se déclenche) ;
- **5 h Y %** et **Semaine Z %** : vos limites d'utilisation de l'abonnement Claude, avec le temps restant avant leur remise à zéro (↻) ;
- **(prévu P %)** après la semaine : la part de la semaine déjà écoulée, c'est-à-dire le niveau où vous devriez être pour arriver à 100 % pile au moment de la remise à zéro.

Exemple :

```
Conversation 54 %  ·  Semaine 72 % (prévu 50 %) ↻ 3 j 13 h
```

La ligne reste grise, passe en orange à partir de 80 % ou dès que la semaine a 5 points d'avance sur le rythme prévu, et en rouge à partir de 95 %. Elle s'affiche dans l'application de bureau (onglet Code) comme dans le terminal, et se met à jour toute seule après chaque réponse ; les comptes à rebours avancent chaque minute.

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

A discreet line above the Claude Code prompt that always shows how far the conversation is from auto-compact, plus your 5-hour and weekly plan limits with reset countdowns. Next to the weekly limit, "prévu" is the share of the week already elapsed: the pace that lands you at exactly 100 % when the week resets. Grey by default, orange from 80 % or once the week runs 5 points ahead of that pace, red from 95 %. Install with the commands above.

## Licence

MIT, voir [LICENSE](LICENSE).
