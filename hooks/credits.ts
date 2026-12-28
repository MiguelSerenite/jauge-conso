import type { CreditEpuise, Credits, Gratuite } from '../types'

// Au-delà, un relevé de Claude Code est trop vieux pour être affiché.
const PERIME_APRES_MS = 7 * 24 * 60 * 60_000
// Claude Code lui-même ne montre pas ce programme parmi les crédits offerts.
const PROGRAMME_IGNORE = 'model_promo_fable'
const AVIS_EPUISES: ReadonlySet<string> = new Set(['used_up', 'ended'])
const SYMBOLES: Readonly<Record<string, string>> = { EUR: '€', USD: '$', GBP: '£' }
const DECIMALES_PAR_DEFAUT = 2
// Claude Code ne se fie pas plus longtemps à son propre relevé d'une réinitialisation gratuite.
const VALIDITE_REMISE_MS = 3 * 24 * 60 * 60_000

type Objet = Readonly<Record<string, unknown>>

const objet = (valeur: unknown): Objet =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur) ? (valeur as Objet) : {}

const nombre = (valeur: unknown): number | null =>
  typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null

const texte = (valeur: unknown): string | null =>
  typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : null

const liste = (valeur: unknown): readonly unknown[] => (Array.isArray(valeur) ? valeur : [])

const estFrais = (horodatage: unknown, instant: number): boolean => {
  const moment = nombre(horodatage)
  return moment !== null && instant - moment <= PERIME_APRES_MS
}

export const formaterMontant = (
  unitesMineures: number,
  devise: string,
  decimales: number = DECIMALES_PAR_DEFAUT,
): string => {
  const valeur = unitesMineures / 10 ** decimales
  const chiffre = Number.isInteger(valeur) ? String(valeur) : valeur.toFixed(decimales).replace('.', ',')
  return `${chiffre} ${SYMBOLES[devise] ?? devise}`
}

const montant = (source: Objet): string | null => {
  const unites = nombre(source.amount_minor_units)
  const devise = texte(source.currency)
  return unites !== null && devise !== null ? formaterMontant(unites, devise) : null
}

// --- Crédits offerts -------------------------------------------------------

// Un crédit dont on connaît l'usage et qui n'est pas épuisé.
const restePourcent = (credit: Objet): number | null => {
  const utilise = nombre(credit.utilization)
  return utilise !== null && utilise < 100 ? Math.round(100 - utilise) : null
}

const suffixeRestant = (reste: number): string => (reste < 100 ? ` (${reste} % restant)` : '')

const creditsPromo = (utilisation: Objet): Gratuite[] =>
  liste(utilisation.promo_credits).flatMap(brut => {
    const credit = objet(brut)
    const programme = texte(credit.program_id)
    const libelle = texte(credit.label)
    const reste = restePourcent(credit)
    const avis = texte(objet(credit.notice).kind)
    const estEpuise = avis !== null && AVIS_EPUISES.has(avis)
    if (programme === null || programme === PROGRAMME_IGNORE || libelle === null || reste === null || estEpuise) {
      return []
    }
    return [{ cle: `promo-${programme}`, texte: `Crédit offert : ${libelle}${suffixeRestant(reste)}` }]
  })

const creditNomme = (credit: Objet, cle: string, libelleParDefaut: string): Gratuite[] => {
  const reste = restePourcent(credit)
  if (reste === null) {
    return []
  }
  return [{ cle, texte: `${texte(credit.label) ?? libelleParDefaut}${suffixeRestant(reste)}` }]
}

const offresDeLaSemaine = (config: Objet, org: string, instant: number): Gratuite[] => {
  const reclamees = liste(objet(config.fotwClaimedFeatures)[org])
  return Object.entries(objet(objet(config.fotwEligibilityCache)[org])).flatMap(([fonction, brut]) => {
    const entree = objet(brut)
    const info = objet(entree.info)
    const estOuverte = info.available === true && info.eligible === true && info.granted !== true
    if (!estOuverte || reclamees.includes(fonction) || !estFrais(entree.timestamp, instant)) {
      return []
    }
    const gain = montant(info)
    return [{ cle: `semaine-${fonction}`, texte: `Fonctionnalité de la semaine : ${gain === null ? 'crédit' : gain} offerts` }]
  })
}

// --- Réinitialisation gratuite des limites ----------------------------------

// Les remises à zéro encore disponibles dans le programme que Claude Code appelle « cedar_ember ».
const remisesDisponibles = (statut: Objet, instant: number): number => {
  if (statut.eligible !== true) {
    return 0
  }
  return liste(statut.grants).reduce<number>((total, brut) => {
    const offre = objet(brut)
    const restantes = nombre(offre.resets_left) ?? 0
    const fin = texte(offre.ends_at)
    const estOuverte = offre.paused !== true && (fin === null || Date.parse(fin) > instant)
    return estOuverte && restantes > 0 ? total + restantes : total
  }, 0)
}

// Le même signal, tel que Claude Code en terminal le garde : valable 3 jours au plus.
const remiseSignalee = (config: Objet, instant: number): boolean => {
  const releve = objet(config.unusedLimitResetStatusCache)
  const compte = texte(objet(config.oauthAccount).accountUuid)
  const verifie = nombre(releve.checkedAt)
  const valableJusqua = nombre(releve.validUntil)
  if (releve.holdsUnusedReset !== true || compte === null || releve.accountUuid !== compte) {
    return false
  }
  return verifie !== null && valableJusqua !== null && verifie <= instant && instant - verifie < VALIDITE_REMISE_MS && instant < valableJusqua
}

const reinitialisations = (config: Objet, utilisation: Objet, instant: number): Gratuite[] => {
  const disponibles = remisesDisponibles(objet(utilisation.cedar_ember), instant)
  if (disponibles === 0 && !remiseSignalee(config, instant)) {
    return []
  }
  const combien = disponibles > 1 ? ` (${disponibles})` : ''
  return [{ cle: 'reinitialisation', texte: `Réinitialisation gratuite disponible${combien}` }]
}

const trouverGratuites = (config: Objet, utilisation: Objet, instant: number): Gratuite[] => {
  const org = texte(objet(config.oauthAccount).organizationUuid)
  return [
    ...reinitialisations(config, utilisation, instant),
    ...creditsPromo(utilisation),
    ...creditNomme(objet(utilisation.cinder_cove), 'credit-claude-code', 'Crédit Claude Code offert'),
    ...creditNomme(objet(utilisation.wattle_ember), 'credit-offert', 'Crédit offert'),
    ...(org === null ? [] : offresDeLaSemaine(config, org, instant)),
  ]
}

// --- Crédit payant épuisé --------------------------------------------------

// La raison que Claude Code et l'API donnent quand l'usage supplémentaire s'arrête faute de crédit.
const RAISON_SANS_CREDIT = 'out_of_credits'

// Tant qu'il reste du crédit, rien ; sinon pourquoi il ne paie plus : crédit épuisé, ou plafond du mois atteint.
const raisonDeLArret = (config: Objet, utilisation: Objet): CreditEpuise['raison'] | null => {
  const supplement = objet(utilisation.extra_usage)
  const raisons = [
    texte(config.cachedExtraUsageDisabledReason),
    texte(supplement.disabled_reason),
    texte(objet(utilisation.spend).disabled_reason),
  ]
  if (raisons.includes(RAISON_SANS_CREDIT)) {
    return 'credit-epuise'
  }
  return supplement.spend_limit_reached === true ? 'plafond-atteint' : null
}

// Le crédit dépensé sur la période de facturation, en unités mineures (centimes), quand il n'en reste plus.
const trouverCreditEpuise = (config: Objet, utilisation: Objet): CreditEpuise | null => {
  const raison = raisonDeLArret(config, utilisation)
  if (raison === null) {
    return null
  }
  const utilise = objet(objet(utilisation.spend).used)
  const supplement = objet(utilisation.extra_usage)
  const consomme = nombre(utilise.amount_minor) ?? nombre(supplement.used_credits)
  const devise = texte(utilise.currency) ?? texte(supplement.currency)
  return {
    raison,
    depense:
      consomme === null || devise === null
        ? null
        : {
            consomme,
            devise,
            decimales: nombre(utilise.exponent) ?? nombre(supplement.decimal_places) ?? DECIMALES_PAR_DEFAUT,
          },
  }
}

const LIBELLES_ARRET: Readonly<Record<CreditEpuise['raison'], string>> = {
  'credit-epuise': 'Crédit épuisé',
  'plafond-atteint': 'Plafond de crédit atteint',
}

/** Le texte de la jauge quand le crédit payant ne paie plus, avec ce qui a été dépensé quand on le sait. */
export const decrireCreditEpuise = ({ raison, depense }: CreditEpuise): string => {
  const libelle = LIBELLES_ARRET[raison]
  return depense === null
    ? libelle
    : `${libelle} (${formaterMontant(depense.consomme, depense.devise, depense.decimales)} utilisés)`
}

// --- Lecture ---------------------------------------------------------------

/**
 * Les gratuités encore disponibles (réinitialisation des limites, crédits offerts) et, seulement
 * quand il n'en reste plus, le crédit payant dépensé, d'après ce que Claude Code garde dans
 * ~/.claude.json. Une offre réclamée ou une réinitialisation utilisée n'y figure plus.
 * Lève une erreur si le contenu n'est pas du JSON.
 */
export const lireCredits = (contenu: string, instant: number): Credits => {
  const config = objet(JSON.parse(contenu))
  const releve = objet(config.cachedUsageUtilization)
  const utilisation = estFrais(releve.fetchedAtMs, instant) ? objet(releve.utilization) : {}
  return {
    gratuites: trouverGratuites(config, utilisation, instant),
    creditEpuise: trouverCreditEpuise(config, utilisation),
  }
}
