/// <reference types="node" />
// Phase 3.5i. The two sheets and Exercise progress, on the real router, stores and database.
// The screens must be imported before expo-router/testing-library, which mocks reanimated itself.
import Statistics from '@/app/(tabs)/statistics';
import CardioProgramModal from '@/app/cardioProgramModal';
import ExerciseSetModal from '@/app/exerciseSetModal';
import { db } from '@/db/dbConnection';
import * as inserts from '@/db/inserts';
import * as schema from '@/db/schema';
import * as RoutineStore from '@/state/routine/routineExerciseContext';
import * as WorkoutStore from '@/state/workout/workoutExerciseContext';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { readFileSync } from 'fs';
import { join } from 'path';
import React, { useContext, useLayoutEffect } from 'react';
import { Alert } from 'react-native';

jest.mock('expo-sqlite', () => jest.requireActual('../../testUtils/memorySqlite').createSqliteMock());
jest.mock('@/db/queries/workouts', () => ({
  getWeeklyMuscleAreaIntenity: () => Promise.resolve([]),
  getWorkoutDatetimesSince: () => Promise.resolve([]),
}));
jest.mock('@/components/SvgImage', () => () => null);
jest.mock('react-native/Libraries/Components/Touchable/TouchableNativeFeedback', () => {
  const { createElement } = jest.requireActual('react');
  const Touchable = ({ onPress, children }: any) => createElement('View', { onPress }, children);
  Touchable.Ripple = () => ({});
  return { __esModule: true, default: Touchable };
});
let mockSwipe: (event: { changeY: number; velocityY: number }) => void;
jest.mock('react-native-gesture-handler', () => {
  const pan: any = {};
  pan.onChange = (handler: typeof mockSwipe) => { mockSwipe = handler; return pan; };
  pan.onTouchesUp = () => pan;
  return {
    GestureHandlerRootView: ({ children }: any) => children,
    GestureDetector: ({ children }: any) => children,
    Gesture: { Pan: () => pan },
  };
});
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    Easing: { linear: 0 },
    runOnJS: (callback: () => void) => callback,
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: unknown) => ({ value }),
    // Finishes at once
    withTiming: (value: number, _config?: object, done?: (finished: boolean) => void) => { done?.(true); return value; },
  };
});
jest.mock('@react-native-vector-icons/ant-design', () => () => null);
jest.mock('@react-native-vector-icons/feather', () => () => null);
jest.mock('@react-native-vector-icons/fontawesome5', () => () => null);
jest.mock('@react-native-vector-icons/octicons', () => () => null);

let workout: any, routine: any, dispatchWorkout: any, dispatchRoutine: any;

function Probe() {
  const current = {
    workout: useContext(WorkoutStore.StateContext),
    routine: useContext(RoutineStore.StateContext),
    dispatchWorkout: useContext(WorkoutStore.DispatchContext),
    dispatchRoutine: useContext(RoutineStore.DispatchContext),
  };
  useLayoutEffect(() => {
    ({ workout, routine, dispatchWorkout, dispatchRoutine } = current);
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
const Blank = () => null;

const settle = async () => {
  for (let i = 0; i < 3; i++) await act(async () => { jest.advanceTimersByTime(20); });
};
const go = async (href: any) => {
  await act(async () => { router.navigate(href); });
  await settle();
};
const stack = () => {
  let state: any = jest.requireActual('expo-router/build/global-state/router-store').store.state;
  while (state.routes.length === 1 && state.routes[0].name === '__root') state = state.routes[0].state;
  return state.routes.map((route: any) => route.name);
};
const pressOf = (text: string): (() => void) => {
  const matches = screen.getAllByText(text);
  let node: any = matches[matches.length - 1];
  while (!node.props.onPress) node = node.parent;
  return node.props.onPress;
};
const swipeDown = () => mockSwipe({ changeY: 30, velocityY: 3000 });

type Twice = (first: () => void, second?: () => void) => Promise<void>;

const inOneFrame: Twice = async (first, second = first) => {
  await act(async () => { first(); second(); });
  await settle();
};
const afterItClosed: Twice = async (first, second = first) => {
  await act(async () => { first(); });
  await settle();
  await act(async () => { second(); });
  await settle();
};
/** Closing is held until both presses are done, as the sheet is still visible while it animates away. */
const whileClosing: Twice = async (first, second = first) => {
  const dismiss = router.dismiss;
  let closes = 0;
  router.dismiss = () => { closes++; };
  try {
    await afterItClosed(first, second);
  } finally {
    router.dismiss = dismiss;
  }
  for (let i = 0; i < closes; i++) await act(async () => { router.dismiss(); });
  await settle();
};
const TIMINGS: [string, Twice][] = [['in one frame', inOneFrame], ['while it closes', whileClosing], ['after it closed', afterItClosed]];

beforeAll(() => {
  const migration = readFileSync(join(__dirname, '../../drizzle/0000_stale_yellowjacket.sql'), 'utf8');
  for (const statement of migration.split('--> statement-breakpoint')) (db as any).$client.execSync(statement);
});

beforeEach(async () => {
  db.delete(schema.cardioProgram).run();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await renderRouter({
    _layout: Layout,
    index: Blank,
    workout: Blank,
    routine: Blank,
    cardioPrograms: Blank,
    statistics: Statistics,
    'exercise-progress': Blank,
    exerciseSetModal: ExerciseSetModal,
    cardioProgramModal: CardioProgramModal,
  }, { initialUrl: '/' });
  await settle();
});

afterEach(() => jest.restoreAllMocks());

describe.each(['workout', 'routine'])('set sheet over a %s', screenName => {
  const sets = () => screenName === 'workout'
    ? workout.workoutExercises[0].workoutExerciseSets
    : routine.routineExercises[0].routineExerciseSets;
  const openSheet = (setIndex = 0) => go({
    pathname: '/exerciseSetModal',
    params: { exercisePositionIndex: '0', setIndex: String(setIndex), currentRoute: `/${screenName}` },
  });

  beforeEach(async () => {
    const newSets = [11, 22, 33].map(reps => ({ clientKey: `set${reps}`, exerciseSetTypeId: 1, reps, isCompleted: false }));
    const exercise: any = {
      clientKey: 'exercise', positionIndex: 0, exerciseId: 1, notes: '', restTimer: 0, previousExerciseSets: [],
      workoutExerciseSets: newSets, routineExerciseSets: newSets,
    };
    await act(async () => {
      dispatchWorkout({ type: 'ADD_NEWWORKOUTEXERCISES', payload: [exercise] });
      dispatchRoutine({ type: 'ADD_NEWROUTINEEXERCISE', payload: [exercise] });
    });
    await go(`/${screenName}`);
    await openSheet();
  });

  describe.each(TIMINGS)('second touch %s', (_, twice) => {
    it('removes only the chosen set', async () => {
      await twice(pressOf('Remove Set'));
      expect(sets().map((s: any) => s.reps)).toEqual([22, 33]);
      expect(stack()).toEqual(['index', screenName]);
    });

    it('only closes the sheet when choosing a type', async () => {
      await twice(pressOf('Warm Up'));
      expect(sets().map((s: any) => s.exerciseSetTypeId)).toEqual([2, 1, 1]);
      expect(stack()).toEqual(['index', screenName]);
    });

    it('ignores Remove Set after a type is chosen', async () => {
      await twice(pressOf('Warm Up'), pressOf('Remove Set'));
      expect(sets()).toHaveLength(3);
      expect(stack()).toEqual(['index', screenName]);
    });

    it('only closes the sheet when swiped twice', async () => {
      await twice(swipeDown);
      expect(stack()).toEqual(['index', screenName]);
    });

    it('only closes the sheet when swiped after a tap', async () => {
      await twice(pressOf('Warm Up'), swipeDown);
      expect(stack()).toEqual(['index', screenName]);
    });
  });

  it('ignores a tap after Android back has closed it', async () => {
    const remove = pressOf('Remove Set');
    await act(async () => { router.back(); });
    await settle();
    await act(async () => { remove(); });
    await settle();
    expect(sets()).toHaveLength(3);
    expect(stack()).toEqual(['index', screenName]);
  });

  it('works each time it is opened', async () => {
    await fireEvent.press(screen.getByText('Remove Set'));
    await settle();
    await openSheet(1);
    await fireEvent.press(screen.getByText('Remove Set'));
    await settle();
    expect(sets().map((s: any) => s.reps)).toEqual([22]);
  });
});

describe('new cardio program sheet', () => {
  const programs = () => db.select().from(schema.cardioProgram).all().map(program => program.name);
  const type = (name: string) => fireEvent.changeText(screen.getByPlaceholderText('Program Name'), name);
  const save = async () => {
    await act(async () => { pressOf('Save')(); });
    await settle();
  };

  beforeEach(async () => {
    await go('/cardioPrograms');
    await go('/cardioProgramModal');
  });

  describe.each(TIMINGS)('second touch %s', (_, twice) => {
    it('saves once and only closes the sheet', async () => {
      await type('hills');
      await twice(pressOf('Save'));
      expect(programs()).toEqual(['hills']);
      expect(stack()).toEqual(['index', 'cardioPrograms']);
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('only closes the sheet when swiped twice', async () => {
      await twice(swipeDown);
      expect(stack()).toEqual(['index', 'cardioPrograms']);
    });
  });

  it('ignores a tap after Android back has closed it', async () => {
    await type('hills');
    const press = pressOf('Save');
    await act(async () => { router.back(); });
    await settle();
    await act(async () => { press(); });
    await settle();
    expect(programs()).toEqual([]);
    expect(stack()).toEqual(['index', 'cardioPrograms']);
  });

  it('says when the name is taken, stays open, and can save another name', async () => {
    db.insert(schema.cardioProgram).values({ name: 'hills' }).run();
    await type('hills');
    await save();
    expect((Alert.alert as jest.Mock).mock.calls[0]?.[1]).toMatch(/already exists/);
    expect(stack()).toEqual(['index', 'cardioPrograms', 'cardioProgramModal']);

    await type('sprints');
    await save();
    expect(programs().sort()).toEqual(['hills', 'sprints']);
    expect(stack()).toEqual(['index', 'cardioPrograms']);
  });

  it('can be retried after a failed save', async () => {
    jest.spyOn(inserts, 'dbInsertCardioProgram').mockRejectedValueOnce(new Error('disk full'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await type('hills');
    await save();
    expect((Alert.alert as jest.Mock).mock.calls[0]?.[0]).toBe('Something went wrong');

    await save();
    expect(programs()).toEqual(['hills']);
  });

  it('can save after the empty name warning', async () => {
    await save();
    await type('hills');
    await save();
    expect(programs()).toEqual(['hills']);
  });
});

describe('Exercise progress', () => {
  beforeEach(() => go('/statistics'));

  it.each(TIMINGS)('opens once when tapped again %s', async (_, twice) => {
    await twice(pressOf('Exercise progress'));
    expect(stack()).toEqual(['index', 'statistics', 'exercise-progress']);
  });

  it('opens again after going back', async () => {
    await fireEvent.press(screen.getByText('Exercise progress'));
    await settle();
    await act(async () => { router.back(); });
    await settle();
    await fireEvent.press(screen.getByText('Exercise progress'));
    await settle();
    expect(stack()).toEqual(['index', 'statistics', 'exercise-progress']);
  });
});
