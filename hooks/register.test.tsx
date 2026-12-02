import type { SessionMeasureInput } from 'claude-code'
import { expect, test } from 'claude-code/testing'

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
    expect(ligne?.text).toMatch(/Semaine 41 % ↻ 5 j 21 h/)
    expect(ligne?.text).not.toMatch(/spend/)
    await ui.unmount()
  }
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
  expect((await ui.find({ type: 'Text', text: /Conversation/ }))?.text).toMatch(/Conversation 50 %/)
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
