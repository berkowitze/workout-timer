import type { Move } from "../lib/moves";

/* Buddy is a bean in the colour of the row, with ink limbs, on a 48 grid. */
interface Pose {
  /** Centre x and y, length, thickness, lean. Upright is 0, head to the right is 90, flat on
      the back with the head to the left is -90. */
  bean: [number, number, number, number, number];
  /** Centre x and y, turn. On his back the face turns with him, to look at the ceiling. */
  face: [number, number, number];
  eyesShut?: boolean;
  /** Limbs, drawn behind the bean and in front of it. */
  back?: string;
  front?: string;
  /** Equipment and motion: lines behind him, heavy lines (plates), solid shapes. */
  prop?: string;
  heavy?: string;
  solid?: string;
  muscle?: string;
  abs?: string;
  /** More of the bean itself. */
  extra?: string;
}

const dot = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const STAND = "M19 29V43H14M29 29V43H34";

const POSES: Record<Move, Pose> = {
  plank: {
    bean: [25, 25, 37, 15, 83],
    face: [34.5, 22, 0],
    back: "M11 29L4 42H8M33 30V42H41",
  },
  sidePlank: {
    bean: [24, 26, 34, 16, 65],
    face: [31, 22, 60],
    back: "M12 32L4 42M33 28V42H41M26 20L20 4",
  },
  pushUp: {
    bean: [23, 23, 36, 15, 68],
    face: [32.5, 18, -12],
    back: "M10 30L4 43H8M32 24V43H38",
  },
  sitUp: {
    bean: [17, 26, 30, 16, -35],
    face: [14, 20, -25],
    back: "M21 37L32 26 39 43H44",
    front: "M19 27L30 21",
  },
  bicycle: {
    bean: [17, 33, 30, 16, -75],
    face: [10.5, 31, -72],
    back: "M28 33L30 19 41 17M28 37L45 36M18 28L14 18 7 22",
  },
  legRaise: {
    bean: [18, 35, 31, 15, -90],
    face: [10, 34, -90],
    back: "M27 34V8H22M31 36L35 12H30M20 43.5H36",
    prop: "M45 35C46 28 45.5 22 43 17",
  },
  flutter: {
    bean: [18, 35, 31, 15, -90],
    face: [10, 34, -90],
    back: "M31 34L44 21 41 18M31 38L46 37V33M16 43.5H30",
  },
  vUp: {
    bean: [16, 28, 28, 16, -40],
    face: [13, 23, -32],
    back: "M23 36L41 14M25 39L45 20",
    front: "M19 28L32 18",
  },
  twist: {
    bean: [16, 26, 29, 16, -30],
    face: [13.6, 19, -20],
    back: "M21 37L32 29 42 39H46",
    front: "M18 27L30 23",
    solid: dot(33, 21, 5),
    prop: "M27 8C34 8 40 12 42 18",
  },
  superman: {
    bean: [24, 34, 32, 14, 86],
    face: [33, 32, -8],
    back: "M35 32L46 23M12 35L2 28",
    solid: "M32 27.5C24 16 13 21 4 11C5 21 9 29 18 29z",
  },
  deadBug: {
    bean: [18, 36, 31, 15, -90],
    face: [10, 35, -90],
    back: "M15 30V13M20 30L27 15M30 35L32 22H43M31 39L46 36",
  },
  birdDog: {
    bean: [24, 24, 29, 15, 88],
    face: [31, 22, 0],
    back: "M35 23L45 17M13 24L3 17M32 29V43H36M16 29V42H8",
  },
  donkeyKick: {
    bean: [25, 24, 29, 15, 88],
    face: [32, 22, 0],
    back: "M14 23L6 21V8H3M34 29V43H38M19 29V42H11",
  },
  bridge: {
    bean: [18, 31, 31, 15, -112],
    face: [10.5, 33, -105],
    back: "M29 27L40 25V43H45M15 43.5H30",
  },
  mountainClimber: {
    bean: [25, 20, 33, 15, 72],
    face: [33.7, 15.5, -5],
    back: "M12 26L3 42M34 22V43H39",
    front: "M17 27L29 34 21 42",
  },
  bearCrawl: {
    bean: [24, 23, 32, 17, 84],
    face: [33, 21, 0],
    back: "M34 28L38 43H42M28 28L24 43H28M17 29L20 36 14 43H18M11 27L4 34 5 43",
    extra: dot(27.5, 14, 3.5) + dot(37.5, 13.5, 3.5),
  },
  burpee: {
    bean: [24, 20, 26, 20, 0],
    face: [24, 17, 0],
    back: "M16 14L7 3M32 14L41 3M19 30L12 34 16 40M29 30L36 34 32 40",
    prop: "M15 46H33",
  },
  squat: {
    bean: [24, 20, 30, 22, 0],
    face: [24, 15.5, 0],
    back: "M17 30L8 32 11 44H7M31 30L40 32 37 44H41M14 20L5 15M34 20L43 15",
  },
  barbellSquat: {
    bean: [24, 21, 28, 21, 0],
    face: [24, 17, 0],
    back: "M17 31L9 33 12 44H8M31 31L39 33 36 44H40M15 23L10 16M33 23L38 16",
    prop: "M2 16H46",
    heavy: "M5 9V23M43 9V23",
  },
  wallSit: {
    bean: [17, 19, 28, 17, 0],
    face: [17.8, 15, 0],
    back: "M18 30H33V43H38",
    front: "M19 24L29 23",
    prop: "M5 3V45",
  },
  lunge: {
    bean: [22, 17, 27, 18, 5],
    face: [24, 13, 3],
    back: "M25 28L36 30V43H41M19 28L16 40H5",
    front: "M17 20L22 25",
  },
  stepUp: {
    bean: [19, 17, 26, 17, 8],
    face: [22, 13, 5],
    back: "M22 27L33 25V35H38M17 28L13 44H18M23 20L33 17",
    prop: "M25 39H45V45H25z",
  },
  boxJump: {
    bean: [17, 16, 24, 17, 15],
    face: [20, 13, 10],
    back: "M17 26L26 28 22 35H26M22 17L33 11",
    prop: "M30 31H45V45H30zM8 37V43M14 39V45",
  },
  jumpingJack: {
    bean: [24, 20, 26, 19, 0],
    face: [24, 17, 0],
    back: "M16 15L7 4M32 15L41 4M20 30L11 43H6M28 30L37 43H42",
    prop: "M5 18C4 21 4 24 5 27M43 18C44 21 44 24 43 27",
  },
  highKnees: {
    bean: [23, 17, 27, 18, 5],
    face: [25, 13, 3],
    back: "M25 27L37 25V35H42M20 28V43H25M16 19L8 23 6 16M31 17L39 17 41 9",
  },
  run: {
    bean: [23.5, 19, 30, 20, 12],
    face: [27.5, 15, 7],
    back: "M19 31L10 35 5 30M28 31L36 35 33 44H38M15 20L7 24 5 18M33 18L41 21 44 15",
  },
  walk: {
    bean: [23, 17, 27, 19, 0],
    face: [26, 13, 0],
    back: "M25 28L32 43H37M20 28L12 42 15 44M15 18L8 26M31 18L39 23",
  },
  jumpRope: {
    bean: [24, 22, 24, 18, 0],
    face: [24, 19, 0],
    back: "M16 23L8 27M32 23L40 27M20 32V40H16M28 32V40H32",
    prop: "M8 27C-2 7 12 3 24 3S50 7 40 27M16 46H32",
  },
  rower: {
    bean: [15, 23, 27, 17, -12],
    face: [15.5, 18, -5],
    back: "M18 34L29 25 37 37",
    front: "M18 25H30",
    prop: "M5 42H45M30 25L41 29V42",
  },
  bike: {
    bean: [22, 16, 26, 16, 35],
    face: [26, 11.5, 5],
    back: "M17 25L28 28 24 38M27 19L37 21",
    prop: dot(9, 38, 7) + dot(39, 38, 7) + "M37 21L39 38M9 38H24",
  },
  swim: {
    bean: [26, 28, 32, 15, 82],
    face: [35, 25, 0],
    back: "M29 24L28 9 39 10M13 30L3 25",
    solid: "M1 37c5-5 7-5 12 0s7 5 12 0 7-5 12 0c4 4 6 5 10 1v8H1z",
  },
  pullUp: {
    bean: [24, 22, 26, 19, 0],
    face: [24, 18, 0],
    back: "M16 20L9 15V5M32 20L39 15V5M20 33L18 43H14M28 33L30 43H34",
    prop: "M3 5H45",
  },
  dip: {
    bean: [24, 18, 27, 18, 0],
    face: [24, 14, 0],
    back: "M17 17L7 15 9 26M31 17L41 15 39 26M21 29V42M27 29V42",
    prop: "M4 28H14M34 28H44M9 28V45M39 28V45",
  },
  deadlift: {
    bean: [24, 17, 28, 20, 0],
    face: [24, 13, 0],
    back: "M15 19L12 34M33 19L36 34M20 29V43H16M28 29V43H32",
    prop: "M2 35H46",
    heavy: "M6 28V42M42 28V42",
  },
  bentRow: {
    bean: [24, 18, 30, 16, 62],
    face: [30.5, 13, 0],
    back: "M14 24L21 33 16 43H21",
    front: "M29 21V34",
    prop: "M23 36H35",
    heavy: "M23 32V40M35 32V40",
  },
  benchPress: {
    bean: [18, 27, 30, 15, -90],
    face: [10.5, 26, -90],
    back: "M30 28L39 30V43H44M18 24V9",
    prop: "M5 37H32M10 37V45M27 37V45" + dot(18, 9, 7),
    solid: dot(18, 9, 2.5),
  },
  overheadPress: {
    bean: [24, 25, 25, 19, 0],
    face: [24, 21, 0],
    back: "M16 24L9 19V7M32 24L39 19V7M20 35V44H15M28 35V44H33",
    prop: "M3 7H45",
    heavy: "M4 2V12M44 2V12",
  },
  curl: {
    bean: [24, 18, 28, 19, 0],
    face: [24, 14, 0],
    back: STAND + "M16 21L7 26V16M32 21L41 26V16",
    prop: "M3 14H11M37 14H45",
    heavy: "M3 11V17M11 11V17M37 11V17M45 11V17",
  },
  lateralRaise: {
    bean: [24, 18, 28, 19, 0],
    face: [24, 14, 0],
    back: STAND + "M16 19H6M32 19H42",
    prop: "M5 14V24M43 14V24",
    heavy: "M3 14H7M3 24H7M41 14H45M41 24H45",
  },
  triceps: {
    bean: [24, 24, 26, 19, 0],
    face: [24, 21, 0],
    back: "M17 19L11 9 20 6M31 19L37 9 28 6M19 34V44H14M29 34V44H34",
    prop: "M18 5H30",
    heavy: "M17 2V8M31 2V8",
  },
  kettlebell: {
    bean: [19, 18, 28, 18, 8],
    face: [22.5, 13, 4],
    back: "M22 29L27 43H32M15 30L10 43H15",
    front: "M21 25L35 20",
    prop: "M34 22C32 14 44 14 42 22",
    solid: dot(38, 25.5, 5.5),
  },
  calfRaise: {
    bean: [23, 16, 26, 18, 0],
    face: [25, 12, 0],
    back: "M19 27V37L24 42M27 27V37L32 42M15 18L10 25M31 18L36 25",
    prop: "M16 46H40M12 33V41",
  },
  punch: {
    bean: [18, 18, 28, 18, 8],
    face: [20.5, 13, 4],
    back: "M21 29L27 43H32M14 30L8 43H13M24 17H35",
    front: "M14 21L22 25 27 22",
    solid: dot(37, 17, 5) + dot(28, 23, 4.5),
    prop: "M43 9L45 7M43 25L45 27",
  },
  downDog: {
    bean: [20, 22, 29, 16, -145],
    face: [16, 27.5, -150],
    back: "M14 30L4 43M27 15L35 43H40M29 16L42 40",
  },
  stretch: {
    bean: [24, 19, 28, 19, 16],
    face: [26, 15, 12],
    back: "M19 29L16 43H11M26 30L31 43H36M18 14L21 3 35 3M31 21L38 28 31 32",
  },
  breathe: {
    bean: [24, 20, 28, 20, 0],
    face: [24, 16, 0],
    eyesShut: true,
    back: "M15 21L8 32M33 21L40 32",
    front: "M17 33L7 41 30 43M31 33L41 41 18 43",
    prop: "M8 15C7 11 8 8 10 5M40 15C41 11 40 8 38 5",
  },
  weights: {
    bean: [22, 18, 28, 19, 0],
    face: [22, 14, 0],
    back: "M17 29V43H12M27 29V43H32M30 21L39 22V11M14 20L6 25 13 29",
    prop: "M33 8H45",
    heavy: "M33 4V12M45 4V12",
  },
  flex: {
    bean: [24, 18, 29, 20, 0],
    face: [24, 12, 0],
    back: "M19 29V43H14M29 29V43H34M16 21H5L8 9M32 21H43L40 9",
    // Biceps, shoulders and fists
    muscle: "M5 20C6 12 14 11 16 20zM43 20C42 12 34 11 32 20z" + dot(8.5, 8, 3) + dot(39.5, 8, 3),
    abs: "M24 22.5V30M20.5 24H27.5M20.5 27.5H27.5",
    prop: "M3 4L1.5 2M45 4L46.5 2",
  },
};

const svg = {
  viewBox: "0 0 48 48",
  fill: "none",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function Bean({ bean: [x, y, length, thick, lean] }: Pick<Pose, "bean">) {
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
function Face({ face: [x, y, turn], eyesShut }: Pick<Pose, "face" | "eyesShut">) {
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

/** Buddy doing a move. He takes the text colour. */
export function Buddy({ move, className = "" }: { move: Move; className?: string }) {
  const { bean, face, eyesShut, back, front, prop, heavy, solid, muscle, abs, extra } = POSES[move];
  return (
    <svg {...svg} className={`shrink-0 ${className}`}>
      {prop && <path d={prop} className="stroke-soft" strokeWidth="2.6" />}
      {heavy && <path d={heavy} className="stroke-soft" strokeWidth="4" />}
      {back && <path d={back} className="stroke-ink" strokeWidth="3.4" />}
      {muscle && <path d={muscle} className="fill-ink" />}
      {extra && <path d={extra} fill="currentColor" />}
      <Bean bean={bean} />
      {abs && <path d={abs} className="stroke-board" strokeWidth="1.3" />}
      <Face face={face} eyesShut={eyesShut} />
      {solid && <path d={solid} className="fill-soft" />}
      {front && <path d={front} className="stroke-ink" strokeWidth="3.4" />}
    </svg>
  );
}

/** Buddy on his back, out cold. The Zs drift while the row is hovered. */
export function BuddyAsleep({ className = "" }: { className?: string }) {
  return (
    <svg {...svg} className={`shrink-0 ${className}`}>
      <path d="M33 40L44 43.5M33 36L45 36V32" className="stroke-ink" strokeWidth="3.4" />
      <Bean bean={[20, 36, 35, 17, -90]} />
      <Face face={[11, 35, -90]} eyesShut />
      <g stroke="currentColor" className="zzz">
        <path d="M17 20h5l-5 6h5" strokeWidth="2.6" />
        <path d="M25 11h6.5l-6.5 7.5h6.5" strokeWidth="3" />
        <path d="M34 2h9l-9 10h9" strokeWidth="3.5" />
      </g>
    </svg>
  );
}
