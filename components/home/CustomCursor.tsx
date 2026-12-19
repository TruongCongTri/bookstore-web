"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

type Mode = "default" | "link" | "grab" | "grabbing" | "disabled" | "text";

const TEXT = 'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]),textarea,select,[contenteditable="true"]';
const LINK = 'a[href],button,[role="button"],[role="option"],[role="tab"],label,summary,[data-cursor="pointer"]';
/**
 * How often the page is asked what lies under a still pointer, ms: while it scrolls, and otherwise. A net only: the
 * pointer's own events say what it is over (see `tick`).
 */
const ASK_SCROLLING_MS = 110;
const ASK_MS = 320;
/** The ring has arrived: this near the pointer (px) and this slow (px/s; below it the ring doesn't stretch). */
const NEAR = 0.05;
const SLOW = 16;

/** What a press would do at `target`, from the page's own hints. */
function modeAt(target: Element | null, pressed: boolean): { mode: Mode; label: string } {
  const root = document.documentElement;
  if (!target) return { mode: "default", label: "" };
  if (target.closest(TEXT)) return { mode: "text", label: "" };
  // The 3D shelf / featured book says so on <html> (set by Stage).
  if (root.dataset.cursor === "grabbing") return { mode: "grabbing", label: "" };
  const link = target.closest(LINK);
  if (link) {
    const disabled = link.matches(":disabled,[aria-disabled=true]");
    return { mode: disabled ? "disabled" : "link", label: "" };
  }
  if (root.dataset.cursor === "grab") return { mode: "grab", label: root.dataset.cursorLabel ?? "" };
  const drag = target.closest<HTMLElement>('[data-cursor="drag"]');
  if (drag) return { mode: pressed ? "grabbing" : "grab", label: drag.dataset.cursorLabel ?? "" };
  return { mode: "default", label: "" };
}

/**
 * A two-part cursor for mouse users: a dot that sits exactly on the pointer
 * and a ring that trails it, stretching along fast moves. Over links the
 * ring swells into a disc; over anything draggable (the shelf, the featured
 * book, the reviews reel) it becomes a labelled disc that shrinks while
 * dragging; it squeezes on press, hides over text fields (the system I-beam
 * shows) and when the pointer leaves the window. Its colour is the page's
 * accent: the ink, or in "Màu sách" the current book's colour.
 */
export function CustomCursor() {
  const rootRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringPosRef = useRef<HTMLDivElement>(null);
  const stretchRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    // The nodes themselves, not the refs: React lets go of refs as a page is left (or hidden) a frame or so before
    // this effect's cleanup stops the ticker.
    const el = rootRef.current;
    const dot = dotRef.current;
    const ring = ringPosRef.current;
    const stretcher = stretchRef.current;
    const labelEl = labelRef.current;
    if (!fine.matches || !el || !dot || !ring || !stretcher) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const html = document.documentElement;
    html.classList.add("has-cursor");

    const s = {
      x: -100,
      y: -100,
      rx: -100,
      ry: -100,
      vx: 0,
      vy: 0,
      seen: false,
      visible: false,
      pressed: false,
      target: null as Element | null,
      mode: "" as Mode | "",
      label: "",
      tone: "",
      /** The pointer's state is to be read again: something it depends on has changed. */
      dirty: true,
      /** When the page is next asked what is under the pointer, and when it last was (ms). */
      askAt: 0,
      askedAt: 0,
      /** The ring has caught up with the pointer and nothing is written until it moves again. */
      rest: false,
    };

    const setAttr = (name: string, on: boolean) => (on ? el.setAttribute(name, "") : el.removeAttribute(name));

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      s.x = e.clientX;
      s.y = e.clientY;
      s.target = e.target instanceof Element ? e.target : null;
      s.dirty = true;
      s.rest = false;
      if (!s.seen) {
        // First sighting: start the ring on the pointer instead of flying in.
        s.seen = true;
        s.rx = s.x;
        s.ry = s.y;
      }
      if (!s.visible) {
        s.visible = true;
        setAttr("data-visible", true);
      }
    };
    /** The page moved or changed under a still pointer: the browser says what it is over now. */
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !(e.target instanceof Element)) return;
      s.target = e.target;
      s.dirty = true;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      s.pressed = true;
      s.dirty = true;
      setAttr("data-pressed", true);
    };
    const onUp = () => {
      s.pressed = false;
      s.dirty = true;
      setAttr("data-pressed", false);
    };
    /** Something scrolled: ask sooner (should the browser not have said). */
    const onScroll = () => {
      s.askAt = Math.min(s.askAt, s.askedAt + ASK_SCROLLING_MS);
    };
    // The 3D scenes' hints (a book under the pointer, a drag) are written on <html>.
    const hints = new MutationObserver(() => {
      s.dirty = true;
    });
    hints.observe(html, { attributes: true, attributeFilter: ["data-cursor", "data-cursor-label"] });
    const onLeave = (e: MouseEvent) => {
      if (e.relatedTarget) return;
      s.visible = false;
      setAttr("data-visible", false);
    };
    const onBlur = () => {
      s.visible = false;
      setAttr("data-visible", false);
    };

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));

      // State. What the pointer is over comes with its events: a move, or the page moving under it (`pointerover`).
      // The page itself is asked only now and then, as a net (the question lays the page out, in the middle of a
      // frame: every frame, it was the cursor's whole cost), and at once if what it was over has left the page.
      if (s.visible) {
        const now = performance.now();
        if (now >= s.askAt || (s.target && !s.target.isConnected)) {
          s.askedAt = now;
          s.askAt = now + ASK_MS;
          s.target = document.elementFromPoint(s.x, s.y) ?? s.target;
          s.dirty = true;
        }
      }
      if (s.visible && s.dirty) {
        s.dirty = false;
        const { mode, label } = modeAt(s.target, s.pressed);
        if (mode !== s.mode) {
          s.mode = mode;
          el.dataset.mode = mode;
        }
        if (label && label !== s.label) {
          s.label = label;
          if (labelEl) labelEl.textContent = label;
        }
        const tone = s.target?.closest('[data-tone="night"]') ? "night" : "";
        if (tone !== s.tone) {
          s.tone = tone;
          if (tone) el.dataset.tone = tone;
          else delete el.dataset.tone;
        }
      }

      // The ring trails the pointer (critically damped); the dot doesn't. Once it has caught up, nothing is written
      // until the pointer moves again.
      if (s.rest) return;
      if (Math.abs(s.x - s.rx) < NEAR && Math.abs(s.y - s.ry) < NEAR && Math.hypot(s.vx, s.vy) < SLOW) {
        s.rest = true;
        s.rx = s.x;
        s.ry = s.y;
        s.vx = s.vy = 0;
        dot.style.transform = ring.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`;
        stretcher.style.transform = "";
        return;
      }
      const k = reduced ? 1 : 1 - Math.exp(-dt * 16);
      const px = s.rx;
      const py = s.ry;
      s.rx += (s.x - s.rx) * k;
      s.ry += (s.y - s.ry) * k;
      const blend = 1 - Math.exp(-dt * 12);
      s.vx += ((s.rx - px) / dt - s.vx) * blend;
      s.vy += ((s.ry - py) / dt - s.vy) * blend;

      dot.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`;
      ring.style.transform = `translate3d(${s.rx}px, ${s.ry}px, 0)`;
      // Stretch along the direction of travel, up to a third longer.
      const speed = Math.hypot(s.vx, s.vy);
      const stretch = reduced || s.mode === "grab" || s.mode === "grabbing" ? 0 : Math.min(0.32, speed / 4200);
      const angle = Math.atan2(s.vy, s.vx);
      stretcher.style.transform =
        stretch > 0.004
          ? `rotate(${angle}rad) scale(${1 + stretch}, ${1 - stretch * 0.6}) rotate(${-angle}rad)`
          : "";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerover", onOver, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    window.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("mouseout", onLeave);
    window.addEventListener("blur", onBlur);
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      hints.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerover", onOver);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("mouseout", onLeave);
      window.removeEventListener("blur", onBlur);
      html.classList.remove("has-cursor");
    };
  }, []);

  return (
    <div ref={rootRef} className="cc" data-mode="default" aria-hidden>
      <div ref={ringPosRef} className="cc-pos">
        <div ref={stretchRef} className="cc-stretch">
          <div className="cc-ring">
            <span ref={labelRef} className="cc-label" />
          </div>
        </div>
      </div>
      <div ref={dotRef} className="cc-pos">
        <div className="cc-dot" />
      </div>
    </div>
  );
}
