import { Stack } from "expo-router";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "expo-router/react-navigation";
import { ActivityIndicator, useColorScheme } from "react-native";

import { addData } from "@/db/addData";
import { db } from "@/db/dbConnection";
import migrations from "@/drizzle/migrations";
import { DATABASE_NAME } from "@/helperFiles/constants";
import { convertNZDateTimetoUTC } from "@/helperFiles/helperFunctions";
import { WorkoutExerciseProvider } from "@/state/workout/workoutExerciseContext";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import { SQLiteDatabase, SQLiteProvider } from "expo-sqlite";
import { Suspense, useEffect } from "react";
import { RoutineExerciseProvider } from "../state/routine/routineExerciseContext";

// export const DATABASE_NAME = 'db';

// Must be a stable reference: SQLiteProvider closes and reopens the database whenever onInit changes.
const enableForeignKeys = async (sqliteDb: SQLiteDatabase) => {
  await sqliteDb.execAsync("PRAGMA foreign_keys = ON;");
};

export default function RootLayout() {
  // const expoDb = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });
  // const db = drizzle(expoDb);
  const { success, error } = useMigrations(db, migrations);

  const colorScheme = useColorScheme();

  useEffect(() => {
    if (!success) {
      console.log("migration in progress");
      return;
    }

    const loadData = async () => {
      await addData(db)
      // await addPersonalWorkouts(db)
    }

    const load = async () => {
      // let currentDatetime = new Date().toISOString()
      // await db.insert(measurements).values([
      //   { datetime: currentDatetime, bodyweight: 59.50 },
      // ])

      // convert old record dates to UTC

      convertNZDateTimetoUTC("16/05/18");
    };

    // load()
    loadData()
  }, [success]);

  return (
    <Suspense fallback={<ActivityIndicator size="large" />}>
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={enableForeignKeys}
      >
        <ThemeProvider
          value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
        >
          <WorkoutExerciseProvider>
            <RoutineExerciseProvider>
              <Stack>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="workout" options={{ headerShown: false }} />
                <Stack.Screen name="routine" options={{ headerShown: false }} />
                <Stack.Screen
                  name="exercises"
                  options={{ headerShown: false }}
                />
                <Stack.Screen
                  name="cardioPrograms"
                  options={{ headerShown: false }}
                />
                <Stack.Screen
                  name="exercise-progress"
                  options={{ title: "Exercise Progress" }}
                />
                <Stack.Screen
                  name="exerciseSetModal"
                  options={{
                    headerShown: false,
                    presentation: "containedTransparentModal",
                  }}
                />
                <Stack.Screen
                  name="cardioProgramModal"
                  options={{
                    headerShown: false,
                    presentation: "containedTransparentModal",
                  }}
                />
              </Stack>
            </RoutineExerciseProvider>
          </WorkoutExerciseProvider>
        </ThemeProvider>
      </SQLiteProvider>
    </Suspense>
  );
}
