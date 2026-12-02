export type Limite = {
  kind: string
  percentUsed: number
  resetsAt: string | null
}

export type Mesure = {
  tokens: number | null
  fenetre: number
  pourcentFenetre: number | null
  limites: Limite[]
}

declare module 'claude-code' {
  interface PluginState {
    'jauge-conso': {
      mesure: Mesure | null
      seuilResume: number | null
      maintenant: number
    }
  }
}
