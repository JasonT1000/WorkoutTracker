import { NewRoutineExercise } from "@/helperFiles/helperTypes";
import { initialState, reducer, State } from "@/state/routine/routineExerciseReducer";

const makeExercise = (positionIndex: number, exerciseId: number): NewRoutineExercise => ({
  clientKey: `exercise${exerciseId}`,
  positionIndex,
  routineId: 1,
  exerciseId,
  restTimer: 0,
  notes: "",
  routineExerciseSets: [{ clientKey: `set${exerciseId}`, routineExerciseId: exerciseId, exerciseSetTypeId: 1, reps: -1 }],
  exerciseInfo: { name: `exercise ${exerciseId}`, imageUrl: null, exerciseTypeId: 1 },
});

const stateWith = (exerciseIds: number[]): State => ({
  ...initialState,
  routineId: 1,
  routineName: "test",
  routineExercises: exerciseIds.map((id, index) => makeExercise(index, id)),
});

describe("routine reducer REMOVE_NEWROUTINEEXERCISE", () => {
  it("renumbers positionIndex after deleting a middle exercise", () => {
    const result = reducer(stateWith([10, 20, 30]), {
      type: "REMOVE_NEWROUTINEEXERCISE",
      payload: { routineExerciseIndex: 1, routineExerciseId: 20 },
    });

    expect(result.routineExercises.map(e => e.exerciseId)).toEqual([10, 30]);
    expect(result.routineExercises.map(e => e.positionIndex)).toEqual([0, 1]);
  });

  it("gives an exercise added after a delete a unique positionIndex", () => {
    let state = reducer(stateWith([10, 20, 30]), {
      type: "REMOVE_NEWROUTINEEXERCISE",
      payload: { routineExerciseIndex: 0, routineExerciseId: 10 },
    });
    // routine.tsx adds new exercises starting at positionIndex = routineExercises.length
    state = reducer(state, {
      type: "ADD_NEWROUTINEEXERCISE",
      payload: [makeExercise(state.routineExercises.length, 40)],
    });

    const indexes = state.routineExercises.map(e => e.positionIndex);
    expect(indexes).toEqual([0, 1, 2]);
    expect(new Set(indexes).size).toBe(indexes.length);
  });

  it("only updates the edited exercise's set after a delete and add", () => {
    let state = reducer(stateWith([10, 20, 30]), {
      type: "REMOVE_NEWROUTINEEXERCISE",
      payload: { routineExerciseIndex: 0, routineExerciseId: 10 },
    });
    state = reducer(state, {
      type: "ADD_NEWROUTINEEXERCISE",
      payload: [makeExercise(state.routineExercises.length, 40)],
    });
    state = reducer(state, {
      type: "UPDATE_NEWROUTINEEXERCISESET",
      payload: { newRoutineExerciseIndex: 2, setIndex: 0, field: "reps", value: 8 },
    });

    const repsByExercise = state.routineExercises.map(e => [e.exerciseId, e.routineExerciseSets[0].reps]);
    expect(repsByExercise).toEqual([[20, -1], [30, -1], [40, 8]]);
  });
});
