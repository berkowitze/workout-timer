import { useEffect, useRef, useState, type ReactNode } from "react";
import { between, dot, FIGURES, type Figure, type PoseName } from "./poses";

const SWITCH_MS = 315;

/** The figure to draw now. When the pose changes it moves there from wherever it has got to. */
function useFigure(pose: PoseName): Figure {
  const [figure, setFigure] = useState(FIGURES[pose]);
  const drawn = useRef(figure);
  useEffect(() => {
    const from = drawn.current;
    const to = FIGURES[pose];
    if (from === to) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = still ? 1 : (now - start) / SWITCH_MS;
      drawn.current = between(from, to, t);
      setFigure(drawn.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [pose]);
  return figure;
}

function Bean({ bean: [x, y, length, thick, lean] }: Pick<Figure, "bean">) {
  return (
    <rect
      x={x - thick / 2}
      y={y - length / 2}
      width={thick}
      height={length}
      rx={thick / 2}
      fill="currentColor"
      transform={`rotate(${lean} ${x} ${y})`}
    />
  );
}

/** Two eyes and a faint smile, whatever he is doing. */
function Face({ face: [x, y, turn], eyesShut }: Pick<Figure, "face" | "eyesShut">) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${turn})`}
      className="stroke-board"
      strokeWidth="1.9"
    >
      {eyesShut ? (
        <path d="M-5.3 0q1.9 1.9 3.8 0M1.5 0q1.9 1.9 3.8 0" />
      ) : (
        <path d={dot(-3.4, 0, 1.9) + dot(3.4, 0, 1.9)} className="fill-board" stroke="none" />
      )}
      <path d="M-2 4.8q2 1.5 4 0" />
    </g>
  );
}

function Limbs({ limbs, inFront }: Pick<Figure, "limbs"> & { inFront: boolean }) {
  const d = limbs
    .filter((limb) => limb.inFront === inFront)
    .map((limb) => `M${limb.joints.map((p) => p.join(" ")).join("L")}`)
    .join("");
  return d && <path d={d} className="stroke-ink" strokeWidth="3.4" />;
}

/** Buddy doing a move, or out cold on his back. He takes the text colour. Given another move
    he moves into it. Asleep, his Zs drift while the row is hovered. */
export function Buddy({ move, className = "" }: { move: PoseName; className?: string }) {
  const { bean, face, eyesShut, limbs, extras } = useFigure(move);
  const extra = (draw: (pose: Figure["extras"][number]["pose"]) => ReactNode) =>
    extras.map(({ pose, opacity }, i) => (
      <g key={i} opacity={opacity}>
        {draw(pose)}
      </g>
    ));
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 transition-colors duration-300 ${className}`}
    >
      {extra(({ prop, heavy, snores }) => (
        <>
          {prop && <path d={prop} className="stroke-soft" strokeWidth="2.6" />}
          {heavy && <path d={heavy} className="stroke-soft" strokeWidth="4" />}
          {snores && (
            <g stroke="currentColor" className="zzz">
              <path d="M17 20h5l-5 6h5" strokeWidth="2.6" />
              <path d="M25 11h6.5l-6.5 7.5h6.5" strokeWidth="3" />
              <path d="M34 2h9l-9 10h9" strokeWidth="3.5" />
            </g>
          )}
        </>
      ))}
      <Limbs limbs={limbs} inFront={false} />
      {extra(({ muscle, extra }) => (
        <>
          {muscle && <path d={muscle} className="fill-ink" />}
          {extra && <path d={extra} fill="currentColor" />}
        </>
      ))}
      <Bean bean={bean} />
      {extra(({ abs }) => abs && <path d={abs} className="stroke-board" strokeWidth="1.3" />)}
      <Face face={face} eyesShut={eyesShut} />
      {extra(({ solid }) => solid && <path d={solid} className="fill-soft" />)}
      <Limbs limbs={limbs} inFront />
    </svg>
  );
}
