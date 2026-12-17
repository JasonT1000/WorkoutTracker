// Phase 3.5h. Real expo-router navigation, as the reset depends on the order screens blur and focus in.
import Exercises from '@/app/exercises';
import Workout from '@/app/workout';
import * as WorkoutStore from '@/state/workout/workoutExerciseContext';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import React, { useContext, useLayoutEffect } from 'react';
import { Alert, Text } from 'react-native';

jest.mock('@/db/inserts', () => ({ saveWorkoutToDb: jest.fn() }));
jest.mock('@/db/queries/workouts', () => ({ getPreviousWorkoutSets: () => Promise.resolve([]) }));
jest.mock('expo-sqlite/kv-store', () => ({ setItem: jest.fn(), getItem: jest.fn() }));
jest.mock('@/components/ExerciseList', () => {
  const { createElement } = jest.requireActual('react');
  const { Text: MockText } = jest.requireActual('react-native');
  const picked = { id: 1, name: 'alpha', imageUrl: null, exerciseTypeId: 1 };
  return {
    __esModule: true,
    default: ({ addExercise }: any) => createElement(MockText, { onPress: () => addExercise(picked) }, 'Pick alpha'),
  };
});
jest.mock('react-native/Libraries/Components/Touchable/TouchableNativeFeedback', () => {
  const { createElement } = jest.requireActual('react');
  const Touchable = ({ onPress, children }: any) => createElement('View', { onPress }, children);
  Touchable.Ripple = () => ({});
  return { __esModule: true, default: Touchable };
});
jest.mock('expo-checkbox', () => () => null);
jest.mock('react-native-timer-picker', () => ({ TimerPickerModal: () => null }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: ({ children }: any) => children }));
jest.mock('@react-native-vector-icons/entypo', () => () => null);
jest.mock('@react-native-vector-icons/ionicons', () => () => null);
jest.mock('@react-native-vector-icons/material-design-icons', () => () => null);

let workout: any;

function Probe() {
  const current = useContext(WorkoutStore.StateContext);
  useLayoutEffect(() => {
    workout = current;
  });
  return null;
}

const Layout = () => (
  <WorkoutStore.WorkoutExerciseProvider>
    <Probe />
    <Stack screenOptions={{ headerShown: false }} />
  </WorkoutStore.WorkoutExerciseProvider>
);

const at = (time: string) => `2026-12-17T${time}:00.000Z`;
const setClock = (time: string) => jest.setSystemTime(new Date(at(time)));

/** The last match is the screen on top of the stack. */
const tap = async (text: string) => {
  const matches = screen.getAllByText(text);
  await fireEvent.press(matches[matches.length - 1]);
  await act(async () => { jest.advanceTimersByTime(0); });
};
const back = async () => {
  await act(async () => { router.back(); });
  await act(async () => { jest.advanceTimersByTime(0); });
};
const timer = () => {
  const headings = screen.getAllByText('Duration');
  const column = headings[headings.length - 1].parent!;
  return (column.children[1] as any).props.children;
};

beforeEach(async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await renderRouter({
    _layout: Layout,
    '(tabs)/index': () => <Text onPress={() => router.navigate('/workout')}>New Workout button</Text>,
    workout: Workout,
    exercises: Exercises,
  }, { initialUrl: '/' });
  setClock('08:00');
  await tap('New Workout button');
});

afterEach(() => jest.restoreAllMocks());

const openPicker = () => tap('Add exercises');

it('resets an empty workout on Cancel', async () => {
  await tap('Cancel');
  expect(workout.datetime).toBe('');

  setClock('18:00');
  await tap('New Workout button');
  expect(workout.datetime).toContain('T18:00');
  expect(timer()).toMatch(/^(0hr )?(0min )?0s$/);
});

it('resets an empty workout on Android back', async () => {
  await back();
  expect(workout.datetime).toBe('');
});

it('keeps the clock when going to the picker and adding', async () => {
  await openPicker();
  expect(workout.datetime).toContain('T08:00');
  setClock('08:02');
  await tap('Pick alpha');
  await tap('Add exercises');
  expect(workout.workoutExercises).toHaveLength(1);
  expect(workout.datetime).toContain('T08:00');
  expect(timer()).toMatch(/2min/);
});

it('keeps the clock when the picker is cancelled', async () => {
  await openPicker();
  setClock('08:02');
  await tap('Cancel');
  expect(workout.datetime).toContain('T08:00');
  expect(timer()).toMatch(/2min/);
});

it('keeps the clock when leaving the picker with back', async () => {
  await openPicker();
  setClock('08:02');
  await back();
  expect(workout.datetime).toContain('T08:00');
  expect(timer()).toMatch(/2min/);
});

it('resets when cancelled after a visit to the picker', async () => {
  await openPicker();
  await back();
  await tap('Cancel');
  expect(workout.datetime).toBe('');
});

it('keeps a workout that has exercises', async () => {
  await openPicker();
  await tap('Pick alpha');
  await tap('Add exercises');
  await tap('Cancel');
  expect(workout.workoutExercises).toHaveLength(1);
  expect(workout.datetime).toContain('T08:00');
});

it('restarts the timer on a copy of the screen that was left underneath', async () => {
  await openPicker();
  await tap('Cancel'); // the picker replaces itself with a second workout screen
  await tap('Cancel');
  expect(workout.datetime).toBe('');

  setClock('18:00');
  await back();
  expect(workout.datetime).toContain('T18:00');
  expect(timer()).toMatch(/^(0hr )?(0min )?0s$/);
});

it('restarts the timer when back goes from one copy of an empty workout to the other', async () => {
  await openPicker();
  await tap('Cancel');
  setClock('08:30');
  await back();
  expect(workout.datetime).toContain('T08:30');
  expect(timer()).toMatch(/^(0hr )?(0min )?0s$/);
});
