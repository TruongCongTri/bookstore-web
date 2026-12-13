"use client";

import { MotifMark, type MotifMarkProps } from "@/components/marks/MotifMark";

/** The San Hô mark — the coral printed on the books' endpapers (see MotifMark for `grow`, `sway` and `label`). */
export function CoralMark(props: Omit<MotifMarkProps, "motif">) {
  return <MotifMark motif="coral" {...props} />;
}
