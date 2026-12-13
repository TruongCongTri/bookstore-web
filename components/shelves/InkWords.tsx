/**
 * Text as words that can ink in one by one (see <InkReveal>): each word its
 * own span, the spaces between left as they are (so the text reads, wraps
 * and is found as before, and a drop cap still finds its first letter).
 */
export function InkWords({ text }: { text: string }) {
  return text.split(/(\s+)/).map((w, i) =>
    w.trim() ? (
      <span key={i} className="ink-w">
        {w}
      </span>
    ) : (
      w
    ),
  );
}
