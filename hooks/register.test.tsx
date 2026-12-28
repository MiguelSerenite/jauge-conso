import type { SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { ElementQuery, FoundElement, TestBody } from 'claude-code/testing'

const SURFACES = ['terminal', 'desktop'] as const

const bande = (hasSurvey: boolean) =>
  ({
    plugin: 'jauge-conso',
    component: 'AbovePrompt',
    props: {
      hasSurvey,
      isCollapsed: false,
      isWorking: false,
      maxRows: 4,
      bodyColumns: 120,
      scroll: { offset: 0, bodyRows: 4 },
      view: {},
    },
  }) as const

// La partie de la ligne qui montre ce motif : le Text le plus intérieur qui le contient.
const partie = async (
  ui: { findAll: (query: ElementQuery) => Promise<FoundElement[]> },
  motif: RegExp,
): Promise<FoundElement | undefined> => (await ui.findAll({ type: 'Text', text: motif })).at(-1)

const RELEVE: SessionMeasureInput = {
  context: { tokens: 200_000, window: 1_000_000, percent: 20 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2026-12-02T14:10:00Z' },
    { kind: 'seven_day', percentUsed: 41, resetsAt: '2026-12-08T09:00:00Z' },
    { kind: 'spend_limit', percentUsed: 5 },
  ],
  changed: ['context', 'rateLimits'],
}

const MAINTENANT = Date.parse('2026-12-02T11:55:00Z')

test('affiche le contexte et les deux limites, sur chaque surface', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(RELEVE)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...bande(false), surface })
    const ligne = await ui.find({ type: 'Text', text: /Contexte/ })

    expect(ligne?.text).toMatch(/Contexte 20 %/)
    expect(ligne?.text).toMatch(/5 h 24 % ↻ 2 h 15/)
    expect(ligne?.text).toMatch(/Semaine 41 % \(prévu 16 %\) ↻ 5 j 21 h/)
    expect(ligne?.text).not.toMatch(/5 h 24 % \(prévu/)
    expect(ligne?.text).not.toMatch(/spend/)
    await ui.unmount()
  }
})

test('passe en orange quand la semaine va plus vite que prévu, pas quand elle suit le rythme', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('session.measure', (_, e) => ({ changed: e.changed }))

  // 41 % consommés alors que 16 % de la semaine seulement est passée.
  await $.session.measure(RELEVE)
  const enAvance = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect((await partie(enAvance, /Semaine/))?.props.color).toBe('warning')
  await enAvance.unmount()

  await $.session.measure({
    ...RELEVE,
    rateLimits: [{ kind: 'seven_day', percentUsed: 15, resetsAt: '2026-12-08T09:00:00Z' }],
  })
  const auRythme = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const semaine = await partie(auRythme, /Semaine/)
  expect(semaine?.text).toMatch(/Semaine 15 % \(prévu 16 %\)/)
  expect(semaine?.props.color).toBeUndefined()
  expect(semaine?.props.dimColor).toBe(true)
  await auRythme.unmount()
})

const demarrerAvec = async (
  $: Parameters<TestBody>[0],
  on: Parameters<TestBody>[1],
  tokens: number,
  semaine: number,
  config?: string | Error,
) => {
  if (config !== undefined) {
    on('env.get', () => ({ value: '/Users/test' }))
    on('fs.read', () => {
      if (config instanceof Error) {
        throw config
      }
      return { value: config }
    })
  }
  on('clock.now', () => ({ value: MAINTENANT }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: {
        tokens,
        window: 1_000_000,
        percent: Math.round(tokens / 10_000),
        breakdown: { isAutoCompactEnabled: true, autoCompactThreshold: 400_000 } as never,
      },
      rateLimits: [{ kind: 'seven_day', percentUsed: semaine, resetsAt: '2026-12-08T09:00:00Z' }],
    },
  }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

test('une semaine à 100 % ne colore que la semaine, pas la conversation', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const conversation = await partie(ui, /Conversation/)
  const semaine = await partie(ui, /Semaine/)

  expect(conversation?.text).toMatch(/Conversation 50 %/)
  expect(conversation?.props.color).toBeUndefined()
  expect(conversation?.props.dimColor).toBe(true)
  expect(semaine?.text).toMatch(/Semaine 100 %/)
  expect(semaine?.props.color).toBe('error')
  await ui.unmount()
})

test('une longue conversation passe en orange seule quand la semaine suit le rythme', async ($, on) => {
  await demarrerAvec($, on, 320_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect((await partie(ui, /Conversation/))?.props.color).toBe('warning')
  expect((await partie(ui, /Semaine/))?.props.color).toBeUndefined()
  await ui.unmount()
})

test('les séparateurs restent gris', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const separateurs = (await ui.findAll({ type: 'Text', text: '·' })).filter(s => s.text.trim() === '·')
  expect(separateurs.length).toBeGreaterThan(0)
  for (const s of separateurs) {
    expect(s.props.color).toBeUndefined()
    expect(s.props.dimColor).toBe(true)
  }
  await ui.unmount()
})

test('se rapporte au seuil du résumé automatique quand il est connu', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: {
        tokens: 200_000,
        window: 1_000_000,
        percent: 20,
        breakdown: { isAutoCompactEnabled: true, autoCompactThreshold: 400_000 } as never,
      },
      rateLimits: [],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const ligne = await ui.find({ type: 'Text', text: /Conversation/ })
  expect(ligne?.text).toMatch(/Conversation 50 %/)
  expect(ligne?.text).not.toMatch(/conseillée/)
  await ui.unmount()
})

test('conseille une nouvelle conversation au-delà de 75 % de 400 000 tokens, même si le résumé vient plus tard', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: {
        tokens: 320_000,
        window: 1_000_000,
        percent: 32,
        breakdown: { isAutoCompactEnabled: true, autoCompactThreshold: 970_000 } as never,
      },
      rateLimits: [],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const ligne = await partie(ui, /Conversation/)
  expect(ligne?.text).toMatch(/Conversation 80 % →/)
  expect(ligne?.props.color).toBe('warning')
  expect((await ui.find({ type: 'Button', key: BOUTON_RELANCE }))?.text).toMatch(/nouvelle conversation conseillée/)
  await ui.unmount()
})

const BOUTON_RELANCE = 'nouvelle-conversation'
const COMMANDE_RELANCE = 'jauge-conso:nouvelle-conversation'

const commandesDuMod = (on: Parameters<TestBody>[1], noms: readonly string[]): string[] => {
  const lancees: string[] = []
  on('command.list', () => ({
    value: noms.map(name => ({ name, description: '', source: 'plugin' as const, plugin: 'jauge-conso' })),
  }))
  on('command.run', (_, e) => {
    lancees.push(e.command)
    return { text: '' }
  })
  return lancees
}

const bandeEnTravail = { ...bande(false), props: { ...bande(false).props, isWorking: true } }

test('le conseil de nouvelle conversation est un bouton, de la couleur de la conversation', async ($, on) => {
  await demarrerAvec($, on, 390_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const bouton = await ui.find({ type: 'Button', key: BOUTON_RELANCE })
  expect(bouton?.text).toMatch(/nouvelle conversation conseillée/)
  expect((await partie(ui, /nouvelle conversation conseillée/))?.props.color).toBe('error')
  expect((await partie(ui, /Conversation 98 %/))?.props.color).toBe('error')
  await ui.unmount()
})

test('pas de bouton tant que la conversation n’a pas besoin d’être relancée', async ($, on) => {
  await demarrerAvec($, on, 200_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: BOUTON_RELANCE })).toBeUndefined()
  await ui.unmount()
})

test('un appui lance une seule fois la commande nouvelle-conversation du mod', async ($, on) => {
  const lancees = commandesDuMod(on, ['compact', COMMANDE_RELANCE])
  await demarrerAvec($, on, 390_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  await ui.press({ key: BOUTON_RELANCE })
  expect(lancees).toEqual([COMMANDE_RELANCE])
  await ui.unmount()

  const apres = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await apres.find({ type: 'Button', key: BOUTON_RELANCE })).toBeUndefined()
  expect((await partie(apres, /en préparation/))?.text).toMatch(/nouvelle conversation en préparation/)
  await apres.unmount()
})

test('le bouton revient si la conversation continue après la relance', async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  commandesDuMod(on, [COMMANDE_RELANCE])
  await demarrerAvec($, on, 390_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  await ui.press({ key: BOUTON_RELANCE })
  await ui.unmount()
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't1', reason: 'answer' })

  const apres = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await apres.find({ type: 'Button', key: BOUTON_RELANCE })).toBeDefined()
  await apres.unmount()
})

test('pas de bouton pendant que Claude travaille, le conseil reste affiché', async ($, on) => {
  await demarrerAvec($, on, 390_000, 15)

  const ui = await $.ui.mount({ ...bandeEnTravail, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: BOUTON_RELANCE })).toBeUndefined()
  expect((await partie(ui, /Conversation/))?.text).toMatch(/Conversation 98 % → nouvelle conversation conseillée/)
  await ui.unmount()
})

test('commande introuvable : un message le dit et le bouton reste disponible', async ($, on) => {
  const messages: string[] = []
  on('ui.toast', (_, e) => {
    messages.push(e.text)
    return { value: undefined }
  })
  const lancees = commandesDuMod(on, ['compact'])
  await demarrerAvec($, on, 390_000, 15)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  await ui.press({ key: BOUTON_RELANCE })
  await ui.unmount()
  expect(lancees).toEqual([])
  expect(messages.join(' ')).toMatch(/introuvable/)

  const apres = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await apres.find({ type: 'Button', key: BOUTON_RELANCE })).toBeDefined()
  await apres.unmount()
})

test('laisse la place à un sondage', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(RELEVE)

  const ui = await $.ui.mount({ ...bande(true), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Contexte/ })).toBeFalsy()
  await ui.unmount()
})

const ORG = 'org-test'
const RECENT = MAINTENANT - 60_000
const HUIT_JOURS_MS = 8 * 24 * 60 * 60_000

const configAvec = (utilisation: object, autres: object = {}): string =>
  JSON.stringify({
    oauthAccount: { organizationUuid: ORG },
    cachedUsageUtilization: { fetchedAtMs: RECENT, utilization: utilisation },
    ...autres,
  })

const pass = (restants: number, horodatage = RECENT) => ({
  passesEligibilityCache: {
    [ORG]: {
      eligible: true,
      remaining_passes: restants,
      referrer_reward: { amount_minor_units: 1000, currency: 'EUR' },
      timestamp: horodatage,
    },
  },
})

const offreDeLaSemaine = (accordee: boolean) => ({
  fotwEligibilityCache: {
    [ORG]: {
      agents: {
        info: { available: true, eligible: true, granted: accordee, amount_minor_units: 2500, currency: 'EUR' },
        timestamp: RECENT,
      },
    },
  },
})

const partiesVertes = async (ui: { findAll: (query: ElementQuery) => Promise<FoundElement[]> }) =>
  (await ui.findAll({ type: 'Text' })).filter(t => t.props.color === 'success').map(t => t.text)

test('affiche en vert les crédits offerts encore disponibles, et eux seuls (jamais les pass invités)', async ($, on) => {
  const config = configAvec(
    {
      promo_credits: [
        { program_id: 'hiver', label: 'Crédit d’hiver', utilization: 40, resets_at: null },
        { program_id: 'model_promo_fable', label: 'Fable', utilization: 0, resets_at: null },
        { program_id: 'fini', label: 'Épuisé', utilization: 100, resets_at: null },
      ],
      cinder_cove: { utilization: 100, resets_at: null },
    },
    { ...pass(3), ...offreDeLaSemaine(false) },
  )
  await demarrerAvec($, on, 200_000, 15, config)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const vertes = await partiesVertes(ui)

  expect(vertes).toEqual([
    'Crédit offert : Crédit d’hiver (60 % restant)',
    'Fonctionnalité de la semaine : 25 € offerts',
  ])
  expect((await partie(ui, /Conversation/))?.props.color).toBeUndefined()
  await ui.unmount()
})

// Chaque profil Claude a son propre .claude.json : dans CLAUDE_CONFIG_DIR quand il est réglé, sinon dans HOME.
const CREDIT_DU_PROFIL_PAR_DEFAUT = 'Crédit offert : Compte par défaut'
const CREDIT_DU_SECOND_PROFIL = 'Crédit offert : Second compte'
const creditNomme = (label: string) =>
  configAvec({ promo_credits: [{ program_id: 'hiver', label, utilization: 0, resets_at: null }] })
const FICHIERS_DES_PROFILS: Readonly<Record<string, string>> = {
  '/Users/test/.claude.json': creditNomme('Compte par défaut'),
  '/Users/test/.claude-me/.claude.json': creditNomme('Second compte'),
}

for (const { cas, dossier, attendu } of [
  { cas: 'du profil réglé par CLAUDE_CONFIG_DIR', dossier: '/Users/test/.claude-me', attendu: [CREDIT_DU_SECOND_PROFIL] },
  { cas: 'du profil par défaut sans CLAUDE_CONFIG_DIR', dossier: undefined, attendu: [CREDIT_DU_PROFIL_PAR_DEFAUT] },
  { cas: 'du profil par défaut quand CLAUDE_CONFIG_DIR est vide', dossier: '', attendu: [CREDIT_DU_PROFIL_PAR_DEFAUT] },
  { cas: 'd’aucun autre compte quand le fichier du profil manque', dossier: '/Users/test/absent', attendu: [] },
]) {
  test(`lit les crédits ${cas}`, async ($, on) => {
    on('env.get', (_, e) => ({ value: e.name === 'CLAUDE_CONFIG_DIR' ? dossier : '/Users/test' }))
    on('fs.read', (_, e) => {
      const contenu = FICHIERS_DES_PROFILS[e.path]
      if (contenu === undefined) {
        throw new Error('ENOENT')
      }
      return { value: contenu }
    })
    await demarrerAvec($, on, 200_000, 15)

    const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
    expect(await partiesVertes(ui)).toEqual(attendu)
    await ui.unmount()
  })
}

test('un crédit offert disparaît une fois utilisé', async ($, on) => {
  const config = configAvec(
    { promo_credits: [{ program_id: 'hiver', label: 'Crédit d’hiver', utilization: 100, resets_at: null }] },
    { ...pass(0), ...offreDeLaSemaine(true) },
  )
  await demarrerAvec($, on, 200_000, 15, config)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partiesVertes(ui)).toEqual([])
  expect(await partie(ui, /Conversation 50 %/)).toBeTruthy()
  await ui.unmount()
})

test('une offre de la semaine déjà réclamée disparaît aussi', async ($, on) => {
  const config = configAvec({}, { ...offreDeLaSemaine(false), fotwClaimedFeatures: { [ORG]: ['agents'] } })
  await demarrerAvec($, on, 200_000, 15, config)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partiesVertes(ui)).toEqual([])
  await ui.unmount()
})

test('ignore ce que Claude Code a relevé il y a plus de 7 jours', async ($, on) => {
  const config = JSON.stringify({
    oauthAccount: { organizationUuid: ORG },
    cachedUsageUtilization: {
      fetchedAtMs: MAINTENANT - HUIT_JOURS_MS,
      utilization: { promo_credits: [{ program_id: 'hiver', label: 'Vieux', utilization: 0, resets_at: null }] },
    },
    ...pass(3, MAINTENANT - HUIT_JOURS_MS),
  })
  await demarrerAvec($, on, 200_000, 15, config)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partiesVertes(ui)).toEqual([])
  await ui.unmount()
})

test('sans fichier de réglages lisible, la jauge s’affiche sans mention', async ($, on) => {
  await demarrerAvec($, on, 200_000, 15, new Error('ENOENT'))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partie(ui, /Conversation 50 %/)).toBeTruthy()
  expect(await partiesVertes(ui)).toEqual([])
  await ui.unmount()
})

const depense = (centimes: number, autres: object = {}, supplement: object = {}) => ({
  spend: { used: { amount_minor: centimes, currency: 'EUR', exponent: 2 }, enabled: true, limit: null, balance: null, ...autres },
  extra_usage: {
    is_enabled: true,
    monthly_limit: null,
    used_credits: centimes,
    currency: 'EUR',
    disabled_reason: null,
    spend_limit_reached: false,
    credits_can_pay: 'yes',
    ...supplement,
  },
})

const PARTIE_CREDIT = /Crédit (utilisé|épuisé)|Plafond de crédit/
const CREDIT_EPUISE = { cachedExtraUsageDisabledReason: 'out_of_credits' }

test('n’affiche pas le crédit utilisé tant qu’il reste du crédit', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100, configAvec(depense(53_139), { cachedExtraUsageDisabledReason: null }))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partie(ui, PARTIE_CREDIT)).toBeUndefined()
  await ui.unmount()
})

test('affiche en rouge le crédit utilisé, avec son montant, quand il n’en reste plus', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100, configAvec(depense(53_139), CREDIT_EPUISE))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const credit = await partie(ui, PARTIE_CREDIT)
  expect(credit?.text).toBe('Crédit épuisé (531,39 € utilisés)')
  expect(credit?.props.color).toBe('error')
  await ui.unmount()
})

test('reconnaît aussi le crédit épuisé dans le relevé d’utilisation', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100, configAvec(depense(53_139, {}, { disabled_reason: 'out_of_credits' })))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect((await partie(ui, PARTIE_CREDIT))?.text).toBe('Crédit épuisé (531,39 € utilisés)')
  await ui.unmount()
})

test('un plafond mensuel atteint s’affiche en rouge, avec le montant', async ($, on) => {
  const plafond = { limit: { amount_minor: 50_000, currency: 'EUR', exponent: 2 } }
  await demarrerAvec($, on, 200_000, 100, configAvec(depense(50_000, plafond, { spend_limit_reached: true })))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  const credit = await partie(ui, PARTIE_CREDIT)
  expect(credit?.text).toBe('Plafond de crédit atteint (500 € utilisés)')
  expect(credit?.props.color).toBe('error')
  await ui.unmount()
})

test('rien quand l’usage supplémentaire est coupé pour une autre raison que le crédit', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100, configAvec(depense(53_139), { cachedExtraUsageDisabledReason: 'org_level_disabled' }))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partie(ui, PARTIE_CREDIT)).toBeUndefined()
  await ui.unmount()
})

test('n’affiche pas de crédit quand l’usage supplémentaire est coupé et vide', async ($, on) => {
  const coupe = {
    spend: { used: { amount_minor: 0, currency: 'EUR', exponent: 2 }, enabled: false },
    extra_usage: { is_enabled: false, used_credits: 0, currency: 'EUR' },
  }
  await demarrerAvec($, on, 200_000, 15, configAvec(coupe))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partie(ui, PARTIE_CREDIT)).toBeUndefined()
  await ui.unmount()
})

const DANS_UN_JOUR = new Date(MAINTENANT + 24 * 60 * 60_000).toISOString()

const remise = (restantes: number, autres: object = {}) => ({
  cedar_ember: {
    eligible: true,
    grants: [{ id: 'g1', resets_total: 1, resets_left: restantes, paused: false, ends_at: DANS_UN_JOUR, ...autres }],
  },
})

test('affiche en vert la réinitialisation gratuite quand elle est disponible', async ($, on) => {
  await demarrerAvec($, on, 200_000, 100, configAvec(remise(1)))

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partiesVertes(ui)).toEqual(['Réinitialisation gratuite disponible'])
  await ui.unmount()
})

const REMISES_INDISPONIBLES = [
  ['utilisée', remise(0)],
  ['en pause', remise(1, { paused: true })],
  ['expirée', remise(1, { ends_at: new Date(MAINTENANT - 60_000).toISOString() })],
] as const

for (const [etat, statut] of REMISES_INDISPONIBLES) {
  test(`la réinitialisation disparaît une fois ${etat}`, async ($, on) => {
    await demarrerAvec($, on, 200_000, 100, configAvec(statut))

    const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
    expect(await partiesVertes(ui)).toEqual([])
    await ui.unmount()
  })
}

test('reconnaît aussi la réinitialisation relevée par Claude Code en terminal', async ($, on) => {
  const config = JSON.stringify({
    oauthAccount: { organizationUuid: ORG, accountUuid: 'compte-test' },
    unusedLimitResetStatusCache: {
      accountUuid: 'compte-test',
      holdsUnusedReset: true,
      checkedAt: RECENT,
      validUntil: MAINTENANT + 60 * 60_000,
    },
  })
  await demarrerAvec($, on, 200_000, 100, config)

  const ui = await $.ui.mount({ ...bande(false), surface: 'desktop' })
  expect(await partiesVertes(ui)).toEqual(['Réinitialisation gratuite disponible'])
  await ui.unmount()
})
