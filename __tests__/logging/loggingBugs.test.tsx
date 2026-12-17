/// <reference types="node" />
// Phase 3.5. These render the real screens, stores and queries on an in-memory SQLite database.
import Routine from '@/app/routine';
import Workout from '@/app/workout';
import { db } from '@/db/dbConnection';
import { saveRoutineToDb, saveWorkoutToDb } from '@/db/inserts';
import { getPreviousWorkoutSets } from '@/db/queries/workouts';
import * as schema from '@/db/schema';
import useRoutines from '@/hooks/useRoutines';
import * as RoutineStore from '@/state/routine/routineExerciseContext';
import * as WorkoutStore from '@/state/workout/workoutExerciseContext';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { join } from 'path';
import React, { useContext, useLayoutEffect } from 'react';
import { Alert, AlertButton } from 'react-native';

jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = jest.requireActual('node:sqlite');
  const raw = new DatabaseSync(':memory:');
  const run = (sql: string, params: unknown[], asArrays: boolean) => {
    const statement = raw.prepare(sql);
    if (asArrays) statement.setReturnArrays(true);
    if (statement.columns().length) {
      const rows = statement.all(...params);
      return { getAllSync: () => rows, getFirstSync: () => rows[0] ?? null, changes: 0 };
    }
    const result = statement.run(...params);
    return { changes: result.changes, lastInsertRowId: result.lastInsertRowid, getAllSync: () => [], getFirstSync: () => null };
  };
  const sqlite = {
    execSync: (sql: string) => raw.exec(sql),
    prepareSync: (sql: string) => ({
      executeSync: (params: unknown[]) => run(sql, params, false),
      executeForRawResultSync: (params: unknown[]) => run(sql, params, true),
    }),
  };
  return { openDatabaseSync: () => sqlite, useSQLiteContext: () => sqlite, addDatabaseChangeListener: jest.fn() };
});
jest.mock('expo-sqlite/kv-store', () => ({ setItem: jest.fn(), getItem: jest.fn() }));

let mockParams: Record<string, string> = {};
const mockFocused = new Set<() => void>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { replace: jest.fn(), navigate: jest.fn() },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => () => void) => useEffect(() => {
      let blur = effect();
      const refocus = () => { blur(); blur = effect(); };
      mockFocused.add(refocus);
      return () => { mockFocused.delete(refocus); blur(); };
    }, [effect]),
  };
});
jest.mock('react-native/Libraries/Components/Touchable/TouchableNativeFeedback', () => {
  const { createElement } = jest.requireActual('react');
  const Touchable = ({ onPress, children }: any) => createElement('View', { onPress }, children);
  Touchable.Ripple = () => ({});
  return { __esModule: true, default: Touchable };
});
jest.mock('expo-checkbox', () => {
  const { createElement } = jest.requireActual('react');
  return { __esModule: true, default: (props: any) => createElement('View', { ...props, testID: 'tick' }) };
});
jest.mock('react-native-timer-picker', () => ({ TimerPickerModal: () => null }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: any) => children }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: any) => children,
  SafeAreaView: ({ children }: any) => children,
}));
jest.mock('@react-native-vector-icons/entypo', () => () => null);
jest.mock('@react-native-vector-icons/material-design-icons', () => () => null);

// ---------- helpers ----------

const BODYWEIGHT = 1, WEIGHT = 2;

const set = (reps: number, isCompleted = false, extra: object = {}): any =>
  ({ clientKey: `set${Math.random()}`, workoutExerciseId: 0, exerciseSetTypeId: 1, reps, isCompleted, ...extra });

const exercise = (positionIndex: number, name: string, sets: any[], extra: object = {}): any => ({
  clientKey: `exercise${Math.random()}`, positionIndex, workoutId: -1, routineId: -1, exerciseId: 1, restTimer: 0,
  notes: '', workoutExerciseSets: sets, routineExerciseSets: sets, previousExerciseSets: [],
  exerciseInfo: { name, imageUrl: null, exerciseTypeId: BODYWEIGHT }, ...extra,
});

const saveOn = (day: number, exercises: any[]) => saveWorkoutToDb({
  routineId: -1, datetime: `2026-12-${String(day).padStart(2, '0')}T01:00:00.000Z`, duration: 60, notes: '',
}, exercises);

const previous = async (occurrence: number, id = 1) =>
  (await getPreviousWorkoutSets(id, occurrence)).map(s => s.reps);

let workout: any, routine: any, dispatchWorkout: any, dispatchRoutine: any, routines: any;

function Probe() {
  const current = {
    workout: useContext(WorkoutStore.StateContext),
    dispatchWorkout: useContext(WorkoutStore.DispatchContext),
    routine: useContext(RoutineStore.StateContext),
    dispatchRoutine: useContext(RoutineStore.DispatchContext),
  };
  useLayoutEffect(() => {
    ({ workout, dispatchWorkout, routine, dispatchRoutine } = current);
  });
  return null;
}

function Hooks() {
  const current = useRoutines();
  useLayoutEffect(() => {
    routines = current;
  });
  return null;
}

const App = ({ children }: { children?: React.ReactNode }) => (
  <WorkoutStore.WorkoutExerciseProvider>
    <RoutineStore.RoutineExerciseProvider>
      <Probe />
      {children}
    </RoutineStore.RoutineExerciseProvider>
  </WorkoutStore.WorkoutExerciseProvider>
);

const openWorkout = async (exercises: any[]) => {
  const view = await render(<App />);
  await act(async () => {
    dispatchWorkout({ type: 'UPDATE_WORKOUTDURATION', payload: 60 });
    dispatchWorkout({ type: 'ADD_NEWWORKOUTEXERCISES', payload: exercises });
  });
  await view.rerender(<App><Workout /></App>);
};

const openRoutine = async (id: number, name: string, exercises: any[]) => {
  const view = await render(<App />);
  await act(async () => { dispatchRoutine({ type: 'SET_NEWROUTINE', payload: { id, name, exercises } }); });
  await view.rerender(<App><Routine /></App>);
};

const inputs = () => screen.getAllByPlaceholderText('-');

/** Types like the keyboard does: each key is added to what the input shows at that moment. */
const typeKeys = async (index: number, text: string) => {
  await fireEvent.changeText(inputs()[index], '');
  for (const key of text) await fireEvent.changeText(inputs()[index], (inputs()[index].props.value ?? '') + key);
};

const toggleTick = async (index = 0) => {
  const tick = screen.getAllByTestId('tick')[index];
  await fireEvent(tick, 'valueChange', !tick.props.value);
};

const lastAlert = () => (Alert.alert as jest.Mock).mock.calls.at(-1);
const pressAlert = async (text: string) => {
  const button = (lastAlert()[2] as AlertButton[]).find(b => b.text === text)!;
  await act(async () => { await button.onPress?.(); });
};

beforeAll(() => {
  const migration = readFileSync(join(__dirname, '../../drizzle/0000_stale_yellowjacket.sql'), 'utf8');
  for (const statement of migration.split('--> statement-breakpoint')) (db as any).$client.execSync(statement);

  db.insert(schema.exerciseType).values([{ type: 'bodyweight' }, { type: 'weight' }, { type: 'cardio' }, { type: 'stretch' }]).run();
  db.insert(schema.exercise).values([
    { name: 'alpha', exerciseTypeId: BODYWEIGHT },
    { name: 'bravo', exerciseTypeId: BODYWEIGHT },
  ]).run();
  db.insert(schema.exerciseSetType).values(
    ['normal set', 'warm up', 'left', 'right', 'partial reps', 'failure'].map(type => ({ type })) as any,
  ).run();
});

beforeEach(() => {
  db.delete(schema.workoutExerciseSet).run();
  db.delete(schema.workoutExercise).run();
  db.delete(schema.workout).run();
  db.delete(schema.routineExerciseSet).run();
  db.delete(schema.routineExercise).run();
  db.delete(schema.routine).run();
  mockParams = {};
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

// ---------- tests ----------

describe('3.5a replacing work in progress', () => {
  const ready = async () => {
    await render(<App><Hooks /></App>);
    await waitFor(() => expect(routines.isLoading).toBe(false));
  };

  it('asks before Start Routine replaces a workout, and only replaces it on confirm', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'bravo', [set(5)], { exerciseId: 2 })]);
    await ready();
    await act(async () => { dispatchWorkout({ type: 'ADD_NEWWORKOUTEXERCISES', payload: [exercise(0, 'alpha', [set(10)])] }); });

    await act(async () => { await routines.startRoutine(id); });
    expect(workout.workoutExercises[0].exerciseId).toBe(1);
    expect(lastAlert()[1]).toMatch(/discard the current workout/i);
    expect(lastAlert()[2].map((b: AlertButton) => b.text)).toEqual(['Cancel', 'Discard']);

    await pressAlert('Discard');
    await waitFor(() => expect(workout.workoutExercises[0].exerciseId).toBe(2));
  });

  it('starts without asking when no workout is in progress', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'bravo', [set(5)], { exerciseId: 2 })]);
    await ready();
    await act(async () => { await routines.startRoutine(id); });
    expect(workout.workoutExercises).toHaveLength(1);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('asks before Edit replaces a changed routine draft', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'bravo', [set(5)], { exerciseId: 2 })]);
    await ready();
    await act(async () => { dispatchRoutine({ type: 'UPDATE_ROUTINENAME', payload: 'my draft' }); });
    await act(async () => { routines.showListItemMenu(id, 'push'); });
    await pressAlert('Edit');
    expect(routine.routineName).toBe('my draft');

    await pressAlert('Discard');
    await waitFor(() => expect(routine.routineName).toBe('push'));
  });

  it('does not ask when the open routine draft is unchanged', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'bravo', [set(5)], { exerciseId: 2 })]);
    await ready();
    await act(async () => {
      dispatchRoutine({ type: 'SET_NEWROUTINE', payload: { id: 99, name: 'legs', exercises: [] } });
    });
    await act(async () => { routines.showListItemMenu(id, 'push'); });
    await pressAlert('Edit');
    await waitFor(() => expect(routine.routineName).toBe('push'));
  });
});

describe('3.5b stable keys', () => {
  it('keeps each note with its exercise after a delete', async () => {
    await openWorkout([
      exercise(0, 'alpha', [set(1)], { notes: 'alpha note' }),
      exercise(1, 'bravo', [set(1)], { notes: 'bravo note', exerciseId: 2 }),
    ]);
    await fireEvent.press(screen.getByText('Alpha'));
    await act(async () => { dispatchWorkout({ type: 'REMOVE_NEWWORKOUTEXERCISE', payload: { exerciseIndex: 0 } }); });

    // The deleted card was open. The next one must not take its place.
    expect(screen.queryByPlaceholderText('Notes...')).toBeNull();
    await fireEvent.press(screen.getByText('Bravo'));
    expect(screen.getByPlaceholderText('Notes...').props.value).toBe('bravo note');
  });

  it('keeps the same exercise open when the one above it is deleted', async () => {
    await openWorkout([exercise(0, 'alpha', [set(1)]), exercise(1, 'bravo', [set(7)], { exerciseId: 2 }), exercise(2, 'charlie', [set(9)])]);
    await fireEvent.press(screen.getByText('Bravo'));
    await act(async () => { dispatchWorkout({ type: 'REMOVE_NEWWORKOUTEXERCISE', payload: { exerciseIndex: 0 } }); });
    expect(inputs()[0].props.value).toBe('7');
  });

  it('keeps typed values with their row when the set above is deleted', async () => {
    await openWorkout([exercise(0, 'alpha', [set(-1), set(-1)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '10');
    await typeKeys(1, '8');
    await act(async () => { dispatchWorkout({ type: 'REMOVE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0 } }); });
    expect(inputs().map(i => i.props.value)).toEqual(['8']);
  });

  it('shows the right values after deleting a routine set', async () => {
    await openRoutine(-1, 'push', [exercise(0, 'alpha', [set(10), set(8)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await act(async () => { dispatchRoutine({ type: 'REMOVE_NEWROUTINEEXERCISESET', payload: { newRoutineExerciseIndex: 0, setIndex: 0 } }); });
    expect(inputs().map(i => i.props.value)).toEqual(['8']);
  });

  it('adds a routine set without remounting the inputs being edited', async () => {
    await openRoutine(-1, 'push', [exercise(0, 'alpha', [set(10)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    const before = inputs()[0];
    await fireEvent.press(screen.getByText('Add Set'));
    expect(inputs()).toHaveLength(2);
    // Not toBe: on failure it prints the whole fibre tree
    expect(inputs()[0] === before).toBe(true);
  });

  it('adds one workout set per tap', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await fireEvent.press(screen.getByText('Add Set'));
    await fireEvent.press(screen.getByText('Add Set'));
    expect(inputs()).toHaveLength(3);
  });
});

describe('3.5c tick follows the store', () => {
  it('is not ticked after the ticked set above is deleted', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10, true), set(8)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await act(async () => { dispatchWorkout({ type: 'REMOVE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0 } }); });
    expect(screen.getByTestId('tick').props.value).toBe(false);
  });

  it('unticks when Previous is tapped', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(12, true)])]);
    await openWorkout([exercise(0, 'alpha', [set(10, true)], { previousExerciseSets: [set(12, true)] })]);
    await fireEvent.press(screen.getByText('Alpha'));
    await fireEvent.press(screen.getByText(/x\s*12/));
    expect(inputs()[0].props.value).toBe('12');
    expect(screen.getByTestId('tick').props.value).toBe(false);
  });

  it('can untick a set after its value is cleared', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10, true)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '');
    await toggleTick();
    expect(screen.getByTestId('tick').props.value).toBe(false);
  });
});

describe('3.5d workout date', () => {
  it('is empty until a workout starts', async () => {
    await render(<App />);
    expect(workout.datetime).toBe('');
  });

  it('is set when the workout opens and does not move when the screen refocuses', async () => {
    const now = jest.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-12-17T01:00:00.000Z');
    await openWorkout([exercise(0, 'alpha', [set(1)])]); // an empty one resets when left, see 3.5h
    expect(workout.datetime).toBe('2026-12-17T01:00:00.000Z');

    now.mockReturnValue('2026-12-17T02:30:00.000Z');
    await act(async () => { mockFocused.forEach(refocus => refocus()); });
    expect(workout.datetime).toBe('2026-12-17T01:00:00.000Z');
  });
});

describe('3.5e skipped exercises', () => {
  it('are not saved, even with a note, and the rest are renumbered', () => {
    saveOn(1, [exercise(0, 'alpha', [set(10)], { notes: 'sore' }), exercise(1, 'bravo', [set(5, true)], { exerciseId: 2 })]);
    const rows = db.select().from(schema.workoutExercise).all();
    expect(rows.map(r => [r.exerciseId, r.positionIndex])).toEqual([[2, 0]]);
  });

  it('do not erase Previous, including empty rows saved before the fix', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(20, true)])]);
    const empty = db.insert(schema.workout).values({ datetime: '2026-12-02T01:00:00.000Z', duration: 60 }).returning().get();
    db.insert(schema.workoutExercise).values({ positionIndex: 0, workoutId: empty.id, exerciseId: 1 }).run();
    expect(await previous(1)).toEqual([20]);
  });

  it('do not erase Previous for the second use of an exercise', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(11, true)]), exercise(1, 'alpha', [set(22, true)])]);
    saveOn(2, [exercise(0, 'alpha', [set(12, true)]), exercise(1, 'alpha', [set(22)])]);
    expect(await previous(1)).toEqual([12]);
    expect(await previous(2)).toEqual([22]);
  });

  it('does not save a workout whose only ticked set was cleared', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10, true)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '');
    await fireEvent.press(screen.getByText('Save'));
    expect(lastAlert()?.[1]).toMatch(/no completed sets/i);
    expect(db.select().from(schema.workout).all()).toHaveLength(0);
  });
});

describe('3.5f Previous for an exercise used twice', () => {
  it('counts in list order', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(11, true)]), exercise(1, 'alpha', [set(22, true)])]);
    expect([await previous(1), await previous(2)]).toEqual([[11], [22]]);
  });

  it('uses the latest workout by date, not by id', async () => {
    saveOn(9, [exercise(0, 'alpha', [set(99, true)])]);
    saveOn(3, [exercise(0, 'alpha', [set(33, true)])]);
    expect(await previous(1)).toEqual([99]);
  });

  it('gives each card its own values from a routine', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(11, true)]), exercise(1, 'alpha', [set(22, true)])]);
    mockParams = { isFromRoutine: '1' }; // how Start Routine opened the screen before the fix
    await openWorkout([exercise(0, 'alpha', [set(-1)]), exercise(1, 'alpha', [set(-1)])]);
    await waitFor(() => expect(workout.workoutExercises.map((e: any) => e.previousExerciseSets[0]?.reps)).toEqual([11, 22]));
  });

  it('gives each card its own values when added from the picker', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(11, true)]), exercise(1, 'alpha', [set(22, true)])]);
    const picked = { id: 1, name: 'alpha', imageUrl: null, exerciseTypeId: BODYWEIGHT };
    mockParams = { newExercises: JSON.stringify([picked, picked]) };
    await openWorkout([]);
    await waitFor(() => expect(workout.workoutExercises.map((e: any) => e.previousExerciseSets[0]?.reps)).toEqual([11, 22]));
  });

  it('recounts after the first use is removed', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(11, true)]), exercise(1, 'alpha', [set(22, true)])]);
    mockParams = { isFromRoutine: '1' }; // how Start Routine opened the screen before the fix
    await openWorkout([exercise(0, 'alpha', [set(-1)]), exercise(1, 'alpha', [set(-1)])]);
    await act(async () => { dispatchWorkout({ type: 'REMOVE_NEWWORKOUTEXERCISE', payload: { exerciseIndex: 0 } }); });
    await waitFor(() => expect(workout.workoutExercises[0].previousExerciseSets[0]?.reps).toBe(11));
  });
});

describe('3.5g values are stored without a blur', () => {
  it.each(['22.5', '7.05', '0.5', '100', '2.50'])('keeps %s typed one key at a time', async text => {
    await openWorkout([exercise(0, 'alpha', [set(5)], { exerciseInfo: { name: 'alpha', imageUrl: null, exerciseTypeId: WEIGHT } })]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, text);
    expect(inputs()[0].props.value).toBe(text);
    expect(workout.workoutExercises[0].workoutExerciseSets[0].weight).toBe(parseFloat(text));
  });

  it('can tick straight after typing', async () => {
    await openWorkout([exercise(0, 'alpha', [set(-1)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '12');
    await toggleTick();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.getByTestId('tick').props.value).toBe(true);
  });

  it('keeps the tick while a value is cleared and retyped, and saves the new value', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10, true)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '12');
    expect(screen.getByTestId('tick').props.value).toBe(true);
    await fireEvent.press(screen.getByText('Save'));
    expect(db.select().from(schema.workoutExerciseSet).all().map(s => s.reps)).toEqual([12]);
  });

  it('clears a field that Previous has no value for', async () => {
    saveOn(1, [exercise(0, 'alpha', [set(6, true)])]);
    await openWorkout([exercise(0, 'alpha', [set(5, false, { weight: 40 })],
      { previousExerciseSets: [set(6, true)], exerciseInfo: { name: 'alpha', imageUrl: null, exerciseTypeId: WEIGHT } })]);
    await fireEvent.press(screen.getByText('Alpha'));
    await fireEvent.press(screen.getByText(/x\s*6$/));
    expect(inputs().map(i => i.props.value)).toEqual(['', '6']);
  });

  it('stores exercise notes as they are typed, without changing the old state', async () => {
    await openWorkout([exercise(0, 'alpha', [set(1)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    const before = workout.workoutExercises[0];
    await fireEvent.changeText(screen.getByPlaceholderText('Notes...'), 'felt heavy');
    expect(workout.workoutExercises[0].notes).toBe('felt heavy');
    expect(before.notes).toBe('');
  });

  it('saves a new routine name and set typed without a blur', async () => {
    await openRoutine(-1, '', [exercise(0, 'alpha', [set(-1)])]);
    await fireEvent.press(screen.getByText('Alpha'));
    await fireEvent.changeText(screen.getByPlaceholderText('Routine title'), 'pull');
    await typeKeys(0, '15');
    await fireEvent.press(screen.getByText('Save'));
    expect(db.select().from(schema.routine).all().map(r => r.name)).toEqual(['pull']);
    expect(db.select().from(schema.routineExerciseSet).all().map(s => s.reps)).toEqual([15]);
  });

  it('keeps a decimal typed into a routine', async () => {
    await openRoutine(-1, 'push', [exercise(0, 'alpha', [set(5)], { exerciseInfo: { name: 'alpha', imageUrl: null, exerciseTypeId: WEIGHT } })]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(0, '7.05');
    expect(inputs()[0].props.value).toBe('7.05');
    expect(routine.routineExercises[0].routineExerciseSets[0].weight).toBe(7.05);
  });

  it('will not save an existing routine with an empty name', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'alpha', [set(5)])]);
    await openRoutine(id, 'push', [exercise(0, 'alpha', [set(5)])]);
    await fireEvent.changeText(screen.getByPlaceholderText('Routine title'), '');
    await fireEvent.press(screen.getByText('Save'));
    expect(db.select().from(schema.routine).all().map(r => r.name)).toEqual(['push']);
  });
});

describe('3.5h warning before a note is dropped', () => {
  const done = () => exercise(0, 'alpha', [set(10, true)]);

  it('warns, and Cancel keeps the note and saves nothing', async () => {
    await openWorkout([done(), exercise(1, 'bravo', [], { notes: 'shoulder sore', exerciseId: 2 })]);
    await fireEvent.press(screen.getByText('Save'));
    expect(lastAlert()?.[1]).toMatch(/notes on skipped exercises will be lost: bravo/i);

    await pressAlert('Cancel');
    expect(db.select().from(schema.workout).all()).toHaveLength(0);
    expect(workout.workoutExercises[1].notes).toBe('shoulder sore');
  });

  it('names the exercise next to the incomplete sets warning, and saves on confirm', async () => {
    await openWorkout([done(), exercise(1, 'bravo', [set(5)], { notes: 'shoulder sore', exerciseId: 2 })]);
    await fireEvent.press(screen.getByText('Save'));
    expect(lastAlert()?.[1]).toMatch(/not completed/i);
    expect(lastAlert()?.[1]).toMatch(/lost: bravo/i);

    await pressAlert('Save Workout');
    expect(db.select().from(schema.workoutExercise).all().map(e => e.exerciseId)).toEqual([1]);
  });

  it.each([
    ['a blank note', { notes: '   ' }],
    ['an unchanged note from the routine', { notes: 'go slow', routineNotes: 'go slow' }],
  ])('does not warn for %s', async (_, extra) => {
    await openWorkout([done(), exercise(1, 'bravo', [], { ...extra, exerciseId: 2 })]);
    await fireEvent.press(screen.getByText('Save'));
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('warns for a routine note that was changed', async () => {
    await openWorkout([done(), exercise(1, 'bravo', [], { notes: 'go slow, sore', routineNotes: 'go slow', exerciseId: 2 })]);
    await fireEvent.press(screen.getByText('Save'));
    expect(lastAlert()?.[1]).toMatch(/lost: bravo/i);
  });

  it('knows which notes came from the routine', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'alpha', [set(5)], { notes: 'go slow' })]);
    await render(<App><Hooks /></App>);
    await waitFor(() => expect(routines.isLoading).toBe(false));
    await act(async () => { await routines.startRoutine(id); });
    expect(workout.workoutExercises[0].routineNotes).toBe('go slow');
  });
});

describe('3.5h values a set needs', () => {
  const typed = (exerciseTypeId: number) => ({ exerciseInfo: { name: 'alpha', imageUrl: null, exerciseTypeId } });
  const CARDIO = 3, STRETCH = 4;

  it('will not tick a weight without reps, and says why', async () => {
    await openWorkout([exercise(0, 'alpha', [set(-1, false, { weight: 40 })], typed(WEIGHT))]);
    await fireEvent.press(screen.getByText('Alpha'));
    await toggleTick();
    expect(screen.getByTestId('tick').props.value).toBe(false);
    expect(lastAlert()?.[1]).toMatch(/enter the reps/i);
  });

  it('ticks once the reps are typed', async () => {
    await openWorkout([exercise(0, 'alpha', [set(-1, false, { weight: 40 })], typed(WEIGHT))]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(1, '8');
    await toggleTick();
    expect(screen.getByTestId('tick').props.value).toBe(true);
  });

  it('still allows reps without a weight', async () => {
    await openWorkout([exercise(0, 'alpha', [set(8)], typed(WEIGHT))]);
    await fireEvent.press(screen.getByText('Alpha'));
    await toggleTick();
    expect(screen.getByTestId('tick').props.value).toBe(true);
  });

  it('warns about a ticked set whose reps were cleared, and leaves it out', async () => {
    await openWorkout([exercise(0, 'alpha', [set(10, true, { weight: 40 }), set(8, true, { weight: 40 })], typed(WEIGHT))]);
    await fireEvent.press(screen.getByText('Alpha'));
    await typeKeys(1, '');
    await fireEvent.press(screen.getByText('Save'));
    expect(lastAlert()?.[1]).toMatch(/ticked sets with missing values will not be saved: alpha/i);

    await pressAlert('Save Workout');
    expect(db.select().from(schema.workoutExerciseSet).all().map(s => s.reps)).toEqual([8]);
  });

  it('does not count that set as done on the collapsed card', async () => {
    await openWorkout([exercise(0, 'alpha', [set(-1, true, { weight: 40 })], typed(WEIGHT))]);
    expect(screen.getByText('0/1 done')).toBeTruthy();
  });

  it('never saves a weight without reps', () => {
    saveOn(1, [exercise(0, 'alpha', [set(-1, true, { weight: 40 })], typed(WEIGHT))]);
    expect(db.select().from(schema.workoutExerciseSet).all()).toEqual([]);
  });

  it('leaves the reps blank when a weight-only routine set is started or edited', async () => {
    const id = saveRoutineToDb('push', [exercise(0, 'alpha', [set(-1, false, { weight: 40 })], typed(WEIGHT))]);
    await render(<App><Hooks /></App>);
    await waitFor(() => expect(routines.isLoading).toBe(false));
    await act(async () => { await routines.startRoutine(id); });
    expect(workout.workoutExercises[0].workoutExerciseSets[0].reps).toBe(-1);

    await act(async () => { routines.showListItemMenu(id, 'push'); });
    await pressAlert('Edit');
    await waitFor(() => expect(routine.routineExercises[0]?.routineExerciseSets[0].reps).toBe(-1));
  });

  // Cardio and stretch sets are stored with 1 rep, so it comes back from routines and Previous
  it.each([['cardio', CARDIO], ['stretch', STRETCH]])('does not save a cleared %s set because of its hidden rep', (_, type) => {
    saveOn(1, [exercise(0, 'alpha', [set(1, true, { distance: NaN, time: 0 })], typed(type))]);
    expect(db.select().from(schema.workoutExerciseSet).all()).toEqual([]);
  });

  it.each([['cardio', CARDIO, { distance: 2 }], ['stretch', STRETCH, { time: 30 }]])('still saves a %s set without reps', (_, type, values) => {
    saveOn(1, [exercise(0, 'alpha', [set(-1, true, values)], typed(type))]);
    expect(db.select().from(schema.workoutExerciseSet).all()).toHaveLength(1);
  });
});
