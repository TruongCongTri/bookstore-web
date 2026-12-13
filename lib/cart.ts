/**
 * The cart is a list of book ids, one entry per copy. Its lines are the
 * books in the order they were first added, each with how many copies.
 */
export interface CartLine {
  id: number;
  qty: number;
}

export function cartLines(cart: readonly number[]): CartLine[] {
  const lines: CartLine[] = [];
  const at = new Map<number, number>();
  for (const id of cart) {
    const i = at.get(id);
    if (i === undefined) {
      at.set(id, lines.length);
      lines.push({ id, qty: 1 });
    } else lines[i].qty++;
  }
  return lines;
}

/** The cart with book `id` at `qty` copies (0 removes its line); other lines keep their place. */
export function withQty(cart: readonly number[], id: number, qty: number): number[] {
  const lines = cartLines(cart);
  if (qty > 0 && !lines.some((l) => l.id === id)) lines.push({ id, qty });
  return lines.flatMap((l) => Array<number>(l.id === id ? Math.max(0, qty) : l.qty).fill(l.id));
}

/** Most copies of one book a cart line takes (the quantity menu's range). */
export const MAX_QTY = 10;

/** The cart with `n` more copies of book `id` (its line held to MAX_QTY); a new book's line goes last. */
export function addCopies(cart: readonly number[], id: number, n: number): number[] {
  const had = cartLines(cart).find((l) => l.id === id)?.qty ?? 0;
  return withQty(cart, id, Math.min(MAX_QTY, had + Math.max(1, n)));
}
