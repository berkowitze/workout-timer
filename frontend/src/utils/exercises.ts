import { v4 as uuidv4 } from "uuid";
import type { Exercise, ExerciseWithId, FlattenedExercise } from "../types/workout";

function flattenExercisesRecursive(
  exercises: Exercise[],
  loopInfo?: { round: number; totalRounds: number }
): FlattenedExercise[] {
  return exercises.flatMap((exercise) => {
    if (exercise.type === "loop") {
      return Array.from({ length: exercise.rounds }, (_, i) =>
        flattenExercisesRecursive(exercise.exercises, {
          round: i + 1,
          totalRounds: exercise.rounds,
        })
      ).flat();
    }
    return [{ exercise, loopInfo }];
  });
}

// A workout that ends with "rest" has nothing left to rest before - strip
// any trailing rest entries so the runner doesn't make you sit through a
// pointless countdown after the last real exercise.
export function flattenExercises(
  exercises: Exercise[],
  loopInfo?: { round: number; totalRounds: number }
): FlattenedExercise[] {
  const flat = flattenExercisesRecursive(exercises, loopInfo);
  let end = flat.length;
  while (end > 0 && flat[end - 1].exercise.type === "rest") {
    end--;
  }
  return flat.slice(0, end);
}

export function addIdsToExercises(exercises: Exercise[]): ExerciseWithId[] {
  return exercises.map((exercise) => {
    if (exercise.type === "loop") {
      return {
        ...exercise,
        id: uuidv4(),
        exercises: addIdsToExercises(exercise.exercises),
      };
    }
    return {
      ...exercise,
      id: uuidv4(),
    };
  }) as ExerciseWithId[];
}
