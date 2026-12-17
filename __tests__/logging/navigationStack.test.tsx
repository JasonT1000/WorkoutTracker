/// <reference types="node" />
// Phase 3.5i. Real router, screens, stores and database: each screen is only on the stack once.
import Index from '@/app/(tabs)/index';
import CardioPrograms from '@/app/cardioPrograms';
import Exercises from '@/app/exercises';
import Routine from '@/app/routine';
import Workout from '@/app/workout';
import { db } from '@/db/dbConnection';
import * as inserts from '@/db/inserts';
import * as workoutQueries from '@/db/queries/workouts';
import * as schema from '@/db/schema';
import * as RoutineStore from '@/state/routine/routineExerciseContext';
import * as WorkoutStore from '@/state/workout/workoutExerciseContext';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Stack, Tabs } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { readFileSync } from 'fs';
import { join } from 'path';
import React, { useContext, useLayoutEffect } from 'react';
import { Alert, AlertButton } from 'react-native';

jest.mock('expo-sqlite', () => jest.requireActual('../../testUtils/memorySqlite').createSqliteMock());
jest.mock('expo-sqlite/kv-store', () => ({ setItem: jest.fn(), getItem: jest.fn() }));
jest.mock('expo-drizzle-studio-plugin', () => ({ useDrizzleStudio: jest.fn() }));
jest.mock('@/components/ExerciseList', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const picked = { id: 1, name: 'alpha', imageUrl: null, exerciseTypeId: 3 };
  return {
    __esModule: true,
    default: ({ addExercise }: any) => createElement(Text, { onPress: () => addExercise(picked) }, 'Pick alpha'),
  };
});
jest.mock('@/components/CardioProgramList', () => () => null);
jest.mock('react-native/Libraries/Components/Touchable/TouchableNativeFeedback', () => {
  const { createElement } = jest.requireActual('react');
  const Touchable = ({ onPress, children }: any) => createElement('View', { onPress }, children);
  Touchable.Ripple = () => ({});
  return { __esModule: true, default: Touchable };
});
jest.mock('expo-checkbox', () => () => null);
jest.mock('react-native-timer-picker', () => ({ TimerPickerModal: () => null }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: any) => children }));
jest.mock('@react-native-vector-icons/ant-design', () => () => null);
jest.mock('@react-native-vector-icons/entypo', () => () => null);
jest.mock('@react-native-vector-icons/ionicons', () => () => null);
jest.mock('@react-native-vector-icons/material-design-icons', () => () => null);

let workout: any, routine: any, dispatchWorkout: any;

function Probe() {
  const current = {
    workout: useContext(WorkoutStore.StateContext),
    routine: useContext(RoutineStore.StateContext),
    dispatchWorkout: useContext(WorkoutStore.DispatchContext),
  };
  useLayoutEffect(() => {
    ({ workout, routine, dispatchWorkout } = current);
  });
  return null;
}

const Layout = () => (
  <WorkoutStore.WorkoutExerciseProvider>
    <RoutineStore.RoutineExerciseProvider>
      <Probe />
      <Stack screenOptions={{ headerShown: false }} />
    </RoutineStore.RoutineExerciseProvider>
  </WorkoutStore.WorkoutExerciseProvider>
);
const TabsLayout = () => <Tabs screenOptions={{ headerShown: false }} />;

const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { jest.advanceTimersByTime(20); });
};
/** The last match is the screen on top. */
const top = (text: string) => {
  const matches = screen.getAllByText(text);
  return matches[matches.length - 1];
};
const tap = async (text: string) => {
  await fireEvent.press(top(text));
  await settle();
};
const button = (text: string) => {
  let node: any = top(text);
  while (!node.props.onPress) node = node.parent;
  return node;
};
/**
 * The second press lands after the first was handled and rendered, while the screen is still visible
 * as it animates away. Jest has no animation, so going back is held until both presses are done.
 */
const tapDuringTransition = async (first: string, second = first) => {
  const pressed = button(first);
  const pressedNext = button(second);
  const dismissTo = router.dismissTo;
  const held: (() => void)[] = [];
  router.dismissTo = ((...args: Parameters<typeof dismissTo>) => { held.push(() => dismissTo(...args)); }) as typeof dismissTo;
  try {
    await act(async () => { pressed.props.onPress(); });
    await settle();
    await act(async () => { jest.advanceTimersByTime(150); });
    await act(async () => { pressedNext.props.onPress(); });
    await settle();
  } finally {
    router.dismissTo = dismissTo;
  }
  for (const go of held) await act(async () => { go(); });
  await settle();
};
/** Both presses land before the screen has had a chance to change. */
const doubleTap = async (text: string) => {
  const press = button(text).props.onPress;
  await act(async () => { press(); press(); });
  await settle();
};
const back = async () => {
  await act(async () => { router.back(); });
  await settle();
};
const pressAlert = async (text: string) => {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2] as AlertButton[];
  await act(async () => { await buttons.find(button => button.text === text)!.onPress?.(); });
  await settle();
};
const stack = () => {
  let state: any = jest.requireActual('expo-router/build/global-state/router-store').store.state;
  while (state.routes.length === 1 && state.routes[0].name === '__root') state = state.routes[0].state;
  return state.routes.map((route: any) => route.name.replace('/index', ''));
};

const HOME = '(tabs)';
const addExercise = async () => {
  await tap('Add exercises');
  await tap('Pick alpha');
  await tap('Add exercises');
};
const openCardioPrograms = async () => {
  await act(async () => {
    router.navigate({
      pathname: '/cardioPrograms',
      params: { returnRoute: '/workout', existingCardioProgramId: '1', exercisePositionIndex: '0', exerciseSetIndex: '0' },
    } as any);
  });
  await settle();
};

beforeAll(() => {
  const migration = readFileSync(join(__dirname, '../../drizzle/0000_stale_yellowjacket.sql'), 'utf8');
  for (const statement of migration.split('--> statement-breakpoint')) (db as any).$client.execSync(statement);

  db.insert(schema.exerciseType).values([{ type: 'bodyweight' }, { type: 'weight' }, { type: 'cardio' }, { type: 'stretch' }]).run();
  db.insert(schema.exercise).values({ name: 'alpha', exerciseTypeId: 3 }).run();
  db.insert(schema.exerciseSetType).values([{ type: 'normal set' }] as any).run();
});

beforeEach(async () => {
  db.delete(schema.workoutExerciseSet).run();
  db.delete(schema.workoutExercise).run();
  db.delete(schema.workout).run();
  db.delete(schema.routineExerciseSet).run();
  db.delete(schema.routineExercise).run();
  db.delete(schema.routine).run();
  inserts.saveRoutineToDb('legs', [{
    clientKey: 'exercise', positionIndex: 0, routineId: -1, exerciseId: 1, restTimer: 0, notes: '',
    routineExerciseSets: [{ clientKey: 'set', routineExerciseId: 0, exerciseSetTypeId: 1, reps: -1, time: 600 }],
    exerciseInfo: { name: 'alpha', imageUrl: null, exerciseTypeId: 3 },
  }]);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await renderRouter(
    { _layout: Layout, '(tabs)/_layout': TabsLayout, '(tabs)/index': Index, workout: Workout, routine: Routine, exercises: Exercises, cardioPrograms: CardioPrograms },
    { initialUrl: '/' },
  );
  await settle();
});

afterEach(() => jest.restoreAllMocks());

describe.each([
  ['workout', 'New Workout', () => workout.workoutExercises],
  ['routine', 'New Routine', () => routine.routineExercises],
])('%s and the exercise picker', (screenName, button, exercises) => {
  beforeEach(() => tap(button));

  it('returns to the same screen after adding', async () => {
    await addExercise();
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises()).toHaveLength(1);
    await back();
    expect(stack()).toEqual([HOME]);
  });

  it('adds the same exercise each time it is picked', async () => {
    await addExercise();
    await addExercise();
    await addExercise();
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises().map((e: any) => e.positionIndex)).toEqual([0, 1, 2]);
  });

  it('returns to the same screen on Cancel, without adding again', async () => {
    await addExercise();
    await tap('Add exercises');
    await tap('Cancel');
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises()).toHaveLength(1);
  });

  it('returns to the same screen with nothing picked', async () => {
    await tap('Add exercises');
    await tap('Add exercises');
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises()).toHaveLength(0);
  });

  it('returns to the same screen with back', async () => {
    await tap('Add exercises');
    await back();
    expect(stack()).toEqual([HOME, screenName]);
  });

  it('keeps the open card after adding', async () => {
    await addExercise();
    await tap('Alpha');
    await addExercise();
    expect(screen.getAllByPlaceholderText('Notes...')).toHaveLength(1);
  });

  it('adds once on a double tap', async () => {
    await tap('Add exercises');
    await tap('Pick alpha');
    await doubleTap('Add exercises');
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises()).toHaveLength(1);
  });

  it('adds once when Add is tapped again as the picker closes', async () => {
    await tap('Add exercises');
    await tap('Pick alpha');
    await tapDuringTransition('Add exercises');
    expect(stack()).toEqual([HOME, screenName]);
    expect(exercises()).toHaveLength(1);
  });

  it('only leaves the picker on a double tap of Cancel', async () => {
    await tap('Add exercises');
    await doubleTap('Cancel');
    expect(stack()).toEqual([HOME, screenName]);
  });

  it('goes back to the one home screen on Cancel', async () => {
    await tap('Cancel');
    expect(stack()).toEqual([HOME]);
  });
});

describe('cardio programs', () => {
  beforeEach(async () => {
    await tap('New Workout');
    await addExercise();
    await openCardioPrograms();
  });

  it('returns to the same workout after setting one', async () => {
    await tap('Set Cardio Program');
    expect(stack()).toEqual([HOME, 'workout']);
    expect(workout.workoutExercises).toHaveLength(1);
    expect(workout.workoutExercises[0].workoutExerciseSets[0].cardioProgramId).toBe(1);
  });

  it('returns to the same workout on Cancel', async () => {
    await tap('Cancel');
    expect(stack()).toEqual([HOME, 'workout']);
    expect(workout.workoutExercises).toHaveLength(1);
  });
});

describe('leaving for home', () => {
  it('saves a workout and leaves nothing behind', async () => {
    await tap('New Workout');
    await addExercise();
    await act(async () => {
      jest.advanceTimersByTime(7000);
      dispatchWorkout({ type: 'UPDATE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0, field: 'time', value: 600 } });
      dispatchWorkout({ type: 'UPDATE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0, field: 'isCompleted', value: true } });
    });
    await tap('Save');
    expect(stack()).toEqual([HOME]);
    expect(db.select().from(schema.workout).all()).toHaveLength(1);
    expect(workout).toMatchObject({ workoutExercises: [], datetime: '', duration: 0 });
  });

  it('discards a workout and leaves nothing behind', async () => {
    await tap('New Workout');
    await addExercise();
    await tap('Discard Workout');
    await pressAlert('Discard Workout');
    expect(stack()).toEqual([HOME]);
    expect(workout).toMatchObject({ workoutExercises: [], datetime: '', duration: 0 });
  });

  it('discards a routine and leaves nothing behind', async () => {
    await tap('New Routine');
    await addExercise();
    await tap('Discard Routine');
    await pressAlert('Discard Routine');
    expect(stack()).toEqual([HOME]);
    expect(routine.routineExercises).toHaveLength(0);
  });

  it('shows a new routine straight away', async () => {
    await tap('New Routine');
    await fireEvent.changeText(screen.getByPlaceholderText('Routine title'), 'push');
    await addExercise();
    await tap('Save');
    expect(stack()).toEqual([HOME]);
    expect(screen.getByText('Push')).toBeTruthy();
  });
});

describe('routines on home', () => {
  const openEdit = async () => {
    let node: any = top('Legs').parent;
    while (!node.children.some((child: any) => child.props?.onPress)) node = node.parent;
    await fireEvent.press(node.children.find((child: any) => child.props?.onPress));
    await pressAlert('Edit');
  };

  it('opens Start Routine on top of home', async () => {
    await tap('Start Routine');
    expect(stack()).toEqual([HOME, 'workout']);
    await back();
    expect(stack()).toEqual([HOME]);
    expect(workout.workoutExercises).toHaveLength(1);
  });

  it('resumes that workout from New Workout', async () => {
    await tap('Start Routine');
    await back();
    await tap('New Workout');
    expect(stack()).toEqual([HOME, 'workout']);
    expect(workout.workoutExercises).toHaveLength(1);
  });

  it('opens once on a double tap of Start Routine', async () => {
    await doubleTap('Start Routine');
    expect(stack()).toEqual([HOME, 'workout']);
    expect(workout.workoutExercises).toHaveLength(1);
  });

  it('opens once on a double tap of New Workout', async () => {
    await doubleTap('New Workout');
    expect(stack()).toEqual([HOME, 'workout']);
  });

  it('opens Edit on top of home, and shows the new name after saving', async () => {
    await openEdit();
    expect(stack()).toEqual([HOME, 'routine']);
    await fireEvent.changeText(screen.getByPlaceholderText('Routine title'), 'leg day');
    await tap('Save');
    expect(stack()).toEqual([HOME]);
    expect(screen.getByText('Leg Day')).toBeTruthy();
  });
});

describe('tapping again as the screen changes', () => {
  const completeSet = () => act(async () => {
    jest.advanceTimersByTime(7000);
    dispatchWorkout({ type: 'UPDATE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0, field: 'time', value: 600 } });
    dispatchWorkout({ type: 'UPDATE_NEWWORKOUTEXERCISESET', payload: { newWorkoutExerciseIndex: 0, setIndex: 0, field: 'isCompleted', value: true } });
  });
  const savedWorkouts = () => db.select().from(schema.workout).all();

  describe('Start Routine', () => {
    it('does not say a workout is in progress about the one it just started', async () => {
      await tapDuringTransition('Start Routine');
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(stack()).toEqual([HOME, 'workout']);
      expect(workout.workoutExercises).toHaveLength(1);
    });

    it('does not ask while New Workout is opening the workout in progress', async () => {
      await tap('Start Routine');
      await back();
      await tapDuringTransition('New Workout', 'Start Routine');
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(stack()).toEqual([HOME, 'workout']);
    });

    it('still asks once home is showing again, and Discard starts it', async () => {
      await tap('Start Routine');
      await back();
      await tap('Start Routine');
      expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Workout in progress');
      await pressAlert('Discard');
      expect(stack()).toEqual([HOME, 'workout']);
    });

    it('starts once when two confirmations are both confirmed', async () => {
      await tap('Start Routine');
      await back();
      await doubleTap('Start Routine');
      const dialogs = (Alert.alert as jest.Mock).mock.calls;
      const load = jest.spyOn(workoutQueries, 'getRoutineExerciseSets');
      for (const [, , buttons] of dialogs) {
        await act(async () => { await buttons[1].onPress(); });
      }
      await settle();
      expect(dialogs).toHaveLength(2);
      expect(load).toHaveBeenCalledTimes(1);
      load.mockRestore();
    });

    it('can be started again after Cancel on that question', async () => {
      await tap('Start Routine');
      await back();
      await tap('Start Routine');
      await pressAlert('Cancel');
      await tap('Start Routine');
      expect(Alert.alert).toHaveBeenCalledTimes(2);
    });

    it('works again after saving the workout', async () => {
      await tap('Start Routine');
      await completeSet();
      await tap('Save');
      await tap('Start Routine');
      expect(stack()).toEqual([HOME, 'workout']);
    });

    it('can be retried when loading the routine fails', async () => {
      const load = jest.spyOn(workoutQueries, 'getRoutineExerciseSets').mockRejectedValueOnce(new Error('busy'));
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      await tap('Start Routine');
      expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Something went wrong');
      load.mockRestore();

      await tap('Start Routine');
      expect(stack()).toEqual([HOME, 'workout']);
    });
  });

  describe('workout Save', () => {
    beforeEach(async () => {
      await tap('New Workout');
      await addExercise();
    });

    it('saves once when both taps land together', async () => {
      await completeSet();
      await doubleTap('Save');
      expect(savedWorkouts()).toHaveLength(1);
    });

    it('saves once, without an error, when tapped again as it closes', async () => {
      await completeSet();
      await tapDuringTransition('Save');
      expect(savedWorkouts()).toHaveLength(1);
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('saves once after the confirmation', async () => {
      await addExercise();
      await completeSet();
      await doubleTap('Save');
      await pressAlert('Save Workout');
      expect(savedWorkouts()).toHaveLength(1);
    });

    // Android can show two dialogs, as the first isn't resumed yet when the second arrives
    it('saves once when two confirmations are both confirmed', async () => {
      await addExercise();
      await completeSet();
      await doubleTap('Save');
      const dialogs = (Alert.alert as jest.Mock).mock.calls;
      expect(dialogs).toHaveLength(2);
      for (const [, , buttons] of dialogs) {
        await act(async () => { buttons[0].onPress(); });
      }
      await settle();
      expect(savedWorkouts()).toHaveLength(1);
    });

    it('can be retried after a failed save', async () => {
      await completeSet();
      const save = jest.spyOn(inserts, 'saveWorkoutToDb').mockImplementationOnce(() => { throw new Error('disk full'); });
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      await tap('Save');
      expect(savedWorkouts()).toHaveLength(0);
      save.mockRestore();

      await tap('Save');
      expect(savedWorkouts()).toHaveLength(1);
    });

    it('can be retried after a validation error', async () => {
      await tap('Save');
      await completeSet();
      await tap('Save');
      expect(savedWorkouts()).toHaveLength(1);
    });
  });

  describe('routine Save', () => {
    beforeEach(async () => {
      await tap('New Routine');
      await fireEvent.changeText(screen.getByPlaceholderText('Routine title'), 'push');
      await addExercise();
    });

    it('saves once, without an error, when both taps land together', async () => {
      await doubleTap('Save');
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(db.select().from(schema.routine).all()).toHaveLength(2);
    });

    it('saves once, without an error, when tapped again as it closes', async () => {
      await tapDuringTransition('Save');
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(db.select().from(schema.routine).all()).toHaveLength(2);
    });

    it('can be retried after a failed save', async () => {
      const save = jest.spyOn(inserts, 'saveRoutineToDb').mockImplementationOnce(() => { throw new Error('disk full'); });
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      await tap('Save');
      save.mockRestore();

      await tap('Save');
      expect(db.select().from(schema.routine).all()).toHaveLength(2);
    });
  });
});
