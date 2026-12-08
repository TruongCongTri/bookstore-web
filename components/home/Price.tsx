import { formatAmount, formatPrice } from "@/lib/format";

/**
 * A book's price, set to be seen: the amount large and firm with the đ a
 * size smaller after it, and the regular price struck out before it, small
 * and faint, when the book is on sale. Its size and setting come from where
 * it sits (`.price` in globals.css, sized by the `className` given).
 */
export function Price({ value, regular = 0, className = "" }: { value: number; regular?: number; className?: string }) {
  return (
    <span className={`price ${className}`}>
      {regular > value && <s className="price-was">{formatPrice(regular)}</s>}
      <span className="price-now">
        {formatAmount(value)}
        <span className="price-cur">đ</span>
      </span>
    </span>
  );
}
