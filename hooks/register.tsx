import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { CreditEpuise, Credits, Gratuite, Limite, Mesure } from '../types'
import { decrireCreditEpuise, lireCredits } from './credits.js'

const mesureEnCours = atom({ plugin: 'jauge-conso', key: 'mesure' } as const, null)
const seuilResume = atom({ plugin: 'jauge-conso', key: 'seuilResume' } as const, null)
const maintenant = atom({ plugin: 'jauge-conso', key: 'maintenant' } as const, 0)
const AUCUN_CREDIT: Credits = { gratuites: [], creditEpuise: null }
const creditsConnus = atom({ plugin: 'jauge-conso', key: 'credits' } as const, AUCUN_CREDIT)
const relanceDemandee = atom({ plugin: 'jauge-conso', key: 'relance' } as const, false)

const UNE_MINUTE_MS = 60_000
const SEMAINE_MS = 7 * 24 * 60 * UNE_MINUTE_MS
// Points d'avance sur le rythme prévu à partir desquels la bande passe en orange.
const AVANCE_TOLEREE = 5
// Au-delà de cette taille, chaque étape relit un très long historique : la conversation est à 100 % au plus tard ici.
const TAILLE_MAX_CONSEILLEE = 400_000
// À partir de ce niveau, la bande conseille d'ouvrir une nouvelle conversation.
const SEUIL_RELANCE = 75
const SEUIL_ALERTE = 80
const SEUIL_CRITIQUE = 95
const SEPARATEUR = '  ·  '
// Claude Code y garde, et met à jour toutes les quelques minutes, les crédits du compte.
const FICHIER_REGLAGES = '.claude.json'
const CONSEIL_RELANCE = 'nouvelle conversation conseillée'
const RELANCE_EN_COURS = 'nouvelle conversation en préparation…'
const BOUTON_RELANCE = 'nouvelle-conversation'
// La compétence du mod (skills/nouvelle-conversation) : résumé, nouvelle conversation, archivage de celle-ci.
const COMMANDE_RELANCE = 'nouvelle-conversation'
const NOM_DU_MOD = 'jauge-conso'
const LIBELLES_LIMITES: Readonly<Record<string, string>> = {
  five_hour: '5 h',
  seven_day: 'Semaine',
}

const versMesure = (
  context: SessionContextUsage,
  rateLimits: readonly SessionRateLimit[],
): Mesure => ({
  tokens: context.tokens ?? null,
  fenetre: context.window,
  pourcentFenetre: context.percent ?? null,
  limites: rateLimits
    .filter(limite => limite.kind in LIBELLES_LIMITES)
    .map(limite => ({
      kind: limite.kind,
      percentUsed: limite.percentUsed,
      resetsAt: limite.resetsAt ?? null,
    })),
})

// Les limites ne sont pas toujours renvoyées : on garde les dernières connues.
const fusionner = (precedente: Mesure | null, nouvelle: Mesure): Mesure =>
  nouvelle.limites.length === 0 && precedente !== null
    ? { ...nouvelle, limites: precedente.limites }
    : nouvelle

// 100 % = le résumé automatique, ou 400 000 tokens s'il vient plus tard.
const pourcentConversation = (mesure: Mesure, seuil: number | null): number | null =>
  seuil !== null && seuil > 0 && mesure.tokens !== null
    ? Math.round((mesure.tokens * 100) / Math.min(seuil, TAILLE_MAX_CONSEILLEE))
    : mesure.pourcentFenetre

const decrireConversation = (pourcent: number, seuilConnu: boolean): string =>
  `${seuilConnu ? 'Conversation' : 'Contexte'} ${pourcent} %`

const formaterDelai = (ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / UNE_MINUTE_MS))
  if (minutes < 60) {
    return `${minutes} min`
  }
  const heures = Math.floor(minutes / 60)
  if (heures < 24) {
    return `${heures} h ${String(minutes % 60).padStart(2, '0')}`
  }
  return `${Math.floor(heures / 24)} j ${heures % 24} h`
}

const delaiAvantRemise = (resetsAt: string | null, instant: number): number | null => {
  const remise = resetsAt === null ? Number.NaN : Date.parse(resetsAt) - instant
  return Number.isFinite(remise) && instant > 0 ? remise : null
}

// Part de la semaine déjà écoulée : le niveau à atteindre maintenant pour finir à 100 % pile à la remise à zéro.
const pourcentPrevu = (limite: Limite, instant: number): number | null => {
  const remise = limite.kind === 'seven_day' ? delaiAvantRemise(limite.resetsAt, instant) : null
  if (remise === null) {
    return null
  }
  return Math.round(Math.min(100, Math.max(0, 100 * (1 - remise / SEMAINE_MS))))
}

const estEnAvance = (limite: Limite, instant: number): boolean => {
  const prevu = pourcentPrevu(limite, instant)
  return prevu !== null && limite.percentUsed - prevu >= AVANCE_TOLEREE
}

const decrireLimite = (limite: Limite, instant: number): string => {
  const prevu = pourcentPrevu(limite, instant)
  const base = `${LIBELLES_LIMITES[limite.kind]} ${Math.round(limite.percentUsed)} %`
  const avecRythme = prevu === null ? base : `${base} (prévu ${prevu} %)`
  const remise = delaiAvantRemise(limite.resetsAt, instant)
  return remise === null ? avecRythme : `${avecRythme} ↻ ${formaterDelai(remise)}`
}

type Couleur = 'error' | 'warning' | 'success'

// Une partie de la ligne, colorée d'après ses seuls chiffres ; `conseil` y ajoute « → nouvelle conversation ».
type Morceau = {
  cle: string
  texte: string
  couleur: Couleur | undefined
  conseil?: true
}

// Ce que la ligne dessine : des bouts de texte, et le bouton de relance quand il peut servir.
type Piece = {
  genre: 'texte' | 'bouton'
  cle: string
  texte: string
  couleur: Couleur | undefined
}

type Groupe = { genre: 'textes'; pieces: Piece[] } | { genre: 'bouton'; piece: Piece }

// « disponible » : bouton ; « occupee » : Claude travaille, conseil en texte ; « en-cours » : appui déjà fait.
type EtatRelance = 'disponible' | 'occupee' | 'en-cours'

// Rouge dès 95 %, orange dès 80 %, ou plus tôt quand la partie a son propre signal d'alerte.
const couleurPour = (pourcent: number, alerteAnticipee: boolean): 'error' | 'warning' | undefined => {
  if (pourcent >= SEUIL_CRITIQUE) {
    return 'error'
  }
  return pourcent >= SEUIL_ALERTE || alerteAnticipee ? 'warning' : undefined
}

const morceauConversation = (pourcent: number, seuilConnu: boolean): Morceau => {
  const conseil = seuilConnu && pourcent >= SEUIL_RELANCE
  return {
    cle: 'conversation',
    texte: decrireConversation(pourcent, seuilConnu),
    couleur: couleurPour(pourcent, conseil),
    ...(conseil ? { conseil: true as const } : {}),
  }
}

const morceauLimite = (limite: Limite, instant: number): Morceau => ({
  cle: limite.kind,
  texte: decrireLimite(limite, instant),
  couleur: couleurPour(limite.percentUsed, estEnAvance(limite, instant)),
})

// Le crédit payant n'apparaît que quand il ne paie plus : en rouge, puisqu'il faut agir.
const morceauCreditEpuise = (credit: CreditEpuise): Morceau => ({
  cle: 'credit-epuise',
  texte: decrireCreditEpuise(credit),
  couleur: 'error',
})

const morceauGratuite = (gratuite: Gratuite): Morceau => ({ ...gratuite, couleur: 'success' })

const morceauxMesure = (mesure: Mesure, seuil: number | null, instant: number): Morceau[] => {
  const conversation = pourcentConversation(mesure, seuil)
  return [
    ...(conversation === null ? [] : [morceauConversation(conversation, seuil !== null)]),
    ...mesure.limites.map(l => morceauLimite(l, instant)),
  ]
}

// Fichier absent, illisible ou en cours d'écriture : null, et la jauge garde les derniers crédits connus.
const lireCreditsDuCompte = async ($: EngineInterface, instant: number): Promise<Credits | null> => {
  try {
    // Un second profil Claude (CLAUDE_CONFIG_DIR) garde ce fichier dans son propre dossier ; vide = non réglé.
    const dossier = (await $.env.get('CLAUDE_CONFIG_DIR')) || (await $.env.get('HOME'))
    return dossier === undefined ? null : lireCredits(await $.fs.read(`${dossier}/${FICHIER_REGLAGES}`), instant)
  } catch {
    return null
  }
}

const releverCredits = async ($: EngineInterface, instant: number): Promise<void> => {
  const credits = await lireCreditsDuCompte($, instant)
  if (credits !== null) {
    await update($, creditsConnus, () => credits)
  }
}

const etatRelance = (demandee: boolean, claudeTravaille: boolean): EtatRelance => {
  if (demandee) {
    return 'en-cours'
  }
  return claudeTravaille ? 'occupee' : 'disponible'
}

const piecesDuMorceau = (m: Morceau, etat: EtatRelance): Piece[] => {
  const texte: Piece = { genre: 'texte', cle: m.cle, texte: m.texte, couleur: m.couleur }
  if (m.conseil !== true) {
    return [texte]
  }
  if (etat === 'disponible') {
    return [
      { ...texte, texte: `${m.texte} → ` },
      { genre: 'bouton', cle: BOUTON_RELANCE, texte: CONSEIL_RELANCE, couleur: m.couleur },
    ]
  }
  return [{ ...texte, texte: `${m.texte} → ${etat === 'en-cours' ? RELANCE_EN_COURS : CONSEIL_RELANCE}` }]
}

const piecesDeLaLigne = (morceaux: readonly Morceau[], etat: EtatRelance): Piece[] =>
  morceaux.flatMap((m, i) => [
    ...(i === 0 ? [] : [{ genre: 'texte' as const, cle: `separateur-${i}`, texte: SEPARATEUR, couleur: undefined }]),
    ...piecesDuMorceau(m, etat),
  ])

// Les bouts de texte qui se suivent restent dans un seul Text, pour que la ligne passe à la ligne comme un texte.
const grouper = (pieces: readonly Piece[]): Groupe[] =>
  pieces.reduce<Groupe[]>((groupes, piece) => {
    const dernier = groupes.at(-1)
    if (piece.genre === 'bouton') {
      return [...groupes, { genre: 'bouton', piece }]
    }
    return dernier?.genre === 'textes'
      ? [...groupes.slice(0, -1), { genre: 'textes', pieces: [...dernier.pieces, piece] }]
      : [...groupes, { genre: 'textes', pieces: [piece] }]
  }, [])

const trouverCommandeRelance = async ($: EngineInterface): Promise<string | undefined> =>
  (await $.command.list()).find(
    c => c.name === `${NOM_DU_MOD}:${COMMANDE_RELANCE}` || (c.plugin === NOM_DU_MOD && c.name.endsWith(COMMANDE_RELANCE)),
  )?.name

// L'appui lance la compétence du mod, comme si Miguel tapait /jauge-conso:nouvelle-conversation.
const relancer = async ($: EngineInterface): Promise<void> => {
  if (await read($, relanceDemandee)) {
    return
  }
  await update($, relanceDemandee, () => true)
  try {
    const commande = await trouverCommandeRelance($)
    if (commande === undefined) {
      throw new Error(`la commande /${NOM_DU_MOD}:${COMMANDE_RELANCE} est introuvable (essaie /reload-plugins)`)
    }
    await $.command.run({ command: commande })
  } catch (erreur) {
    await update($, relanceDemandee, () => false)
    $.ui.toast(`Nouvelle conversation impossible : ${erreur instanceof Error ? erreur.message : String(erreur)}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultat = await next(e)
    const usage = await $.session.usage({ breakdown: 'summary' })
    const detail = usage.context.breakdown
    const seuil = detail?.isAutoCompactEnabled ? (detail.autoCompactThreshold ?? null) : null
    const instant = await $.clock.now()

    await update($, seuilResume, () => seuil)
    await update($, maintenant, () => instant)
    await releverCredits($, instant)
    if (usage.context.tokens !== undefined || usage.rateLimits.length > 0) {
      await update($, mesureEnCours, precedente =>
        fusionner(precedente, versMesure(usage.context, usage.rateLimits)),
      )
    }

    // Les comptes à rebours et le crédit consommé avancent même quand on n'écrit rien.
    $.clock.every(UNE_MINUTE_MS, async () => {
      const t = await $.clock.now()
      await update($, maintenant, () => t)
      await releverCredits($, t)
    })

    return resultat
  })

  on('session.measure', async ($, e, next) => {
    const instant = await $.clock.now()
    await update($, mesureEnCours, precedente =>
      fusionner(precedente, versMesure(e.context, e.rateLimits)),
    )
    await update($, maintenant, () => instant)

    return next(e)
  })

  // Si la conversation continue après la relance (archivage refusé, question posée), le bouton revient.
  on('turn.complete', async ($, e, next) => {
    const resultat = await next(e)
    if (e.agentId === undefined) {
      await update($, relanceDemandee, () => false)
    }
    return resultat
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const mesure = await read($, mesureEnCours)
    const seuil = await read($, seuilResume)
    const instant = await read($, maintenant)
    const { gratuites, creditEpuise } = await read($, creditsConnus)
    const morceaux = [
      ...(mesure === null ? [] : morceauxMesure(mesure, seuil, instant)),
      // Test de vérité : un état gardé par la version précédente du mod n'a pas encore ce champ.
      ...(creditEpuise ? [morceauCreditEpuise(creditEpuise)] : []),
      ...gratuites.map(morceauGratuite),
    ]
    if (morceaux.length === 0) {
      return next(e)
    }

    const etat = etatRelance(await read($, relanceDemandee), e.props.isWorking)
    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box>
        {grouper(piecesDeLaLigne(morceaux, etat)).map((groupe, n) =>
          groupe.genre === 'bouton' ? (
            <Button key={groupe.piece.cle} plain dimColor={groupe.piece.couleur === undefined} onPress={() => relancer($)}>
              <Text color={groupe.piece.couleur} dimColor={groupe.piece.couleur === undefined}>
                {groupe.piece.texte}
              </Text>
            </Button>
          ) : (
            <Text key={`textes-${n}`}>
              {groupe.pieces.map(p => (
                <Text key={p.cle} dimColor={p.couleur === undefined} color={p.couleur}>
                  {p.texte}
                </Text>
              ))}
            </Text>
          ),
        )}
      </Box>
    )
  })
}
