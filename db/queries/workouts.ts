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
  NewWorkoutExerciseSet,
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
 * Gets last 6 exercises with passed in id from database. Can have same exercise added multiple times to a single workout.
 * Then returns all sets for exercise based on the count. So if exercise is pullups, we first find all exercises added to latest workout that are pullups.
 * Will return the pullups sets information based on the count so if its for the second set of pullups we take the count which would be 2
 * and return the sets info from the lastWorkoutExercises at the second index.
 * @param exerciseId exercise id to search for
 * @param exerciseIdCount to find which exercise we want to get sets from when we have same exercise used multiple times in a single workout
 * @returns
 */
export const getPreviousWorkoutSets = async (
  exerciseId: number,
  exerciseIdCount: number,
): Promise<NewWorkoutExerciseSet[]> => {
  console.log("exerciseId");
  console.log(exerciseId);
  console.log("exerciseIdCount");
  console.log(exerciseIdCount);
  const lastWorkoutExercises = await db
    .select({ workoutExerciseId: workoutExercise.id })
    .from(workoutExercise)
    .where(sql`${workoutExercise.exerciseId} = ${exerciseId}`)
    .orderBy(desc(workoutExercise.id))
    .limit(6);

  console.log("lastWorkoutExercises");
  console.log(lastWorkoutExercises);

  if (
    lastWorkoutExercises.length > 0 &&
    lastWorkoutExercises[exerciseIdCount - 1]
  ) {
    const sets = await db
      .select()
      .from(workoutExerciseSet)
      .where(
        eq(
          workoutExerciseSet.workoutExerciseId,
          lastWorkoutExercises[exerciseIdCount - 1].workoutExerciseId,
        ),
      );

    return formatExerciseSetData(sets);
  }

  return [];
};

const formatExerciseSetData = (
  setData: schema.WorkoutExerciseSet[],
): NewWorkoutExerciseSet[] => {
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
