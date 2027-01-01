// Which drawing goes with an exercise name. First rule that fits wins, so the more
// particular name has to come before the word it contains.

const RULES = [
  ["sidePlank", /side plank|copenhagen/],
  ["mountainClimber", /(?<!stair )climber/],
  ["pushUp", /(push|press) ?up|plank (to|tap)/],
  ["plank", /plank|body ?saw|shoulder tap/],
  ["burpee", /burpee|squat thrust|sprawl/],
  ["bicycle", /bicycle|cross ?body crunch/],
  ["twist", /twist|wood ?chop/],
  ["vUp", /\bv ?(up|sit)|hollow|boat|jack ?kni(fe|ves)|toe touch/],
  ["flutter", /flutter|scissor/],
  ["legRaise", /(leg|knee) (raise|lift)|toes to bar/],
  ["sitUp", /sit ?up|crunch/],
  ["deadBug", /dead ?bug/],
  ["birdDog", /bird ?dog/],
  ["donkeyKick", /donkey|hydrant|glute kick ?back/],
  ["bridge", /bridge|hip (thrust|raise)/],
  ["superman", /super ?(man|men|woman)|back extension|cobra/],
  ["downDog", /down(ward)? ?(facing )?dog|inch ?worm|pike/],
  ["bearCrawl", /crawl/],
  ["wallSit", /wall (sit|squat)/],
  ["boxJump", /box jump|(broad|tuck|squat|long) jump|jump(ing)? squat/],
  ["stepUp", /step ?up|stair/],
  ["barbellSquat", /(back|front|barbell|goblet|overhead) squat|leg press|thruster/],
  ["lunge", /lunge|split squat/],
  ["squat", /squat/],
  ["calfRaise", /(calf|heel) raise/],
  ["jumpRope", /(?<!battle )rope|skipping|double ?under|single ?under/],
  ["jumpingJack", /jack|star jump/],
  ["highKnees", /high knee|butt kick|skater/],
  ["kettlebell", /kettle ?bell|\bkb\b|swing/],
  ["deadlift", /dead ?lift|\brdl\b|good ?morning|\bclean|snatch/],
  ["triceps", /tricep(?! dip)|skull ?crusher|push ?down/],
  ["lateralRaise", /(lateral|side|front|arm) raise|\bfl(y|ye|ie)\b|arm circle/],
  ["curl", /curl/],
  ["pullUp", /(pull|chin|muscle) ?up|pull ?down|hang/],
  ["dip", /\bdip/],
  ["benchPress", /bench|chest press|floor press/],
  ["overheadPress", /(overhead|shoulder|military|push|arnold) press|jerk/],
  [
    "bentRow",
    /(bent|barbell|dumbbell|db|cable|seated|pendlay|renegade|inverted|arm) ?(over )?row|face ?pull/,
  ],
  ["rower", /\brow(s|er|ing)?\b|\berg\b/],
  ["bike", /bik(e|ing)|cycl(e|ing)|\bspin/],
  ["swim", /swim|freestyle|backstroke/],
  ["run", /\brun|sprint|jog|shuttle|treadmill/],
  ["walk", /walk|march|hik(e|ing)|elliptical|\bruck|carry/],
  ["punch", /punch|box(ing)?\b|\bjab|uppercut|\bkick/],
  ["breathe", /breath|meditat|savasana|lotus/],
  ["stretch", /stretch|yoga|pose|warm ?up|cool ?down|mobility|side bend|foam roll/],
  ["weights", /press|dumbbell|barbell|\bdb\b|weight|lift|shrug|cable|machine/],
] as const satisfies readonly (readonly [string, RegExp])[];

export type Move = (typeof RULES)[number][0] | "flex";

/** Null when nothing fits. */
export function findMove(name: string): Move | null {
  const plain = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/(\w{2}[^s\W])s\b/g, "$1")
    .trim();
  return RULES.find(([, re]) => re.test(plain))?.[0] ?? null;
}

/** `known` is what the exercise library calls it, for names no rule has heard of. */
export function moveFor(name: string, known?: string): Move {
  return findMove(name) ?? (known ? findMove(known) : null) ?? "flex";
}

/** The move for the last exercise mentioned in a piece of writing. */
export function lastMove(text: string): Move {
  for (const part of text.split(/[\n,;.]+/).reverse()) {
    const move = findMove(part);
    if (move) return move;
  }
  return "flex";
}
