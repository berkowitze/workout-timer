import type { Exercise } from "./workout";

const work = (name: string, duration: number): Exercise => ({ type: "timed", name, duration });
const rest = (duration: number): Exercise => ({ type: "rest", duration });
const reps = (name: string, count: number): Exercise => ({ type: "numeric", name, count });

export const TEMPLATES: { name: string; about: string; exercises: Exercise[] }[] = [
  {
    name: "Tabata",
    about: "20s on, 10s off, 8 rounds",
    exercises: [{ type: "loop", rounds: 8, exercises: [work("burpees", 20), rest(10)] }],
  },
  {
    name: "40/20 circuit",
    about: "4 moves, 4 rounds",
    exercises: [
      {
        type: "loop",
        rounds: 4,
        exercises: ["squats", "push-ups", "mountain climbers", "plank"].flatMap((n) => [
          work(n, 40),
          rest(20),
        ]),
      },
    ],
  },
  {
    name: "10 minute EMOM",
    about: "Swings and push-ups, every minute",
    exercises: [
      {
        type: "loop",
        rounds: 5,
        exercises: [
          {
            type: "timed",
            name: "15 kettlebell swings",
            duration: 60,
            instruction: "Rest for whatever is left of the minute",
          },
          {
            type: "timed",
            name: "10 push-ups",
            duration: 60,
            instruction: "Rest for whatever is left of the minute",
          },
        ],
      },
    ],
  },
  {
    name: "5 × 5",
    about: "Squat and bench, 2:30 rest",
    exercises: [
      { type: "loop", rounds: 5, exercises: [reps("back squat", 5), rest(150)] },
      { type: "loop", rounds: 5, exercises: [reps("bench press", 5), rest(150)] },
    ],
  },
];
