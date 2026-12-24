/**
 * The five squares next to a count, as class names. Each stands for a fifth of `total`, rounded down.
 * What is left stays grey, so when `total` includes left-out lines, those show as grey.
 */
export function splitSquares(additions, deletions, total) {
  // Scale first, as GitHub does: (lines / total) * 5 rounds differently for some totals.
  const scale = total > 5 ? 5 / total : 1;
  const added = Math.floor(additions * scale);
  const deleted = Math.floor(deletions * scale);
  return Array.from({ length: 5 }, (_, i) => (i < added ? "add" : i < added + deleted ? "del" : ""));
}
