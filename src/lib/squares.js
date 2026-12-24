/**
 * The five squares next to a count, as class names: each side's share of the change, in fifths.
 *
 * GitHub rounds each side down, which leaves a grey square on almost every change. Here the squares
 * that rounding leaves over go to the sides that lost the most, so five squares cover the whole change.
 * A change of five lines or fewer gets one square per line, as on GitHub, and the rest stay empty.
 */
export function splitSquares(additions, deletions, omitted = 0) {
  const lines = [additions, deletions, omitted];
  const total = additions + deletions + omitted;
  const filled = Math.min(total, 5);
  // Whole numbers throughout: 5 / total as a fraction turns 77 of 77 lines into 4.99 squares.
  const counts = lines.map((n) => Math.floor((n * filled) / total) || 0);
  const lost = lines.map((n) => (n * filled) % total || 0);
  // A tie goes to the earlier side: additions, then deletions.
  const mostLost = [0, 1, 2].sort((a, b) => lost[b] - lost[a]);
  const spare = filled - counts[0] - counts[1] - counts[2];
  for (let i = 0; i < spare; i++) counts[mostLost[i]]++;
  return ["add", "del", "omit", ""].flatMap((name, i) => Array(counts[i] ?? 5 - filled).fill(name));
}
