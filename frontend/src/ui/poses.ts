import type { Move } from "../lib/moves";

/* Buddy is a bean in the colour of the row, with ink limbs, on a 48 grid. Each pose names
   its arms and legs, so that any pose can move into any other. */
interface Pose {
  /** Centre x and y, length, thickness, lean. Upright is 0, head to the right is 90, flat on
      the back with the head to the left is -90. */
  bean: [number, number, number, number, number];
  /** Centre x and y, turn. On his back the face turns with him, to look at the ceiling. */
  face: [number, number, number];
  eyesShut?: boolean;
  /** One line per limb, from the shoulder or hip out, with at most four joints. A single line
      is both limbs, one behind the other. Where there are two, the left one comes first. */
  arms: string[];
  legs: string[];
  /** Limbs drawn over the bean. The others are behind it. */
  inFront?: ("arms" | "legs" | "arm0" | "arm1" | "leg0" | "leg1")[];
  /** Equipment and motion: lines behind him, heavy lines (plates), solid shapes. */
  prop?: string;
  heavy?: string;
  solid?: string;
  muscle?: string;
  abs?: string;
  /** More of the bean itself. */
  extra?: string;
  snores?: boolean;
}

export type PoseName = Move | "asleep";
type Point = [number, number];
/** Arms, then legs. */
type Limb = { joints: Point[]; inFront: boolean };

/** Buddy at one instant, in a pose or on the way between two. */
export interface Figure {
  bean: Pose["bean"];
  face: Pose["face"];
  eyesShut: boolean;
  limbs: Limb[];
  /** What cannot move and fades instead: equipment, muscles, snores. */
  extras: { pose: Pose; opacity: number }[];
}

export const dot = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const MOVES: Record<Move, Pose> = {
  plank: {
    bean: [25, 25, 37, 15, 83],
    face: [34.5, 22, 0],
    arms: ["M33 30V42H41"],
    legs: ["M11 29L4 42H8"],
  },
  sidePlank: {
    bean: [24, 26, 34, 16, 65],
    face: [31, 22, 60],
    arms: ["M33 28V42H41", "M26 20L20 4"],
    legs: ["M12 32L4 42"],
  },
  pushUp: {
    bean: [23, 23, 36, 15, 68],
    face: [32.5, 18, -12],
    arms: ["M32 24V43H38"],
    legs: ["M10 30L4 43H8"],
  },
  sitUp: {
    bean: [17, 26, 30, 16, -35],
    face: [14, 20, -25],
    arms: ["M19 27L30 21"],
    legs: ["M21 37L32 26 39 43H44"],
    inFront: ["arms"],
  },
  bicycle: {
    bean: [17, 33, 30, 16, -75],
    face: [10.5, 31, -72],
    arms: ["M18 28L14 18 7 22"],
    legs: ["M28 33L30 19 41 17", "M28 37L45 36"],
  },
  legRaise: {
    bean: [18, 35, 31, 15, -90],
    face: [10, 34, -90],
    arms: ["M20 43.5H36"],
    legs: ["M27 34V8H22", "M31 36L35 12H30"],
    prop: "M45 35C46 28 45.5 22 43 17",
  },
  flutter: {
    bean: [18, 35, 31, 15, -90],
    face: [10, 34, -90],
    arms: ["M16 43.5H30"],
    legs: ["M31 34L44 21 41 18", "M31 38L46 37V33"],
  },
  vUp: {
    bean: [16, 28, 28, 16, -40],
    face: [13, 23, -32],
    arms: ["M19 28L32 18"],
    legs: ["M23 36L41 14", "M25 39L45 20"],
    inFront: ["arms"],
  },
  twist: {
    bean: [16, 26, 29, 16, -30],
    face: [13.6, 19, -20],
    arms: ["M18 27L30 23"],
    legs: ["M21 37L32 29 42 39H46"],
    inFront: ["arms"],
    solid: dot(33, 21, 5),
    prop: "M27 8C34 8 40 12 42 18",
  },
  superman: {
    bean: [24, 34, 32, 14, 86],
    face: [33, 32, -8],
    arms: ["M35 32L46 23"],
    legs: ["M12 35L2 28"],
    solid: "M32 27.5C24 16 13 21 4 11C5 21 9 29 18 29z",
  },
  deadBug: {
    bean: [18, 36, 31, 15, -90],
    face: [10, 35, -90],
    arms: ["M15 30V13", "M20 30L27 15"],
    legs: ["M30 35L32 22H43", "M31 39L46 36"],
  },
  birdDog: {
    bean: [24, 24, 29, 15, 88],
    face: [31, 22, 0],
    arms: ["M35 23L45 17", "M32 29V43H36"],
    legs: ["M13 24L3 17", "M16 29V42H8"],
  },
  donkeyKick: {
    bean: [25, 24, 29, 15, 88],
    face: [32, 22, 0],
    arms: ["M34 29V43H38"],
    legs: ["M14 23L6 21V8H3", "M19 29V42H11"],
  },
  bridge: {
    bean: [18, 31, 31, 15, -112],
    face: [10.5, 33, -105],
    arms: ["M15 43.5H30"],
    legs: ["M29 27L40 25V43H45"],
  },
  mountainClimber: {
    bean: [25, 20, 33, 15, 72],
    face: [33.7, 15.5, -5],
    arms: ["M34 22V43H39"],
    legs: ["M12 26L3 42", "M17 27L29 34 21 42"],
    inFront: ["leg1"],
  },
  bearCrawl: {
    bean: [24, 23, 32, 17, 84],
    face: [33, 21, 0],
    arms: ["M28 28L24 43H28", "M34 28L38 43H42"],
    legs: ["M17 29L20 36 14 43H18", "M11 27L4 34 5 43"],
    extra: dot(27.5, 14, 3.5) + dot(37.5, 13.5, 3.5),
  },
  burpee: {
    bean: [24, 20, 26, 20, 0],
    face: [24, 17, 0],
    arms: ["M16 14L7 3", "M32 14L41 3"],
    legs: ["M19 30L12 34 16 40", "M29 30L36 34 32 40"],
    prop: "M15 46H33",
  },
  squat: {
    bean: [24, 20, 30, 22, 0],
    face: [24, 15.5, 0],
    arms: ["M14 20L5 15", "M34 20L43 15"],
    legs: ["M17 30L8 32 11 44H7", "M31 30L40 32 37 44H41"],
  },
  barbellSquat: {
    bean: [24, 21, 28, 21, 0],
    face: [24, 17, 0],
    arms: ["M15 23L10 16", "M33 23L38 16"],
    legs: ["M17 31L9 33 12 44H8", "M31 31L39 33 36 44H40"],
    prop: "M2 16H46",
    heavy: "M5 9V23M43 9V23",
  },
  wallSit: {
    bean: [17, 19, 28, 17, 0],
    face: [17.8, 15, 0],
    arms: ["M19 24L29 23"],
    legs: ["M18 30H33V43H38"],
    inFront: ["arms"],
    prop: "M5 3V45",
  },
  lunge: {
    bean: [22, 17, 27, 18, 5],
    face: [24, 13, 3],
    arms: ["M17 20L22 25"],
    legs: ["M19 28L16 40H5", "M25 28L36 30V43H41"],
    inFront: ["arms"],
  },
  stepUp: {
    bean: [19, 17, 26, 17, 8],
    face: [22, 13, 5],
    arms: ["M23 20L33 17"],
    legs: ["M17 28L13 44H18", "M22 27L33 25V35H38"],
    prop: "M25 39H45V45H25z",
  },
  boxJump: {
    bean: [17, 16, 24, 17, 15],
    face: [20, 13, 10],
    arms: ["M22 17L33 11"],
    legs: ["M17 26L26 28 22 35H26"],
    prop: "M30 31H45V45H30zM8 37V43M14 39V45",
  },
  jumpingJack: {
    bean: [24, 20, 26, 19, 0],
    face: [24, 17, 0],
    arms: ["M16 15L7 4", "M32 15L41 4"],
    legs: ["M20 30L11 43H6", "M28 30L37 43H42"],
    prop: "M5 18C4 21 4 24 5 27M43 18C44 21 44 24 43 27",
  },
  highKnees: {
    bean: [23, 17, 27, 18, 5],
    face: [25, 13, 3],
    arms: ["M16 19L8 23 6 16", "M31 17L39 17 41 9"],
    legs: ["M20 28V43H25", "M25 27L37 25V35H42"],
  },
  run: {
    bean: [23.5, 19, 30, 20, 12],
    face: [27.5, 15, 7],
    arms: ["M15 20L7 24 5 18", "M33 18L41 21 44 15"],
    legs: ["M19 31L10 35 5 30", "M28 31L36 35 33 44H38"],
  },
  walk: {
    bean: [23, 17, 27, 19, 0],
    face: [26, 13, 0],
    arms: ["M15 18L8 26", "M31 18L39 23"],
    legs: ["M20 28L12 42 15 44", "M25 28L32 43H37"],
  },
  jumpRope: {
    bean: [24, 22, 24, 18, 0],
    face: [24, 19, 0],
    arms: ["M16 23L8 27", "M32 23L40 27"],
    legs: ["M20 32V40H16", "M28 32V40H32"],
    prop: "M8 27C-2 7 12 3 24 3S50 7 40 27M16 46H32",
  },
  rower: {
    bean: [15, 23, 27, 17, -12],
    face: [15.5, 18, -5],
    arms: ["M18 25H30"],
    legs: ["M18 34L29 25 37 37"],
    inFront: ["arms"],
    prop: "M5 42H45M30 25L41 29V42",
  },
  bike: {
    bean: [22, 16, 26, 16, 35],
    face: [26, 11.5, 5],
    arms: ["M27 19L37 21"],
    legs: ["M17 25L28 28 24 38"],
    prop: dot(9, 38, 7) + dot(39, 38, 7) + "M37 21L39 38M9 38H24",
  },
  swim: {
    bean: [26, 28, 32, 15, 82],
    face: [35, 25, 0],
    arms: ["M29 24L28 9 39 10"],
    legs: ["M13 30L3 25"],
    solid: "M1 37c5-5 7-5 12 0s7 5 12 0 7-5 12 0c4 4 6 5 10 1v8H1z",
  },
  pullUp: {
    bean: [24, 22, 26, 19, 0],
    face: [24, 18, 0],
    arms: ["M16 20L9 15V5", "M32 20L39 15V5"],
    legs: ["M20 33L18 43H14", "M28 33L30 43H34"],
    prop: "M3 5H45",
  },
  dip: {
    bean: [24, 18, 27, 18, 0],
    face: [24, 14, 0],
    arms: ["M17 17L7 15 9 26", "M31 17L41 15 39 26"],
    legs: ["M21 29V42", "M27 29V42"],
    prop: "M4 28H14M34 28H44M9 28V45M39 28V45",
  },
  deadlift: {
    bean: [24, 17, 28, 20, 0],
    face: [24, 13, 0],
    arms: ["M15 19L12 34", "M33 19L36 34"],
    legs: ["M20 29V43H16", "M28 29V43H32"],
    prop: "M2 35H46",
    heavy: "M6 28V42M42 28V42",
  },
  bentRow: {
    bean: [24, 18, 30, 16, 62],
    face: [30.5, 13, 0],
    arms: ["M29 21V34"],
    legs: ["M14 24L21 33 16 43H21"],
    inFront: ["arms"],
    prop: "M23 36H35",
    heavy: "M23 32V40M35 32V40",
  },
  benchPress: {
    bean: [18, 27, 30, 15, -90],
    face: [10.5, 26, -90],
    arms: ["M18 24V9"],
    legs: ["M30 28L39 30V43H44"],
    prop: "M5 37H32M10 37V45M27 37V45" + dot(18, 9, 7),
    solid: dot(18, 9, 2.5),
  },
  overheadPress: {
    bean: [24, 25, 25, 19, 0],
    face: [24, 21, 0],
    arms: ["M16 24L9 19V7", "M32 24L39 19V7"],
    legs: ["M20 35V44H15", "M28 35V44H33"],
    prop: "M3 7H45",
    heavy: "M4 2V12M44 2V12",
  },
  curl: {
    bean: [24, 18, 28, 19, 0],
    face: [24, 14, 0],
    arms: ["M16 21L7 26V16", "M32 21L41 26V16"],
    legs: ["M19 29V43H14", "M29 29V43H34"],
    prop: "M3 14H11M37 14H45",
    heavy: "M3 11V17M11 11V17M37 11V17M45 11V17",
  },
  lateralRaise: {
    bean: [24, 18, 28, 19, 0],
    face: [24, 14, 0],
    arms: ["M16 19H6", "M32 19H42"],
    legs: ["M19 29V43H14", "M29 29V43H34"],
    prop: "M5 14V24M43 14V24",
    heavy: "M3 14H7M3 24H7M41 14H45M41 24H45",
  },
  triceps: {
    bean: [24, 24, 26, 19, 0],
    face: [24, 21, 0],
    arms: ["M17 19L11 9 20 6", "M31 19L37 9 28 6"],
    legs: ["M19 34V44H14", "M29 34V44H34"],
    prop: "M18 5H30",
    heavy: "M17 2V8M31 2V8",
  },
  kettlebell: {
    bean: [19, 18, 28, 18, 8],
    face: [22.5, 13, 4],
    arms: ["M21 25L35 20"],
    legs: ["M15 30L10 43H15", "M22 29L27 43H32"],
    inFront: ["arms"],
    prop: "M34 22C32 14 44 14 42 22",
    solid: dot(38, 25.5, 5.5),
  },
  calfRaise: {
    bean: [23, 16, 26, 18, 0],
    face: [25, 12, 0],
    arms: ["M15 18L10 25", "M31 18L36 25"],
    legs: ["M19 27V37L24 42", "M27 27V37L32 42"],
    prop: "M16 46H40M12 33V41",
  },
  punch: {
    bean: [18, 18, 28, 18, 8],
    face: [20.5, 13, 4],
    arms: ["M14 21L22 25 27 22", "M24 17H35"],
    legs: ["M14 30L8 43H13", "M21 29L27 43H32"],
    inFront: ["arm0"],
    solid: dot(37, 17, 5) + dot(28, 23, 4.5),
    prop: "M43 9L45 7M43 25L45 27",
  },
  downDog: {
    bean: [20, 22, 29, 16, -145],
    face: [16, 27.5, -150],
    arms: ["M14 30L4 43"],
    legs: ["M27 15L35 43H40", "M29 16L42 40"],
  },
  stretch: {
    bean: [24, 19, 28, 19, 16],
    face: [26, 15, 12],
    arms: ["M18 14L21 3 35 3", "M31 21L38 28 31 32"],
    legs: ["M19 29L16 43H11", "M26 30L31 43H36"],
  },
  breathe: {
    bean: [24, 20, 28, 20, 0],
    face: [24, 16, 0],
    eyesShut: true,
    arms: ["M15 21L8 32", "M33 21L40 32"],
    legs: ["M17 33L7 41 30 43", "M31 33L41 41 18 43"],
    inFront: ["legs"],
    prop: "M8 15C7 11 8 8 10 5M40 15C41 11 40 8 38 5",
  },
  weights: {
    bean: [22, 18, 28, 19, 0],
    face: [22, 14, 0],
    arms: ["M14 20L6 25 13 29", "M30 21L39 22V11"],
    legs: ["M17 29V43H12", "M27 29V43H32"],
    prop: "M33 8H45",
    heavy: "M33 4V12M45 4V12",
  },
  flex: {
    bean: [24, 18, 29, 20, 0],
    face: [24, 12, 0],
    arms: ["M16 21H5L8 9", "M32 21H43L40 9"],
    legs: ["M19 29V43H14", "M29 29V43H34"],
    // Biceps, shoulders and fists
    muscle: "M5 20C6 12 14 11 16 20zM43 20C42 12 34 11 32 20z" + dot(8.5, 8, 3) + dot(39.5, 8, 3),
    abs: "M24 22.5V30M20.5 24H27.5M20.5 27.5H27.5",
    prop: "M3 4L1.5 2M45 4L46.5 2",
  },
};

const POSES: Record<PoseName, Pose> = {
  ...MOVES,
  asleep: {
    bean: [20, 36, 35, 17, -90],
    face: [11, 35, -90],
    eyesShut: true,
    // Out of sight behind him
    arms: ["M18 36H18"],
    legs: ["M33 40L44 43.5", "M33 36L45 36V32"],
    snores: true,
  },
};

const JOINTS = 4;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

/** The joints of a line made of M, L, H and V, brought up to four. */
function joints(path: string): Point[] {
  const points: Point[] = [];
  let [x, y] = [0, 0];
  for (const [, command, rest] of path.matchAll(/([MLHV])([^MLHV]*)/g)) {
    const numbers = rest.trim().split(/\s+/).map(Number);
    if (command === "H") points.push([(x = numbers[0]), y]);
    else if (command === "V") points.push([x, (y = numbers[0])]);
    else
      for (let i = 0; i < numbers.length; i += 2)
        points.push([(x = numbers[i]), (y = numbers[i + 1])]);
  }
  // A straight limb still has a knee or an elbow, halfway.
  if (points.length === 2) points.splice(1, 0, lerp(points[0], points[1], 0.5));
  while (points.length < JOINTS) points.push(points[points.length - 1]);
  return points;
}

function figure(pose: Pose): Figure {
  const limbs = (["arm", "leg"] as const).flatMap((kind) =>
    ([0, 1] as const).map((i) => {
      const lines = pose[`${kind}s`];
      const inFront = pose.inFront?.some((l) => l === `${kind}s` || l === `${kind}${i}`);
      return { joints: joints(lines[i] ?? lines[0]), inFront: !!inFront };
    })
  );
  const { bean, face, eyesShut = false } = pose;
  return { bean, face, eyesShut, limbs, extras: [{ pose, opacity: 1 }] };
}

export const FIGURES = Object.fromEntries(
  Object.entries(POSES).map(([name, pose]) => [name, figure(pose)])
) as Record<PoseName, Figure>;

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Goes a little too far, then settles. */
const spring = (t: number) => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2;
/** The same angle, from -180 to 180. */
const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

function rotate([x, y]: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
}

/** The place on the bean in `to` that answers to a place on the bean in `a` and in `b`. */
function ride(
  a: Figure["bean"],
  p: Point,
  b: Figure["bean"],
  q: Point,
  to: Figure["bean"],
  t: number
) {
  // Measured in beans, so that it squashes with him.
  const place = (bean: Figure["bean"], [x, y]: Point): Point => {
    const [across, along] = rotate([x - bean[0], y - bean[1]], -bean[4]);
    return [across / bean[3], along / bean[2]];
  };
  const [across, along] = lerp(place(a, p), place(b, q), t);
  const [x, y] = rotate([across * to[3], along * to[2]], to[4]);
  return [x + to[0], y + to[1]] as Point;
}

/** Buddy on his way from one figure to another, `t` from 0 to 1. His face, shoulders and hips
    ride on the bean, which turns the short way round. His other joints go straight there. */
export function between(from: Figure, to: Figure, t: number): Figure {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const [a, b, eased] = [from.bean, to.bean, smooth(t)];
  const turn = wrap(b[4] - a[4]);
  // He tucks in halfway, more so for a big turn.
  const tuck = Math.sin(Math.PI * t) * Math.min(1, (Math.abs(turn) + 40) / 130);
  const go = (i: number) => mix(a[i], b[i], spring(t));
  const bean: Figure["bean"] = [
    go(0),
    go(1),
    go(2) * (1 - 0.13 * tuck),
    go(3) * (1 + 0.1 * tuck),
    a[4] + turn * spring(t),
  ];
  const [x, y] = ride(a, [from.face[0], from.face[1]], b, [to.face[0], to.face[1]], bean, eased);
  const tilt = mix(wrap(from.face[2] - a[4]), wrap(to.face[2] - b[4]), eased);
  const nearer = t < 0.5 ? from : to;
  return {
    bean,
    face: [x, y, bean[4] + tilt],
    eyesShut: nearer.eyesShut,
    limbs: from.limbs.map((limb, n) => {
      const target = to.limbs[n].joints;
      // Hands and feet set off a little after elbows and knees, arms more than legs.
      const lag = n < 2 ? 0.05 : 0.02;
      return {
        inFront: nearer.limbs[n].inFront,
        joints: limb.joints.map((p, i) =>
          i === 0
            ? ride(a, p, b, target[0], bean, eased)
            : lerp(p, target[i], smooth(clamp((t - lag * i) / (1 - lag * (JOINTS - 1)))))
        ),
      };
    }),
    extras: [
      ...from.extras.map((e) => ({ ...e, opacity: e.opacity * clamp(1 - t / 0.4) })),
      ...to.extras.map((e) => ({ ...e, opacity: e.opacity * clamp((t - 0.55) / 0.45) })),
    ].filter((e) => e.opacity > 0),
  };
}
