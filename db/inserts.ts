import { NewRoutineExercise, NewRoutineExerciseSet, NewWorkoutExercise } from '@/helperFiles/helperTypes';
import { isSetSaveable } from '@/helperFiles/helperFunctions';
import { eq, inArray } from 'drizzle-orm';
import { db } from './dbConnection';
import { cardioProgram, routine, routineExercise, routineExerciseSet, workout, workoutExercise, workoutExerciseSet } from './schema';

// The expo-sqlite driver is synchronous: db.transaction() runs begin -> callback -> commit without
// awaiting. Callbacks passed to it MUST be sync and use .run() / .get() / .all(), otherwise the
// commit happens before the writes and errors are not rolled back.
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class RoutineNotFoundError extends Error {
    constructor(routineId: number) {
        super(`Routine ${routineId} not found`);
        this.name = 'RoutineNotFoundError';
    }
}

export class DuplicateRoutineNameError extends Error {
    constructor(name: string) {
        super(`A routine named "${name}" already exists`);
        this.name = 'DuplicateRoutineNameError';
    }
}

export class DuplicateCardioProgramNameError extends Error {
    constructor(name: string) {
        super(`A cardio program named "${name}" already exists`);
        this.name = 'DuplicateCardioProgramNameError';
    }
}

// Drizzle wraps driver errors, so check the whole cause chain for SQLite's message.
const isUniqueConstraintError = (error: unknown): boolean => {
    let current: unknown = error;
    while (current instanceof Error) {
        if (current.message.includes('UNIQUE constraint failed')) return true;
        current = current.cause;
    }
    return false;
};

// --------------------------- Routines ---------------------------

const insertRoutineExercisesTx = (tx: Tx, routineId: number, exercises: NewRoutineExercise[]) => {
    for (const exerciseData of exercises) {
        const inserted = tx.insert(routineExercise).values({
            positionIndex: exerciseData.positionIndex,
            routineId: routineId,
            exerciseId: exerciseData.exerciseId,
            restTimer: exerciseData.restTimer,
            notes: exerciseData.notes !== '' ? exerciseData.notes : null
        }).returning({ id: routineExercise.id }).get();

        for (const exerciseSet of exerciseData.routineExerciseSets) {
            if (!routineSetHasSomeValues(exerciseSet)) continue;

            tx.insert(routineExerciseSet).values({
                routineExerciseId: inserted.id,
                exerciseSetTypeId: exerciseSet.exerciseSetTypeId,
                // 0 is a weight with the reps left blank. Cardio and stretch sets are stored with 1.
                reps: exerciseSet.reps > 0 ? exerciseSet.reps : exerciseSet.weight ? 0 : 1,
                weight: exerciseSet.weight ? exerciseSet.weight : null,
                distance: exerciseSet.distance ? exerciseSet.distance : null,
                time: exerciseSet.time ? exerciseSet.time : null,
                cardioProgramId: exerciseSet.cardioProgramId ? exerciseSet.cardioProgramId : null
            }).run();
        }
    }
};

/**
 * Saves a new routine with its exercises and sets in one transaction.
 * @throws DuplicateRoutineNameError if the name is taken.
 */
export const saveRoutineToDb = (name: string, exercises: NewRoutineExercise[]): number => {
    try {
        return db.transaction(tx => {
            const inserted = tx.insert(routine).values({ name }).returning({ id: routine.id }).get();
            insertRoutineExercisesTx(tx, inserted.id, exercises);
            return inserted.id;
        });
    } catch (error) {
        if (isUniqueConstraintError(error)) throw new DuplicateRoutineNameError(name);
        throw error;
    }
};

/**
 * Renames a routine and replaces all of its exercises and sets in one transaction.
 * @throws RoutineNotFoundError if the routine does not exist.
 * @throws DuplicateRoutineNameError if the new name is taken by another routine.
 */
export const updateRoutineInDb = (routineId: number, name: string, exercises: NewRoutineExercise[]): void => {
    try {
        db.transaction(tx => {
            const existing = tx.select().from(routine).where(eq(routine.id, routineId)).get();
            if (!existing) throw new RoutineNotFoundError(routineId);

            if (existing.name !== name) {
                tx.update(routine).set({ name }).where(eq(routine.id, routineId)).run();
            }

            // Delete sets explicitly instead of relying on ON DELETE CASCADE.
            const oldExerciseIds = tx.select({ id: routineExercise.id })
                .from(routineExercise)
                .where(eq(routineExercise.routineId, routineId))
                .all()
                .map(row => row.id);

            if (oldExerciseIds.length > 0) {
                tx.delete(routineExerciseSet).where(inArray(routineExerciseSet.routineExerciseId, oldExerciseIds)).run();
            }
            tx.delete(routineExercise).where(eq(routineExercise.routineId, routineId)).run();

            insertRoutineExercisesTx(tx, routineId, exercises);
        });
    } catch (error) {
        if (isUniqueConstraintError(error)) throw new DuplicateRoutineNameError(name);
        throw error;
    }
};

export const dbInsertCardioProgram = async (cProgramName: string) => {
    try {
        return await db.insert(cardioProgram).values({ name: cProgramName }).returning({ cProgramId: cardioProgram.id })
    } catch (error) {
        if (isUniqueConstraintError(error)) throw new DuplicateCardioProgramNameError(cProgramName);
        throw error;
    }
}

// --------------------------- Workouts ---------------------------

export type WorkoutToSave = {
    routineId: number
    datetime: string
    duration: number
    notes: string
}

/**
 * Saves a workout with its exercises and completed sets in one transaction.
 * Exercises with no sets to save are skipped, even if they have a note.
 * Returns the new workout id.
 */
export const saveWorkoutToDb = (workoutData: WorkoutToSave, exercises: NewWorkoutExercise[]): number => {
    return db.transaction(tx => {
        const insertedWorkout = tx.insert(workout).values({
            routineId: workoutData.routineId >= 0 ? workoutData.routineId : null,
            datetime: workoutData.datetime,
            duration: workoutData.duration,
            notes: workoutData.notes !== '' ? workoutData.notes : null
        }).returning({ id: workout.id }).get();

        const performedExercises = exercises.filter(({ exerciseInfo, workoutExerciseSets }) =>
            workoutExerciseSets.some(set => isSetSaveable(set, exerciseInfo.exerciseTypeId)));

        for (const [positionIndex, exerciseData] of performedExercises.entries()) {
            const insertedExercise = tx.insert(workoutExercise).values({
                positionIndex,
                workoutId: insertedWorkout.id,
                exerciseId: exerciseData.exerciseId,
                restTimer: exerciseData.restTimer,
                notes: exerciseData.notes !== '' ? exerciseData.notes : null
            }).returning({ id: workoutExercise.id }).get();

            for (const exerciseSet of exerciseData.workoutExerciseSets) {
                if (!isSetSaveable(exerciseSet, exerciseData.exerciseInfo.exerciseTypeId)) continue;

                tx.insert(workoutExerciseSet).values({
                    workoutExerciseId: insertedExercise.id,
                    exerciseSetTypeId: exerciseSet.exerciseSetTypeId,
                    reps: exerciseSet.reps > 0 ? exerciseSet.reps : 1,
                    weight: exerciseSet.weight ? exerciseSet.weight : null,
                    distance: exerciseSet.distance ? exerciseSet.distance : null,
                    time: exerciseSet.time ? exerciseSet.time : null,
                    averageHeartRate: exerciseSet.averageHeartRate ? exerciseSet.averageHeartRate : null,
                    maxHeartRate: exerciseSet.maxHeartRate ? exerciseSet.maxHeartRate : null,
                    cardioProgramId: exerciseSet.cardioProgramId ? exerciseSet.cardioProgramId : null
                }).run();
            }
        }

        return insertedWorkout.id;
    });
};

// --------------------------- Set filters ---------------------------

const routineSetHasSomeValues = (exerciseSet: NewRoutineExerciseSet): boolean => {
    return !!(
        exerciseSet.reps > 0
        || exerciseSet.weight && exerciseSet.weight > 0
        || exerciseSet.distance && exerciseSet.distance > 0
        || exerciseSet.time && exerciseSet.time > 0
    );
}
