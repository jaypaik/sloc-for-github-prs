/**
 * The five squares next to a count, as class names, by GitHub's own rule: each stands for a fifth of
 * the change, and green and red get only the squares they fill. The rest stand for the left-out
 * lines when there are any, and otherwise stay empty, as on GitHub.
 */
export function splitSquares(additions, deletions, omitted = 0) {
  const total = additions + deletions + omitted;
  // Scale first, as GitHub does: (lines / total) * 5 rounds differently for some totals.
  const scale = total > 5 ? 5 / total : 1;
  const added = Math.floor(additions * scale);
  const deleted = Math.floor(deletions * scale);
  const rest = omitted ? "omit" : "";
  return Array.from({ length: 5 }, (_, i) => (i < added ? "add" : i < added + deleted ? "del" : rest));
}
