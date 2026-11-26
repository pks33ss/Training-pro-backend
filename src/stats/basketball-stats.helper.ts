// backend/src/stats/basketball-stats.helper.ts

// ============================================
// BALONCESTO — CÁLCULO PURO DE ESTADÍSTICAS
// ============================================

type UserMini = {
  id: string
  name: string
  lastName: string
}

export type BasketballPlayerStatsRow = {
  userId: string
  user: UserMini
  minutes: number | null
  seconds: number | null
  points: number
  rebounds: number
  reboundsOff?: number | null
  reboundsDef?: number | null
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  blocksAgainst: number
  foulsDrawn: number
  plusMinus: number | null
  twoPointersMade: number
  twoPointersAttempted: number
  fieldGoalsMade: number
  fieldGoalsAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

export type MatchWithBasketball = {
  id: string
  teamId: string
  date: Date
  opponent: string
  teamScore: number | null
  opponentScore: number | null
   location?: string //
  playerStats: BasketballPlayerStatsRow[]
}

export type MatchResult = 'WIN' | 'LOSS' | 'DRAW' | null

// ─────────────────────────────────────────────
// Helpers numéricos
// ─────────────────────────────────────────────

export function pct(made: number, attempted: number): number {
  if (attempted <= 0) return 0
  return Math.round((made / attempted) * 1000) / 10
}

export function perMatch(total: number, matches: number): number {
  if (matches <= 0) return 0
  return Math.round((total / matches) * 10) / 10
}

// ─────────────────────────────────────────────
// Valoración (Euroliga / PIR)
// ─────────────────────────────────────────────

export function computeValuation(s: {
  points: number
  rebounds: number
  assists: number
  steals: number
  blocks: number
  foulsDrawn: number
  fieldGoalsMade: number
  fieldGoalsAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
  turnovers: number
  blocksAgainst: number
  fouls: number
}): number {
  // ⚠️ NO restar (3PA − 3PM) por separado.
  // fieldGoalsAttempted / fieldGoalsMade YA incluyen los triples,
  // así que (FGA − FGM) cubre los fallos de 2P y de 3P.
  // Restar además los triples fallados los descontaría DOS veces.
  //
  // Fórmula Euroliga / PIR:
  //   PTS + REB + AST + STL + BLK + FD
  //   − (FGA − FGM) − (FTA − FTM) − TO − BLK_AGAINST − FALTAS
  //
  // Equivalente desglosado (usar UNO u OTRO, nunca mezclar):
  //   − (2PA − 2PM) − (3PA − 3PM) − (FTA − FTM)
  //
  // threePointersMade/Attempted se mantienen en el tipo de entrada
  // para no romper las llamadas existentes, pero no se usan aquí.
  return (
    s.points +
    s.rebounds +
    s.assists +
    s.steals +
    s.blocks +
    s.foulsDrawn -
    (s.fieldGoalsAttempted - s.fieldGoalsMade) -
    (s.freeThrowsAttempted - s.freeThrowsMade) -
    s.turnovers -
    s.blocksAgainst -
    s.fouls
  )
}

// ─────────────────────────────────────────────
// Resultado de un partido
// ─────────────────────────────────────────────

export function resultFromMatch(m: {
  teamScore: number | null
  opponentScore: number | null
}): MatchResult {
  if (m.teamScore === null || m.opponentScore === null) return null
  if (m.teamScore > m.opponentScore) return 'WIN'
  if (m.teamScore < m.opponentScore) return 'LOSS'
  return 'DRAW'
}

// ─────────────────────────────────────────────
// Stats de un partido (para la vista por partido)
// ─────────────────────────────────────────────

export type BasketballMatchStatsResult = {
  match: {
    id: string
    teamId: string
    date: Date
    opponent: string
    location?: string 
    teamScore: number | null
    opponentScore: number | null
    result: MatchResult
    hasGlobalScore: boolean
  }
  teamSummary: {
    points: number
    opponentPoints: number 
    rebounds: number
    reboundsOff: number
    reboundsDef: number
    assists: number
    steals: number
    blocks: number
    turnovers: number
    fouls: number
    blocksAgainst: number
    foulsDrawn: number
    plusMinus: number
    valuation: number
    twoPointersMade: number
    twoPointersAttempted: number
    fieldGoalsMade: number
    fieldGoalsAttempted: number
    threePointersMade: number
    threePointersAttempted: number
    freeThrowsMade: number
    freeThrowsAttempted: number
    fieldGoalPct: number
    threePointPct: number
    freeThrowPct: number
  }
    players: Array<{
    userId: string
    name: string
    lastName: string
    minutes: number | null
    seconds: number | null
    points: number
    rebounds: number
    reboundsOff: number
    reboundsDef: number
    assists: number
    steals: number
    blocks: number
    turnovers: number
    fouls: number
    blocksAgainst: number
    foulsDrawn: number
    plusMinus: number | null
    valuation: number
    twoPointersMade: number
    twoPointersAttempted: number
    fieldGoalsMade: number
    fieldGoalsAttempted: number
    fieldGoalPct: number
    threePointersMade: number
    threePointersAttempted: number
    threePointPct: number
    freeThrowsMade: number
    freeThrowsAttempted: number
    freeThrowPct: number
  }>
}

export function computeBasketballStatsFromMatch(
  match: MatchWithBasketball,
): BasketballMatchStatsResult {
  const result = resultFromMatch(match)

  let points = 0
  let rebounds = 0
  let reboundsOff = 0
  let reboundsDef = 0
  let assists = 0
  let steals = 0
  let blocks = 0
  let turnovers = 0
  let fouls = 0
  let blocksAgainst = 0
  let foulsDrawn = 0
  let plusMinus = 0
  let twoPointersMade = 0
  let twoPointersAttempted = 0
  let fgm = 0
  let fga = 0
  let tpm = 0
  let tpa = 0
  let ftm = 0
  let fta = 0

  const players = match.playerStats.map((ps) => {
     points += ps.points
    rebounds += ps.rebounds
    reboundsOff += ps.reboundsOff ?? 0
    reboundsDef += ps.reboundsDef ?? 0
    assists += ps.assists
    steals += ps.steals
    blocks += ps.blocks
    turnovers += ps.turnovers
    fouls += ps.fouls
    blocksAgainst += ps.blocksAgainst
    foulsDrawn += ps.foulsDrawn
    plusMinus += ps.plusMinus ?? 0
    twoPointersMade += ps.twoPointersMade
    twoPointersAttempted += ps.twoPointersAttempted
    fgm += ps.fieldGoalsMade
    fga += ps.fieldGoalsAttempted
    tpm += ps.threePointersMade
    tpa += ps.threePointersAttempted
    ftm += ps.freeThrowsMade
    fta += ps.freeThrowsAttempted

    const valuation = computeValuation(ps)

    return {
      userId: ps.userId,
      name: ps.user.name,
      lastName: ps.user.lastName,
      minutes: ps.minutes,
      seconds: ps.seconds,
      points: ps.points,
      rebounds: ps.rebounds,
      reboundsOff: ps.reboundsOff ?? 0,
      reboundsDef: ps.reboundsDef ?? 0,
      assists: ps.assists,
      steals: ps.steals,
      blocks: ps.blocks,
      turnovers: ps.turnovers,
      fouls: ps.fouls,
      blocksAgainst: ps.blocksAgainst,
      foulsDrawn: ps.foulsDrawn,
      plusMinus: ps.plusMinus,
      valuation,
      twoPointersMade: ps.twoPointersMade,
      twoPointersAttempted: ps.twoPointersAttempted,
      fieldGoalsMade: ps.fieldGoalsMade,
      fieldGoalsAttempted: ps.fieldGoalsAttempted,
      fieldGoalPct: pct(ps.fieldGoalsMade, ps.fieldGoalsAttempted),
      threePointersMade: ps.threePointersMade,
      threePointersAttempted: ps.threePointersAttempted,
      threePointPct: pct(ps.threePointersMade, ps.threePointersAttempted),
      freeThrowsMade: ps.freeThrowsMade,
      freeThrowsAttempted: ps.freeThrowsAttempted,
      freeThrowPct: pct(ps.freeThrowsMade, ps.freeThrowsAttempted),
    }
  })

  const teamValuation = computeValuation({
    points,
    rebounds,
    assists,
    steals,
    blocks,
    foulsDrawn,
    fieldGoalsMade: fgm,
    fieldGoalsAttempted: fga,
    threePointersMade: tpm,
    threePointersAttempted: tpa,
    freeThrowsMade: ftm,
    freeThrowsAttempted: fta,
    turnovers,
    blocksAgainst,
    fouls,
  })

  const effectiveTeamScore = match.teamScore !== null ? match.teamScore : points
  const effectiveOpponentScore = match.opponentScore !== null ? match.opponentScore : 0

  return {
    match: {
      id: match.id,
      teamId: match.teamId,
      date: match.date,
      opponent: match.opponent,
      location: match.location,
      teamScore: effectiveTeamScore, // 👈 Usamos el efectivo
      opponentScore: effectiveOpponentScore, // 👈 Usamos el efectivo
      result: (effectiveTeamScore !== null && effectiveOpponentScore !== null) ? resultFromMatch({ teamScore: effectiveTeamScore, opponentScore: effectiveOpponentScore }) : null,
      hasGlobalScore:
        match.teamScore !== null && match.opponentScore !== null,
    },
    teamSummary: {
      points: effectiveTeamScore, // 👈 El resumen usa el efectivo
      opponentPoints: effectiveOpponentScore, // 👈 NUEVO
      rebounds,
      reboundsOff,
      reboundsDef,
      assists,
      steals,
      blocks,
      turnovers,
      fouls,
      blocksAgainst,
      foulsDrawn,
      plusMinus,
      valuation: teamValuation,
      twoPointersMade,
      twoPointersAttempted,
      fieldGoalsMade: fgm,
      fieldGoalsAttempted: fga,
      threePointersMade: tpm,
      threePointersAttempted: tpa,
      freeThrowsMade: ftm,
      freeThrowsAttempted: fta,
      fieldGoalPct: pct(fgm, fga),
      threePointPct: pct(tpm, tpa),
      freeThrowPct: pct(ftm, fta),
    },
    players,
  }
}