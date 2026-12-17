import { db } from "@/db/dbConnection";
import * as schema from "@/db/schema";
import {
  bodyArea,
  exercise,
  exerciseBodyArea,
  exerciseType,
  routineExerciseSet,
  workout,
  workoutExercise,
  workoutExerciseSet,
} from "@/db/schema";
import {
  computeRecencyWeightedBodyAreas,
  getExerciseSetTypeId,
  getLastDaysStartUTC,
} from "@/helperFiles/helperFunctions";
import {
  EXERCISESETTYPE,
  EXERCISETYPE,
  ExerciseProgressPoint,
  ExerciseWeightOption,
  PreviousExerciseSet,
  PROGRESSMETRIC,
  ProgressExerciseOption,
  REPAGGREGATION,
  WeeklyExerciseData,
} from "@/helperFiles/helperTypes";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  notInArray,
  sql,
} from "drizzle-orm";

export const getRoutineExerciseSets = async (
  routineExerciseId: number,
): Promise<schema.RoutineExerciseSet[]> => {
  const routineExerciseSets = await db
    .select()
    .from(routineExerciseSet)
    .where(sql`${routineExerciseSet.routineExerciseId} = ${routineExerciseId}`);

  return routineExerciseSets;
};

/**
 * Gets the sets to show as "Previous" for an exercise, which can be in a workout more than once.
 * Uses the latest workout (by date) that has saved sets for at least `occurrence` uses of the
 * exercise, so skipping the second use doesn't erase its Previous values.
 *
 * @param exerciseId - The exercise to look up.
 * @param occurrence - 1 for the first use of the exercise in list order, 2 for the second, and so on.
 */
export const getPreviousWorkoutSets = async (
  exerciseId: number,
  occurrence: number,
): Promise<PreviousExerciseSet[]> => {
  // The inner joins to the sets leave out exercises that were saved without any
  const [lastWorkout] = await db
    .select({ id: workout.id })
    .from(workout)
    .innerJoin(workoutExercise, eq(workoutExercise.workoutId, workout.id))
    .innerJoin(
      workoutExerciseSet,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .where(eq(workoutExercise.exerciseId, exerciseId))
    .groupBy(workout.id)
    .having(sql`COUNT(DISTINCT ${workoutExercise.id}) >= ${occurrence}`)
    .orderBy(desc(workout.datetime), desc(workout.id))
    .limit(1);

  if (!lastWorkout) return [];

  const uses = await db
    .selectDistinct({
      id: workoutExercise.id,
      positionIndex: workoutExercise.positionIndex,
    })
    .from(workoutExercise)
    .innerJoin(
      workoutExerciseSet,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .where(
      and(
        eq(workoutExercise.workoutId, lastWorkout.id),
        eq(workoutExercise.exerciseId, exerciseId),
      ),
    )
    .orderBy(asc(workoutExercise.positionIndex), asc(workoutExercise.id));

  const sets = await db
    .select()
    .from(workoutExerciseSet)
    .where(eq(workoutExerciseSet.workoutExerciseId, uses[occurrence - 1].id))
    .orderBy(asc(workoutExerciseSet.id));

  return formatExerciseSetData(sets);
};

const formatExerciseSetData = (
  setData: schema.WorkoutExerciseSet[],
): PreviousExerciseSet[] => {
  return setData.map((exerciseSet, index) => {
    const newExerciseSet = {
      workoutExerciseId: exerciseSet.id,
      exerciseSetTypeId: exerciseSet.exerciseSetTypeId,
      reps: exerciseSet.reps,
      ...(exerciseSet.weight !== null && { weight: exerciseSet.weight }),
      ...(exerciseSet.distance != null && { distance: exerciseSet.distance }),
      ...(exerciseSet.time != null && { time: exerciseSet.time }),
      ...(exerciseSet.averageHeartRate != null && {
        averageHeartRate: exerciseSet.averageHeartRate,
      }),
      ...(exerciseSet.maxHeartRate != null && {
        maxHeartRate: exerciseSet.maxHeartRate,
      }),
      ...(exerciseSet.cardioProgramId != null && {
        cardioProgramId: exerciseSet.cardioProgramId,
      }),
      isCompleted: true,
    };

    return newExerciseSet;
  });
};

/**
 * Set types that are excluded from progress statistics (warm-up and partial rep sets).
 */
const EXCLUDED_PROGRESS_SET_TYPE_IDS = [
  getExerciseSetTypeId(EXERCISESETTYPE.WARMUP),
  getExerciseSetTypeId(EXERCISESETTYPE.PARTIALREPS),
];

const countedProgressSet = notInArray(
  workoutExerciseSet.exerciseSetTypeId,
  EXCLUDED_PROGRESS_SET_TYPE_IDS,
);

// Datetimes are stored in UTC. Group by the device's local calendar day (the same day the user saw
// when they trained, matching toLocalDateKey), not the UTC day, which is a day behind in the morning
// in NZ. 'localtime' applies the offset (including daylight saving) in effect on each row's date.
const workoutDate = sql<string>`date(${workout.datetime}, 'localtime')`;

/**
 * Gets the exercises that have at least one counted set logged.
 */
export const getProgressExerciseOptions = async (): Promise<
  ProgressExerciseOption[]
> => {
  return db
    .selectDistinct({
      id: exercise.id,
      name: exercise.name,
      exerciseType: exerciseType.type,
    })
    .from(exercise)
    .innerJoin(exerciseType, eq(exercise.exerciseTypeId, exerciseType.id))
    .innerJoin(workoutExercise, eq(workoutExercise.exerciseId, exercise.id))
    .innerJoin(
      workoutExerciseSet,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .where(
      and(
        inArray(exerciseType.type, [
          EXERCISETYPE.BODYWEIGHT,
          EXERCISETYPE.WEIGHT,
          EXERCISETYPE.CARDIO,
          EXERCISETYPE.STRETCH,
        ]),
        countedProgressSet,
      ),
    )
    .orderBy(asc(exercise.name));
};

/**
 * Gets the distinct weights used for an exercise, with the number of days each weight was used.
 */
export const getExerciseWeightOptions = async (
  exerciseId: number,
): Promise<ExerciseWeightOption[]> => {
  return db
    .select({
      weight: sql<number>`${workoutExerciseSet.weight}`,
      sessionCount: sql<number>`COUNT(DISTINCT ${workoutDate})`,
    })
    .from(workoutExerciseSet)
    .innerJoin(
      workoutExercise,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
    .where(
      and(
        eq(workoutExercise.exerciseId, exerciseId),
        countedProgressSet,
        isNotNull(workoutExerciseSet.weight),
        gt(workoutExerciseSet.reps, 0),
      ),
    )
    .groupBy(workoutExerciseSet.weight)
    .orderBy(asc(workoutExerciseSet.weight));
};

/**
 * Gets one value per day for an exercise, ordered by date. Warm-up and partial rep sets are excluded.
 *
 * @param exerciseId - The exercise to get the series for.
 * @param metric - WEIGHT: max weight; REPS: reps across all weights; REPSATWEIGHT: reps at `weight` only;
 * DISTANCE: distance in km; TIME: time in seconds.
 * @param aggregation - Whether to use the best set (MAX) or the total (SUM) for the day. Ignored for WEIGHT.
 * @param weight - The weight to filter by. Required for REPSATWEIGHT.
 */
export const getExerciseProgressSeries = async (
  exerciseId: number,
  metric: PROGRESSMETRIC,
  aggregation: REPAGGREGATION = REPAGGREGATION.MAX,
  weight?: number,
): Promise<ExerciseProgressPoint[]> => {
  if (metric === PROGRESSMETRIC.REPSATWEIGHT && weight === undefined) return [];

  const column = {
    [PROGRESSMETRIC.WEIGHT]: workoutExerciseSet.weight,
    [PROGRESSMETRIC.REPS]: workoutExerciseSet.reps,
    [PROGRESSMETRIC.REPSATWEIGHT]: workoutExerciseSet.reps,
    [PROGRESSMETRIC.DISTANCE]: workoutExerciseSet.distance,
    [PROGRESSMETRIC.TIME]: workoutExerciseSet.time,
  }[metric];

  // Max weight is always the heaviest set; everything else can be the best set or the day's total.
  const value =
    metric !== PROGRESSMETRIC.WEIGHT && aggregation === REPAGGREGATION.SUM
      ? sql<number>`SUM(${column})`
      : sql<number>`MAX(${column})`;

  const metricFilter =
    metric === PROGRESSMETRIC.WEIGHT
      ? isNotNull(column)
      : metric === PROGRESSMETRIC.REPSATWEIGHT
        ? and(eq(workoutExerciseSet.weight, weight!), gt(column, 0))
        : gt(column, 0);

  return db
    .select({ date: workoutDate, value })
    .from(workoutExerciseSet)
    .innerJoin(
      workoutExercise,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
    .where(
      and(
        eq(workoutExercise.exerciseId, exerciseId),
        countedProgressSet,
        metricFilter,
      ),
    )
    .groupBy(workoutDate)
    .orderBy(asc(workoutDate));
};

/**
 * Gets the datetimes (UTC ISO strings) of all workouts on or after `sinceUTC`.
 */
export const getWorkoutDatetimesSince = async (sinceUTC: string): Promise<string[]> => {
  const rows = await db
    .select({ datetime: workout.datetime })
    .from(workout)
    .where(gte(workout.datetime, sinceUTC));

  return rows.map((row) => row.datetime);
};

/**
 * Gets the body areas worked in the last HEATMAP_WINDOW_DAYS calendar days (from local midnight,
 * the same days as the statistics day pills) for the body heatmap.
 * Each exercise's body area intensities are scaled by reps x recency weight of its sets,
 * so recent sets count more than older ones. Warm-up sets are ignored.
 */
export const getWeeklyMuscleAreaIntenity = async (): Promise<
  WeeklyExerciseData[]
> => {
  const now = new Date();

  const sets = await db
    .select({
      exerciseId: workoutExercise.exerciseId,
      reps: workoutExerciseSet.reps,
      datetime: workout.datetime,
    })
    .from(workoutExerciseSet)
    .innerJoin(
      workoutExercise,
      eq(workoutExerciseSet.workoutExerciseId, workoutExercise.id),
    )
    .innerJoin(workout, eq(workoutExercise.workoutId, workout.id))
    .where(
      and(
        gte(workout.datetime, getLastDaysStartUTC(now)),
        notInArray(workoutExerciseSet.exerciseSetTypeId, [
          getExerciseSetTypeId(EXERCISESETTYPE.WARMUP),
        ]),
      ),
    );

  if (sets.length === 0) {
    return [];
  }

  const exerciseIds = [...new Set(sets.map((set) => set.exerciseId))];

  const bodyAreas = await db
    .select({
      exerciseId: exerciseBodyArea.exerciseId,
      bodyArea: bodyArea.name,
      muscleIntensity: exerciseBodyArea.muscleIntensity,
    })
    .from(exerciseBodyArea)
    .innerJoin(bodyArea, eq(exerciseBodyArea.bodyareaId, bodyArea.id))
    .where(inArray(exerciseBodyArea.exerciseId, exerciseIds));

  return computeRecencyWeightedBodyAreas(sets, bodyAreas, now);
};
