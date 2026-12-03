import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Limite, Mesure } from '../types'

const mesureEnCours = atom({ plugin: 'jauge-conso', key: 'mesure' } as const, null)
const seuilResume = atom({ plugin: 'jauge-conso', key: 'seuilResume' } as const, null)
const maintenant = atom({ plugin: 'jauge-conso', key: 'maintenant' } as const, 0)

const UNE_MINUTE_MS = 60_000
const SEMAINE_MS = 7 * 24 * 60 * UNE_MINUTE_MS
// Points d'avance sur le rythme prévu à partir desquels la bande passe en orange.
const AVANCE_TOLEREE = 5
const SEUIL_ALERTE = 80
const SEUIL_CRITIQUE = 95
const SEPARATEUR = '  ·  '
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

// 100 % = le moment où la conversation est résumée automatiquement.
const pourcentConversation = (mesure: Mesure, seuil: number | null): number | null =>
  seuil !== null && seuil > 0 && mesure.tokens !== null
    ? Math.round((mesure.tokens * 100) / seuil)
    : mesure.pourcentFenetre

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

const couleurPour = (pourcent: number): 'error' | 'warning' | undefined => {
  if (pourcent >= SEUIL_CRITIQUE) {
    return 'error'
  }
  return pourcent >= SEUIL_ALERTE ? 'warning' : undefined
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
    if (usage.context.tokens !== undefined || usage.rateLimits.length > 0) {
      await update($, mesureEnCours, precedente =>
        fusionner(precedente, versMesure(usage.context, usage.rateLimits)),
      )
    }

    // Les comptes à rebours avancent même quand on n'écrit rien.
    $.clock.every(UNE_MINUTE_MS, async () => {
      const t = await $.clock.now()
      await update($, maintenant, () => t)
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

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const mesure = await read($, mesureEnCours)
    if (e.props.hasSurvey || mesure === null) {
      return next(e)
    }

    const seuil = await read($, seuilResume)
    const instant = await read($, maintenant)
    const conversation = pourcentConversation(mesure, seuil)
    const morceaux = [
      ...(conversation === null ? [] : [`${seuil === null ? 'Contexte' : 'Conversation'} ${conversation} %`]),
      ...mesure.limites.map(l => decrireLimite(l, instant)),
    ]
    if (morceaux.length === 0) {
      return next(e)
    }

    const pire = Math.max(conversation ?? 0, ...mesure.limites.map(l => l.percentUsed))
    const enAvance = mesure.limites.some(l => estEnAvance(l, instant))
    const couleur = couleurPour(pire) ?? (enAvance ? 'warning' : undefined)
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box>
        <Text dimColor={couleur === undefined} color={couleur}>
          {morceaux.join(SEPARATEUR)}
        </Text>
      </Box>
    )
  })
}
