export type Limite = {
  kind: string
  percentUsed: number
  resetsAt: string | null
}

// Un crédit gratuit encore disponible, tel que la jauge l'affiche.
export type Gratuite = {
  cle: string
  texte: string
}

// Le crédit payant quand il ne paie plus, et ce qui a été dépensé, en unités mineures (centimes) de sa devise.
export type CreditEpuise = {
  raison: 'credit-epuise' | 'plafond-atteint'
  depense: { consomme: number; devise: string; decimales: number } | null
}

export type Credits = {
  gratuites: Gratuite[]
  // Null tant qu'il reste du crédit : la jauge n'en parle alors pas.
  creditEpuise: CreditEpuise | null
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
      credits: Credits
      // Vrai entre l'appui sur « nouvelle conversation conseillée » et la fin du tour qu'il lance.
      relance: boolean
    }
  }
}
