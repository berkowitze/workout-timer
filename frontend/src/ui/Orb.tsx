import { useEffect, useRef, type ReactNode } from "react";
import type { Run } from "../timer/engine";
import { BLEED, createOrb, type Tone } from "../timer/orb";
import { remainingMs, stepMs } from "../timer/session";

/** The round timer. Whatever is inside sits still on top, so the time is easy to read. */
export function Orb({ run, tone, children }: { run: Run; tone: Tone; children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const orb = useRef<ReturnType<typeof createOrb> | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    orb.current ??= createOrb(el);
    const { draw } = orb.current;
    let frame = 0;
    const loop = () => {
      const moving = draw(
        {
          left: remainingMs(run, Date.now()),
          length: stepMs(run),
          index: run.index,
          running: run.status === "running",
          tone,
        },
        performance.now()
      );
      frame = moving ? requestAnimationFrame(loop) : 0;
    };
    const resize = new ResizeObserver(() => {
      const side = Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (el.width !== side) el.width = el.height = side;
      cancelAnimationFrame(frame);
      loop();
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [run, tone]);

  return (
    <div className="orb">
      <canvas
        ref={canvas}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 max-w-none -translate-1/2"
        style={{ width: `${BLEED * 100}%`, height: `${BLEED * 100}%` }}
      />
      <div className="relative flex size-full flex-col items-center justify-center">{children}</div>
    </div>
  );
}
