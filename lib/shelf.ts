/**
 * Left-to-right order of the books on the shelf.
 *
 * The book the featured tour ends on (the last featured one, the "seed") is
 * the shelf's first selection, so the row is arranged to put it in the
 * middle: the oldest books are moved to the left end, ahead of the featured
 * ones, and the rest follow on the right.
 */
export function shelfOrder(count: number, featured: number) {
  const seed = Math.min(Math.max(0, featured - 1), Math.max(0, count - 1));
  const lead = Math.max(0, Math.floor((count - 2 * seed - 1) / 2));
  const order: number[] = [];
  for (let i = count - lead; i < count; i++) order.push(i);
  for (let i = 0; i < count - lead; i++) order.push(i);
  const slotOf = new Array<number>(count);
  order.forEach((book, slot) => (slotOf[book] = slot));
  return { order, slotOf, seed };
}
