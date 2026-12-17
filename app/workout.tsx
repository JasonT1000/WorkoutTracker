import InfoContainer from '@/components/InfoContainer';
import OptionsHeader from '@/components/OptionsHeader';
import WorkoutExercise from '@/components/Workouts/WorkoutExercise';
import { saveWorkoutToDb } from '@/db/inserts';
import { getPreviousWorkoutSets } from '@/db/queries/workouts';
import { createClientKey, formatWorkoutSaveErrors, getExerciseSetTypeId, getWorkoutSaveErrors, getWorkoutSaveWarnings, isSetSaveable } from '@/helperFiles/helperFunctions';
import { Exercise, EXERCISESETTYPE, NewWorkoutExercise, ROUTES } from '@/helperFiles/helperTypes';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, Text, TouchableNativeFeedback, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DispatchContext, StateContext } from '../state/workout/workoutExerciseContext';

export default function Workout() {
  //search params
  const { newExercises, addedAt } = useLocalSearchParams()
  //context
  const state = useContext(StateContext)
  const dispatch = useContext(DispatchContext)
  //state
  const [weightVolume, setWeightVolume] = useState<number>(0)
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  //refs
  const flatListRef = useRef<FlatList>(null)
  const latestDurationRef = useRef<number>(0)
  const isDiscardingWorkoutRef = useRef(false)
  const isOpeningPickerRef = useRef(false)


  // Add newly added exercises to global workout state
  useEffect(() => {
    if (newExercises) {
      setNewExercises()
    }
  }, [newExercises, addedAt])

  // Changes whenever exercises are added, removed or replaced, but not when their values change
  const exerciseListKey = state.workoutExercises.map(exercise => exercise.clientKey).join()

  // Load "Previous" for the whole list, as an exercise's occurrence number depends on those above it
  useEffect(() => {
    let isStale = false

    const loadPreviousSets = async () => {
      const uses: Record<number, number> = {}

      try {
        const loaded = await Promise.all(state.workoutExercises.map(async ({ clientKey, exerciseId }) => {
          const occurrence = uses[exerciseId] = (uses[exerciseId] ?? 0) + 1

          return { clientKey, previousExerciseSets: await getPreviousWorkoutSets(exerciseId, occurrence) }
        }))

        if (!isStale) dispatch({ type: 'SET_PREVIOUSEXERCISESETS', payload: loaded })
      } catch (error) {
        console.warn('Failed to load previous sets', error)
      }
    }

    if (exerciseListKey) loadPreviousSets()

    return () => { isStale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exerciseListKey])

  const setNewExercises = () => {
    const parsedExercises = typeof newExercises === 'string'
      ? JSON.parse(newExercises) as Exercise[]
      : [];

    let exerciseStartingIndex = state.workoutExercises.length

    const formattedWorkoutExercises: NewWorkoutExercise[] = parsedExercises.map((exercise, index) => {
      const newWorkoutExercise = {
        clientKey: createClientKey(),
        positionIndex: exerciseStartingIndex,
        workoutId: -1,
        exerciseId: exercise.id,
        restTimer: 0,
        notes: "",
        workoutExerciseSets: [{
          clientKey: createClientKey(),
          workoutExerciseId: exercise.id,
          exerciseSetTypeId: getExerciseSetTypeId(EXERCISESETTYPE.NORMAL),
          reps: -1,
          isCompleted: false
        }],
        previousExerciseSets: [],
        exerciseInfo: {
          name: exercise.name,
          imageUrl: exercise.imageUrl,
          exerciseTypeId: exercise.exerciseTypeId
        }
      }
      exerciseStartingIndex++

      return newWorkoutExercise
    })

    dispatch({ type: 'ADD_NEWWORKOUTEXERCISES', payload: formattedWorkoutExercises })
  }

  // Change the currently expanded exercise
  const updateExpandedKey = (newKey: string | null) => {
    setExpandedKey(newKey)
  }

  // const scrollToInput = (yOffset: number) => {
  //   if (flatListRef) {
  //     // flatListRef.current?.scrollToIndex({ index: routineExercise.positionIndex, animated: true, viewOffset: -600 })
  //     flatListRef.current?.scrollToOffset({ offset: yOffset, animated: true })
  //   }
  // }

  const saveNewWorkout = () => {
    // Already saved or discarded. Save can still be tapped until the screen has gone.
    if (isDiscardingWorkoutRef.current) return

    const completed = getCompletedSetCount()
    const warnings = getWorkoutSaveWarnings(state.workoutExercises)
    const errors = getWorkoutSaveErrors(latestDurationRef.current, state.workoutExercises.length, completed)

    if (errors.length > 0) {
      Alert.alert('Whoopsie doodle', formatWorkoutSaveErrors(errors))
    }
    else if (warnings.length === 0) {
      saveWorkout()
    }
    else {
      Alert.alert('Save Workout', ['Are you sure you want to save this workout?', ...warnings].join('\n\n'), [
        {
          text: 'Save Workout', style: 'default', onPress: () => {
            saveWorkout()
          }
        },
        { text: 'Cancel', style: 'default' }
      ])
    }
  }

  const getCompletedSetCount = (): number => {
    let completed = 0

    for (const { exerciseInfo, workoutExerciseSets } of state.workoutExercises) {
      completed += workoutExerciseSets.filter(set => isSetSaveable(set, exerciseInfo.exerciseTypeId)).length
    }

    return completed
  }

  const saveWorkout = () => {
    // Again here, as a double tap can open two confirmations
    if (isDiscardingWorkoutRef.current) return

    try {
      saveWorkoutToDb({
        routineId: state.routineId,
        datetime: state.datetime,
        duration: latestDurationRef.current,
        notes: state.notes
      }, state.workoutExercises)
    } catch (error) {
      console.warn('Failed to save workout', error)
      Alert.alert('Something went wrong', 'Your workout could not be saved. Please try again.')
      return
    }

    dispatch({ type: 'RESET_NEWWORKOUT' })
    isDiscardingWorkoutRef.current = true
    router.dismissTo(ROUTES.HOME)
  }

  const removeExercise = (exerciseIndex: number, exerciseName: string) => {
    // remove exercise from global state
    Alert.alert('Remove Exercise', `Are you sure you want to remove exercise ${exerciseName}?`, [
      {
        text: 'Remove Exercise', style: 'cancel', onPress: () => {
          dispatch({
            type: 'REMOVE_NEWWORKOUTEXERCISE', payload: {
              exerciseIndex: exerciseIndex,
            }
          })
        }
      },
      { text: 'Cancel', style: 'default' }
    ])
  }

  const onHandleDiscardWorkout = () => {
    Alert.alert('', 'Are you sure you want to discard this workout?', [
      {
        text: 'Discard Workout', style: 'cancel', onPress: () => {
          // dispatch({ type: 'RESET_NEWWORKOUT' })
          isDiscardingWorkoutRef.current = true
          router.dismissTo(ROUTES.HOME)
        }
      },
      { text: 'Cancel', style: 'default' }
    ])
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView>
        <SafeAreaView style={styles.main}>
          <OptionsHeader title='New Workout' cancelButtonRoute={ROUTES.HOME} save={saveNewWorkout} />

          <View style={styles.body}>

            <InfoContainer isOpeningPickerRef={isOpeningPickerRef} isDiscardingWorkoutRef={isDiscardingWorkoutRef} latestDurationRef={latestDurationRef}/>

            <View style={{ flex: 1 }}>

              <View style={{ flexShrink: 1 }}>
                {/* <KeyboardAvoidingView behavior='position' enabled={true} style={{ flex: 1 }}> */}
                <FlatList
                  ref={flatListRef}
                  keyboardShouldPersistTaps='never'
                  data={state.workoutExercises}
                  keyExtractor={(item) => item.clientKey}
                  renderItem={({ item }) => <WorkoutExercise workoutExercise={item} flatListRef={flatListRef} expandedKey={expandedKey} updateExpandedKey={updateExpandedKey} removeExercise={removeExercise} />}
                />
                {/* </KeyboardAvoidingView> */}
              </View>

              <TouchableNativeFeedback
                onPress={() => {
                  isOpeningPickerRef.current = true
                  router.navigate({ pathname: ROUTES.EXERCISE, params: { returnRoute: ROUTES.WORKOUT } })
                }}
                background={TouchableNativeFeedback.Ripple('#2c2c2cff', false)}>
                <View style={styles.addExercisesButton}>
                  <Text style={styles.addExercisesButtonText}>Add exercises</Text>
                </View>
              </TouchableNativeFeedback>

              <TouchableNativeFeedback
                onPress={() => onHandleDiscardWorkout()}
                background={TouchableNativeFeedback.Ripple('#2c2c2cff', false)}>
                <View style={styles.discardWorkoutButton}>
                  <Text style={styles.discardWorkoutButtonText}>Discard Workout</Text>
                </View>
              </TouchableNativeFeedback>
            </View>

          </View>
        </SafeAreaView>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

export const styles = StyleSheet.create({
  main: {
    flexDirection: 'column',
    flex: 1,
  },
  body: {
    flex: 1,
    margin: 15,
  },

  addExercisesButton: {
    width: '100%',
    backgroundColor: '#0fb800ff',
    padding: 8,
    borderRadius: 10,
  },
  addExercisesButtonText: {
    fontSize: 18,
    textAlign: 'center',
    color: '#ffffffff'
  },
  discardWorkoutButton: {
    width: '100%',
    backgroundColor: '#272727ff',
    padding: 8,
    borderRadius: 10,
    marginTop: 15,
  },
  discardWorkoutButtonText: {
    fontSize: 18,
    textAlign: 'center',
    color: '#da423cff'
  },
});