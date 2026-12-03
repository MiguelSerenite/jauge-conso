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
) => {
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
  expect(ligne?.text).toMatch(/Conversation 80 % → nouvelle conversation conseillée/)
  expect(ligne?.props.color).toBe('warning')
  await ui.unmount()
})

test('laisse la place à un sondage', async ($, on) => {
  on('clock.now', () => ({ value: MAINTENANT }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(RELEVE)

  const ui = await $.ui.mount({ ...bande(true), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Contexte/ })).toBeFalsy()
  await ui.unmount()
})
