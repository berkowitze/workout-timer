// Draws the round timer: a tank of liquid that drains, inside a ring of blocks that pop
// off one by one. It only ever draws the time it is given. The ring is exact; the liquid
// chases the same value, which is what makes it pour and slosh.

export type Tone = "ready" | "work" | "reps" | "rest";

export interface OrbFrame {
  /** ms left in this step, or null when it waits for the person. */
  left: number | null;
  length: number | null;
  index: number;
  running: boolean;
  tone: Tone;
}

/** The canvas is this much wider than the orb, to leave room for ripples and sparks. */
export const BLEED = 1.36;

const TAU = Math.PI * 2;
const TOP = -Math.PI / 2;
const COLUMNS = 48;
const SIM_STEP = 1 / 120;
const UNITS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];

/** Seconds each block stands for: one, unless that would make too many to tell apart. */
export function blockSeconds(length: number): number {
  return UNITS.find((u) => length / u <= 60) ?? length / 60;
}

const BRIM = 1.02; // just over the top, so that full has no gap
const HEADROOM = 0.95; // and just under it from then on, so that progress shows

/**
 * How high to draw the liquid, where 1 is the top. A small lie: it is at the brim while
 * it is being poured, then from about a second in it drops to (just under) the real level.
 * Otherwise time spent filling means nobody ever sees it full, and on a long step nobody
 * sees it move. The ring and the number never do this.
 */
export function tankLevel(left: number, length: number): number {
  const hold = Math.min(350, length * 0.07);
  const drop = Math.min(1200, length * 0.25);
  const t = Math.min(1, Math.max(0, (length - left - hold) / drop));
  return BRIM + ((left / length) * HEADROOM - BRIM) * t * t * (3 - 2 * t);
}

interface Bubble {
  x: number;
  y: number;
  size: number;
  speed: number;
  phase: number;
}
interface Ripple {
  age: number;
  strength: number;
}
interface Popped {
  age: number;
  from: number;
  to: number;
  sparks: { angle: number; speed: number }[];
}

export function createOrb(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const height = new Float32Array(COLUMNS);
  const speed = new Float32Array(COLUMNS);
  let bubbles: Bubble[] = [];
  let ripples: Ripple[] = [];
  let popped: Popped[] = [];
  let level = 0;
  let flow = 0; // 0 when paused, 1 when running: how alive everything is
  let clock = 0; // runs at the speed of `flow`, so a pause slows to a stop
  let thump = 0;
  let owed = 0;
  let spawn = 0;
  let previous: { at: number; frame: OrbFrame } | null = null;
  let colours = { tone: "" as string, fill: "", light: "", well: "", on: "" };

  function kick(at: number, force: number, spread = 3) {
    const middle = at * (COLUMNS - 1);
    for (let i = 0; i < COLUMNS; i++) speed[i] += force * Math.exp(-(((i - middle) / spread) ** 2));
  }

  function simulate(dt: number) {
    owed += dt;
    while (owed >= SIM_STEP) {
      owed -= SIM_STEP;
      for (let i = 0; i < COLUMNS; i++) {
        const l = height[Math.max(0, i - 1)];
        const r = height[Math.min(COLUMNS - 1, i + 1)];
        speed[i] += (900 * (l + r - 2 * height[i]) - 14 * height[i] - 3.2 * speed[i]) * SIM_STEP;
      }
      for (let i = 0; i < COLUMNS; i++) height[i] += speed[i] * SIM_STEP;
    }
  }

  /** Notice what changed since the last frame and make a fuss about it. */
  function react(frame: OrbFrame) {
    const before = previous?.frame;
    if (!before) return;
    if (before.index !== frame.index) {
      kick(Math.random(), 1.2, 8);
      ripples.push({ age: 0, strength: 1 });
      thump = 1;
      popped = [];
      return;
    }
    if (before.running !== frame.running) kick(0.5, frame.running ? 0.6 : -0.6, 6);
    if (before.left === null || frame.left === null || !before.length || !frame.length) return;
    if (before.length !== frame.length || frame.left > before.left) {
      kick(0.5, 1.2, 5); // time was added: pour it in
      return;
    }
    const second = Math.ceil(frame.left / 1000);
    if (second !== Math.ceil(before.left / 1000)) {
      const closing = second <= 3 && second > 0;
      if (closing) thump = 0.6; // with each beep
      // Everything else happens every other second, and the liquid is left alone at the end.
      if (second % 2 === 0) {
        if (closing || frame.tone === "work")
          ripples.push({ age: 0, strength: closing ? 0.5 : 0.25 });
        if (!closing) kick(Math.random(), frame.tone === "rest" ? 0.12 : 0.25);
      }
    }
    const unit = blockSeconds(frame.length / 1000) * 1000;
    const block = Math.floor((frame.length - frame.left) / unit);
    const quiet = unit === 1000 && second % 2 !== 0;
    if (!quiet && block === Math.floor((before.length - before.left) / unit) + 1) {
      const from = ((block - 1) * unit * TAU) / frame.length;
      const to = (block * unit * TAU) / frame.length;
      popped.push({
        age: 0,
        from,
        to,
        sparks: Array.from({ length: frame.tone === "rest" ? 0 : 3 }, () => ({
          angle: to + (Math.random() - 0.5) * 0.35,
          speed: 0.5 + Math.random(),
        })),
      });
    }
  }

  function readColours(tone: Tone) {
    if (colours.tone === tone) return;
    const css = getComputedStyle(canvas);
    const get = (name: string) => css.getPropertyValue(name).trim();
    colours = {
      tone,
      fill: get("--fill"),
      light: get("--light"),
      well: get("--well"),
      on: get("--on"),
    };
  }

  /** Returns whether anything is still moving, so a paused screen can stop drawing. */
  function draw(frame: OrbFrame, now: number): boolean {
    if (!ctx || canvas.width === 0) return false;
    const calm = still.matches;
    const dt = previous ? Math.min(0.05, Math.max(0, (now - previous.at) / 1000)) : 0;
    readColours(frame.tone);
    if (!calm) react(frame);
    previous = { at: now, frame };

    const timed = frame.left !== null && !!frame.length;
    const share = timed ? tankLevel(frame.left!, frame.length!) : 0.62;
    // Falls from 1 to 0 over the last seconds, so the liquid is flat by the time it runs out.
    const settle = timed ? Math.min(1, Math.max(0, (frame.left! - 1000) / 6000)) : 1;
    flow += ((frame.running ? 1 : 0) - flow) * (1 - Math.exp(-dt * 4));
    clock += dt * flow;
    level = calm ? share : level + (share - level) * (1 - Math.exp(-dt * 7));
    thump *= Math.exp(-dt * 6);
    if (!calm) simulate(dt);

    const side = canvas.width;
    const outer = side / BLEED / 2;
    const band = outer * 0.085;
    const ring = outer - band / 2;
    const tank = outer - band - outer * 0.045;
    const breath = frame.tone === "rest" ? 0.018 * Math.sin((clock * TAU) / 8) : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, side, side);
    ctx.translate(side / 2, side / 2);

    // Ripples spreading out behind everything
    ctx.strokeStyle = colours.on;
    for (const r of ripples) {
      r.age += dt / 1.1;
      if (r.age >= 1) continue;
      ctx.globalAlpha = r.strength * 0.5 * (1 - r.age) ** 2;
      ctx.lineWidth = band * 0.5 * (1 - r.age) + 1;
      ctx.beginPath();
      ctx.arc(0, 0, outer * (1 + r.age * (BLEED - 1.04)), 0, TAU);
      ctx.stroke();
    }
    ripples = ripples.filter((r) => r.age < 1);

    const scale = calm ? 1 : 1 + breath + thump * 0.035;
    ctx.scale(scale, scale);

    // The tank and its liquid
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, tank, 0, TAU);
    ctx.fillStyle = colours.well;
    ctx.fill();
    ctx.clip();
    const surface = tank - 2 * tank * level;
    // No waves at the brim, where they would open a gap.
    const room = Math.min(1, Math.max(0, (1 - level) / 0.1));
    const swell = calm
      ? 0
      : tank * (frame.tone === "rest" ? 0.013 : 0.019) * (0.25 + 0.75 * flow) * settle * room;
    const pace = frame.tone === "rest" ? 0.8 : 1.3;
    const top = (x: number, layer: number) => {
      const u = x / tank;
      const i = ((u + 1) / 2) * (COLUMNS - 1);
      const at = Math.min(COLUMNS - 2, Math.max(0, Math.floor(i)));
      const splash = height[at] + (height[at + 1] - height[at]) * (i - at);
      return (
        surface +
        swell * Math.sin(u * 3.1 + clock * pace + layer * 2.3) +
        swell * 0.5 * Math.sin(u * 5.7 - clock * pace * 1.35 + layer) -
        tank * splash * settle * room * (layer ? 0.6 : 1) -
        layer * swell * 0.7
      );
    };
    const trace = (layer: number) => {
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const x = -tank + (i / 64) * tank * 2;
        if (i === 0) ctx.moveTo(x, top(x, layer));
        else ctx.lineTo(x, top(x, layer));
      }
    };
    for (const layer of [1, 0]) {
      trace(layer);
      ctx.lineTo(tank, tank);
      ctx.lineTo(-tank, tank);
      ctx.closePath();
      ctx.fillStyle = layer ? colours.light : colours.fill;
      ctx.fill();
    }
    trace(0);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = colours.on;
    ctx.lineWidth = tank * 0.012;
    ctx.stroke();

    // Bubbles, thinning out at the end
    if (!calm) {
      const rate = (frame.tone === "rest" ? 1.2 : 2.5) * settle;
      spawn += dt * flow * rate;
      while (spawn >= 1) {
        spawn -= 1;
        const x = (Math.random() * 2 - 1) * 0.75;
        bubbles.push({
          x,
          y: Math.sqrt(1 - x * x),
          size: 0.012 + Math.random() ** 2 * 0.04,
          speed: 0.25 + Math.random() * 0.35,
          phase: Math.random() * TAU,
        });
      }
      ctx.fillStyle = colours.on;
      ctx.globalAlpha = 0.26;
      bubbles = bubbles.filter((b) => {
        b.y -= b.speed * dt * flow;
        const x = (b.x + 0.025 * Math.sin(clock * 3 + b.phase)) * tank;
        if (b.y * tank - b.size * tank <= top(x, 0)) {
          kick((b.x + 1) / 2, b.size * 3, 1.5);
          return false;
        }
        ctx.beginPath();
        ctx.arc(x, b.y * tank, b.size * tank, 0, TAU);
        ctx.fill();
        return true;
      });
    }
    ctx.restore();

    // The ring
    ctx.strokeStyle = colours.on;
    ctx.fillStyle = colours.on;
    ctx.lineWidth = band;
    const arc = (from: number, to: number, radius = ring) => {
      ctx.moveTo(radius * Math.cos(TOP + from), radius * Math.sin(TOP + from));
      ctx.arc(0, 0, radius, TOP + from, TOP + to);
    };
    if (timed) {
      const length = frame.length!;
      const unit = blockSeconds(length / 1000) * 1000;
      const spent = length - frame.left!;
      const angle = (ms: number) => (Math.min(ms, length) * TAU) / length;
      const gap = Math.min(0.03, angle(unit) * 0.3);
      for (const lit of [false, true]) {
        ctx.beginPath();
        for (let at = 0; at < length; at += unit) {
          const end = angle(at + unit) - gap / 2;
          const from = Math.max(angle(at) + gap / 2, lit ? angle(spent) : 0);
          if (end > from) arc(from, end);
        }
        ctx.globalAlpha = lit ? 1 : 0.16;
        ctx.stroke();
      }
      if (frame.left! > 0) {
        const head = TOP + angle(spent);
        for (const [size, alpha] of [
          [1.25 + 0.2 * Math.sin(clock * 6), 0.25],
          [0.75, 1],
        ]) {
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(ring * Math.cos(head), ring * Math.sin(head), band * size, 0, TAU);
          ctx.fill();
        }
      }
    } else {
      // Nothing to count down: a ring that just keeps turning, at your own pace.
      const blocks = 36;
      const turn = calm ? 0 : clock * 0.5;
      for (let i = 0; i < blocks; i++) {
        const wave = calm ? 0.5 : 0.5 + 0.5 * Math.cos((i / blocks) * TAU * 3);
        ctx.globalAlpha = 0.2 + 0.7 * wave;
        ctx.beginPath();
        arc((i * TAU) / blocks + turn, ((i + 0.72) * TAU) / blocks + turn);
        ctx.stroke();
      }
    }

    // Blocks that have just popped off
    for (const p of popped) {
      p.age += dt / 0.7;
      if (p.age >= 1) continue;
      const out = 1 - (1 - p.age) ** 3;
      ctx.globalAlpha = (1 - p.age) ** 1.5;
      ctx.lineWidth = band * (1 - p.age * 0.7);
      ctx.beginPath();
      arc(p.from, p.to, ring + outer * 0.16 * out);
      ctx.stroke();
      for (const s of p.sparks) {
        const far = ring + outer * 0.26 * out * s.speed;
        ctx.beginPath();
        ctx.arc(
          far * Math.cos(TOP + s.angle),
          far * Math.sin(TOP + s.angle),
          band * 0.2 * (1 - p.age),
          0,
          TAU
        );
        ctx.fill();
      }
    }
    popped = popped.filter((p) => p.age < 1);
    ctx.globalAlpha = 1;
    return (
      frame.running ||
      flow > 0.01 ||
      ripples.length > 0 ||
      popped.length > 0 ||
      Math.abs(share - level) > 0.002
    );
  }

  return { draw };
}
