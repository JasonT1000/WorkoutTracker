import { getNumberInputText } from '@/helperFiles/helperFunctions'
import { EXERCISESETTYPE, ExerciseSetTypes, EXERCISETYPE, ExerciseTypes, NewRoutineExerciseSet, NewRoutineExerciseSetKey, ROUTES } from '@/helperFiles/helperTypes'
import { router } from 'expo-router'
import React, { useState } from 'react'
import { StyleSheet, Text, TextInput, TouchableNativeFeedback, View } from 'react-native'
import { Float } from 'react-native/Libraries/Types/CodegenTypes'

type RoutineExerciseSetProps = {
    setIndex: number
    exerciseSet: NewRoutineExerciseSet
    routineExercisePositionIndex: number
    exerciseTypeId: number
    updateSet: (setIndex: number, field: keyof NewRoutineExerciseSet, value: number | Float) => void
    removeSet: (setIndex: number) => void
    // scrollToInput: (index: number) => void
}

export default function RoutineExerciseSet({ setIndex, exerciseSet, routineExercisePositionIndex, exerciseTypeId, updateSet, removeSet }: RoutineExerciseSetProps) {

    // How many TextInput components to make for each exercise type
    const inputCountMap: Record<string, {
        exerciseTypeKeys: (keyof NewRoutineExerciseSet)[]
    }> = {
        [EXERCISETYPE.BODYWEIGHT]: { exerciseTypeKeys: [NewRoutineExerciseSetKey.REPS] },
        [EXERCISETYPE.WEIGHT]: { exerciseTypeKeys: [NewRoutineExerciseSetKey.WEIGHT, NewRoutineExerciseSetKey.REPS] },
        [EXERCISETYPE.CARDIO]: { exerciseTypeKeys: [NewRoutineExerciseSetKey.DISTANCE, NewRoutineExerciseSetKey.TIME] },
        [EXERCISETYPE.STRETCH]: { exerciseTypeKeys: [NewRoutineExerciseSetKey.TIME] },
    }

    const [routineExerciseSetElements] = useState(inputCountMap[ExerciseTypes[exerciseTypeId]])
    // Raw text as typed. The store has the numbers.
    const [typedText, setTypedText] = useState<Partial<Record<keyof NewRoutineExerciseSet, string>>>({})

    const onHandleChange = (key: keyof NewRoutineExerciseSet, text: string) => {
        setTypedText((prev) => ({ ...prev, [key]: text }))
        updateSet(setIndex, key, parseFloat(text))
    }

    const getSetType = () => {
        const exerciseSetTypeInfo = ExerciseSetTypes[exerciseSet.exerciseSetTypeId]

        switch (exerciseSetTypeInfo.type) {
            case EXERCISESETTYPE.NORMAL:
                return <Text style={[styles.shortCodeText, { color: exerciseSetTypeInfo.colorcode }]}>{setIndex + 1}</Text>
            default:
                return <Text style={[styles.shortCodeText, { color: exerciseSetTypeInfo.colorcode }]}>{exerciseSetTypeInfo.shortcode}</Text>
        }
    }

    return (
        <View style={styles.routineExerciseSetRowContainer}>

            <TouchableNativeFeedback
                onPress={() => router.navigate({
                    pathname: ROUTES.EXERCISESETMODAL,
                    params: { exercisePositionIndex: routineExercisePositionIndex, setIndex: setIndex, currentRoute: ROUTES.ROUTINE }
                })}
                background={TouchableNativeFeedback.Ripple('#2c2c2cff', false)}>
                <View>
                    {
                        getSetType()
                    }
                </View>
            </TouchableNativeFeedback>

            {
                Array.from(routineExerciseSetElements.exerciseTypeKeys).map((exerciseSetTypeKey, index) => (
                    <TextInput
                        key={exerciseSetTypeKey}
                        style={styles.routineExerciseSetDataText}
                        value={getNumberInputText(typedText[exerciseSetTypeKey], exerciseSet[exerciseSetTypeKey] as number | undefined)}
                        onChangeText={(text) => { onHandleChange(exerciseSetTypeKey, text) }}
                        placeholder='-'
                        placeholderTextColor={'#858585ff'}
                        keyboardType='number-pad'
                    />
                ))
            }
        </View>
    )
}

const styles = StyleSheet.create({
    routineExerciseSetRowContainer: {
        flex: 1,
        flexDirection: 'row',
        gap: 5,
    },

    shortCodeText: {
        fontSize: 18,
        width: 60,
        height: 40,
        textAlign: 'center',
        verticalAlign: 'middle',
        // borderWidth: 1,
        // borderColor: 'green'
    },
    routineExerciseSetDataText: {
        width: 80,
        height: 40,
        fontSize: 18,
        color: '#ffffffff',
        textAlign: 'center',
        verticalAlign: 'middle',
        // borderWidth: 1,
        // borderColor: 'purple',
        padding: 0,
        margin: 0,
    },
});