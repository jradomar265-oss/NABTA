"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The middle zero of "4?4" — one friendly eye.
 *
 * Behaviour
 *  - the pupil glides toward the pointer (mouse or touch) with easing;
 *  - it idles with a very slow drift when nothing is happening;
 *  - when the pointer leaves the window it eases back to looking straight ahead;
 *  - it blinks occasionally so it reads as curious, never as a stare.
 *
 * Decorative only (aria-hidden): the "404" is announced in the sr-only text.
 */
export function NotFoundEye() {
  const eyeRef = useRef<HTMLSpanElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [tracking, setTracking] = useState(false);

  useEffect(() => {
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let frame = 0;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const tick = () => {
      const ease = reduceMotion ? 1 : 0.12;
      current.x += (target.x - current.x) * ease;
      current.y += (target.y - current.y) * ease;
      setLook({ x: current.x, y: current.y });
      const settled = Math.abs(target.x - current.x) + Math.abs(target.y - current.y) < 0.0015;
      frame = settled ? 0 : requestAnimationFrame(tick);
    };

    const start = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const aimAt = (clientX: number, clientY: number) => {
      const el = eyeRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const distance = Math.hypot(dx, dy) || 1;
      // Full extent once the pointer is ~260px away; gentler when close.
      const reach = Math.min(distance / 260, 1);
      target.x = (dx / distance) * reach;
      target.y = (dy / distance) * reach;
      setTracking(true);
      start();
    };

    const lookBack = () => {
      target.x = 0;
      target.y = 0;
      setTracking(false);
      start();
    };

    const onPointerMove = (event: PointerEvent) => aimAt(event.clientX, event.clientY);
    const onPointerDown = (event: PointerEvent) => aimAt(event.clientX, event.clientY);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    document.addEventListener("mouseleave", lookBack);
    window.addEventListener("blur", lookBack);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("mouseleave", lookBack);
      window.removeEventListener("blur", lookBack);
    };
  }, []);

  return (
    <span aria-hidden="true" className="nf-eye-big" ref={eyeRef}>
      <span className={`nf-iris-wrap${tracking ? " is-tracking" : ""}`}>
        <span className="nf-iris">
          <span
            className="nf-pupil-big"
            style={{
              transform: `translate(${(look.x * 0.12).toFixed(3)}em, ${(look.y * 0.1).toFixed(3)}em)`,
            }}
          />
          <span className="nf-glint" />
        </span>
      </span>
      <span className="nf-lid-big" />
    </span>
  );
}

