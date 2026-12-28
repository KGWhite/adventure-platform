/** Rank names are stored as "Rank E"; the adventurers' screens say "E 階". */
export function rankLabel(name: string) {
  return name.replace(/^Rank (\w+)$/, '$1 階');
}

/** "需要 E 階以上"; null when every rank qualifies. */
export function requiredRankLabel(rank: { name: string; order: number } | null) {
  return rank && rank.order > 1 ? `需要 ${rankLabel(rank.name)}以上` : null;
}
