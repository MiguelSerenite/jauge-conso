import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Mesure } from '../types'

const mesureEnCours = atom({ plugin: 'jauge-conso', key: 'mesure' } as const, null)
const seuilResume = atom({ plugin: 'jauge-conso', key: 'seuilResume' } as const, null)
const maintenant = atom({ plugin: 'jauge-conso', key: 'maintenant' } as const, 0)

const UNE_MINUTE_MS = 60_000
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

const decrireLimite = (kind: string, pourcent: number, resetsAt: string | null, instant: number): string => {
  const base = `${LIBELLES_LIMITES[kind]} ${Math.round(pourcent)} %`
  const remise = resetsAt === null ? Number.NaN : Date.parse(resetsAt) - instant
  return Number.isFinite(remise) && instant > 0 ? `${base} ↻ ${formaterDelai(remise)}` : base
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
      ...mesure.limites.map(l => decrireLimite(l.kind, l.percentUsed, l.resetsAt, instant)),
    ]
    if (morceaux.length === 0) {
      return next(e)
    }

    const pire = Math.max(conversation ?? 0, ...mesure.limites.map(l => l.percentUsed))
    const couleur = couleurPour(pire)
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
