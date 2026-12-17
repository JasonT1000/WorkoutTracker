import {
  ExerciseTypes,
  EXERCISESETTYPE,
  ExerciseSetTypes,
  EXERCISETYPE,
  ExerciseWeightOption,
  PROGRESSMETRIC,
  ProgressDisplay,
  RGB,
  WeeklyExerciseData,
} from "./helperTypes";

/**
 * Converts a UTC datetime string to a formatted New Zealand (NZ) local datetime string.
 *
 * @param utcDateTime - The UTC datetime string to convert (ISO 8601 format recommended).
 * @returns The formatted NZ local datetime string in 'dd/MM/yyyy, HH:mm' format.
 *
 * @example
 * ```typescript
 * const nzDateTime = convertUTCtoNZDateTime('2024-06-01T12:00:00Z');
 * // nzDateTime might be '02/06/2024, 00:00' depending on daylight saving
 * ```
 */
export const convertUTCtoNZDateTime = (utcDateTime: string): string => {
  console.log("UTC datetime BEFORE conversion to NZ datetime: ", utcDateTime);
  const date = new Date(utcDateTime);
  const options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Pacific/Auckland",
  };

  const formatted = new Intl.DateTimeFormat("en-NZ", options).format(date);

  console.log("UTC datetime AFTER conversion to NZ datetime: ", formatted);

  return formatted;
};

/**
 * Converts a New Zealand date string in the format "DD/MM/YY" to a UTC ISO string.
 *
 * @param nzDateTime - The date string in "DD/MM/YY" format, representing a date in New Zealand local time.
 * @returns The corresponding UTC date-time as an ISO string.
 *
 * @remarks
 * - Assumes the input year is in the 2000s (e.g., "18" becomes 2018).
 * - Assumes the time is midnight (00:00) in NZ local time.
 * - Adjusts for New Zealand Standard Time (UTC+12).
 * - Does not account for daylight saving time.
 *
 * @example
 * ```typescript
 * convertNZDateTimetoUTC("16/05/18"); // returns "2018-05-15T12:00:00.000Z"
 * ```
 */
export const convertNZDateTimetoUTC = (nzDateTime: string): string => {
  // nzDateTime = "16/05/18"
  console.log("NZ datetime BEFORE conversion to UTC datetime: ", nzDateTime);
  const [day, month, year] = nzDateTime.split("/").map(Number);

  // Create a Date object in NZ local time
  const localDate = new Date(Date.UTC(year + 2000, month - 1, day, 0, 0));

  // Adjust for NZST offset (UTC+12)
  const utcDate = new Date(localDate.getTime() - 12 * 60 * 60 * 1000);

  // "2018-05-15T12:00:00.000Z"
  console.log(
    "NZ datetime AFTER conversion to UTC datetime: ",
    utcDate.toISOString(),
  );

  return utcDate.toISOString();
};

/**
 * Converts a given string to title case, capitalizing the first letter of each word.
 *
 * @param str - The input string to be converted.
 * @returns The input string with the first letter of each word capitalized.
 */
export const toTitleCase = (str: string): string => {
  return str
    .split(" ")
    .map((word) =>
      word.length > 0 ? word[0].toUpperCase() + word.slice(1) : "",
    )
    .join(" ");
};

/**
 * Creates a comma-separated string from an array of items, converting each item's value to title case.
 *
 * @typeParam T - The type of the items in the array.
 * @param items - The array of items to process.
 * @param getValue - A function that extracts a string value from each item.
 * @returns A single string with each item's value in title case, separated by commas.
 */
export const createTitleCaseString = <T>(
  items: T[],
  getValue: (item: T) => string,
): string => {
  return items.map((item) => toTitleCase(getValue(item))).join(", ");
};

/**
 * Retrieves the numeric ID corresponding to a given exercise set type label.
 * Object.entries() gives you an array of [key, value] pairs.
 *
 * @param label - The label of the exercise set type to look up.
 * @returns The numeric ID of the exercise set type if found, otherwise `undefined`.
 */
export const getExerciseSetTypeId = (label: EXERCISESETTYPE): number => {
  const entry = Object.entries(ExerciseSetTypes).find(
    ([_, value]) => value.type === label,
  );
  return entry ? parseInt(entry[0]) : 1;
};

/**
 * Formats seconds as number into a string of format 00:00:00
 * @param seconds seconds to format into a string
 * @returns time formatted string
 * @exmple
 * ```ts
 * formatTime(120)
 * // Output: '00:02:00'
 * ```
 */
export const formatTime = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  // if only minutes and is 0 return 0min
  // if only seconds and is 0 return 0min
  // if only seconds return 59s
  // if hours return 1h
  // if all return 1h 1min 1s
  // if (seconds < 60) {
  //     return `${secs.toString()}s`
  // }
  // else if (seconds < 3600) {
  //     return `${mins.toString().padStart(2, '0')}: ${secs.toString()}s`;
  // }
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

/**
 * Takes in time as seconds and outputs a string in format
 * #hr #min #s
 * @param seconds
 * @returns Formatted string broken into readable time
 */
export const formatTimerTime = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (seconds < 60) {
    return `${secs.toString()}s`;
  } else if (seconds < 3600) {
    return `${mins.toString()}min ${secs.toString()}s`;
  }

  return `${hrs.toString()}hr ${mins.toString()}min ${secs.toString()}s`;
};

/**
 * Whole seconds between two millisecond timestamps. Never negative, so a clock that moved
 * backwards does not reduce the workout duration.
 * @param startMs earlier timestamp in ms (e.g. Date.now() when the app went to the background)
 * @param nowMs later timestamp in ms
 */
export const getElapsedSeconds = (startMs: number, nowMs: number): number => {
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
};

/**
 * Case-insensitive "name contains search term". Leading/trailing spaces in the term are ignored,
 * and an empty term matches everything.
 */
export const matchesSearch = (name: string, searchTerm: string): boolean => {
  return name.toLowerCase().includes(searchTerm.trim().toLowerCase());
};

export const MIN_WORKOUT_SECONDS = 5;

/**
 * Reasons a workout cannot be saved yet. An empty array means it can be saved.
 * @param durationSeconds current workout duration
 * @param exerciseCount number of exercises in the workout
 * @param completedSets number of sets marked completed
 */
export const getWorkoutSaveErrors = (durationSeconds: number, exerciseCount: number, completedSets: number): string[] => {
  const errors: string[] = [];

  if (durationSeconds < MIN_WORKOUT_SECONDS) {
    errors.push(`minimum workout time is ${MIN_WORKOUT_SECONDS} seconds`);
  }
  if (exerciseCount < 1) {
    errors.push('your workout needs some exercises');
  }
  if (completedSets < 1) {
    errors.push('you have no completed sets');
  }

  return errors;
};

let nextClientKey = 0;

/** Creates an in-memory id for an exercise or set, to use as its React key. */
export const createClientKey = (): string => `${Date.now()}-${nextClientKey++}`;

type SetValues = { reps: number; weight?: number; distance?: number; time?: number };

/**
 * Whether a set has the values its exercise type needs to be ticked and saved.
 * Bodyweight and weight need reps. Cardio and stretch ignore reps, as they are always stored with 1.
 */
export const hasRequiredSetValues = ({ reps, distance = 0, time = 0 }: SetValues, exerciseTypeId: number): boolean => {
  switch (ExerciseTypes[exerciseTypeId]) {
    case EXERCISETYPE.CARDIO:
      return distance > 0 || time > 0;
    case EXERCISETYPE.STRETCH:
      return time > 0;
    default:
      return reps > 0;
  }
};

/** Only ticked sets that have the values they need are saved. */
export const isSetSaveable = (set: SetValues & { isCompleted: boolean }, exerciseTypeId: number): boolean =>
  set.isCompleted && hasRequiredSetValues(set, exerciseTypeId);

type ExerciseToSave = {
  notes: string;
  routineNotes?: string;
  exerciseInfo: { name: string; exerciseTypeId: number };
  workoutExerciseSets: (SetValues & { isCompleted: boolean })[];
};

/** Gets what saving the workout would leave out, as messages for the user to confirm. */
export const getWorkoutSaveWarnings = (exercises: ExerciseToSave[]): string[] => {
  let hasUntickedSets = false;
  const missingValues = new Set<string>();
  const droppedNotes = new Set<string>();

  for (const { notes, routineNotes = "", exerciseInfo, workoutExerciseSets } of exercises) {
    const name = toTitleCase(exerciseInfo.name);
    let isSkipped = true;

    for (const set of workoutExerciseSets) {
      if (!set.isCompleted) hasUntickedSets = true;
      else if (isSetSaveable(set, exerciseInfo.exerciseTypeId)) isSkipped = false;
      else missingValues.add(name);
    }

    // A note copied from the routine is still in the routine, so only warn about what was typed
    const note = notes.trim();
    if (isSkipped && note !== "" && note !== routineNotes.trim()) droppedNotes.add(name);
  }

  const warnings: string[] = [];

  if (hasUntickedSets) {
    warnings.push("There are some sets that are not completed yet. Incomplete sets will not be saved.");
  }
  if (missingValues.size > 0) {
    warnings.push(`Ticked sets with missing values will not be saved: ${[...missingValues].join(", ")}.`);
  }
  if (droppedNotes.size > 0) {
    warnings.push(`Notes on skipped exercises will be lost: ${[...droppedNotes].join(", ")}. Cancel if you want to keep them.`);
  }

  return warnings;
};

/**
 * Gets the text for a number input whose value is written to the store on every key.
 * The typed text is kept while it means the same number as the store, so "22." and "7.0" aren't
 * reformatted mid-typing. Otherwise the store wins, e.g. after tapping Previous.
 *
 * @param typedText - What was last typed into the input, if anything.
 * @param value - The value in the store. Negative, NaN and undefined all mean empty.
 */
export const getNumberInputText = (typedText: string | undefined, value: number | undefined): string => {
  const storedText = value !== undefined && value >= 0 ? value.toString() : '';

  if (typedText === undefined) return storedText;

  const typed = parseFloat(typedText);
  const typedAsStored = typed >= 0 ? typed.toString() : '';

  return typedAsStored === storedText ? typedText : storedText;
};

/** Joins save errors into one sentence, e.g. "Minimum workout time is 5 seconds and you have no completed sets". */
export const formatWorkoutSaveErrors = (errors: string[]): string => {
  const sentence = errors.join(' and ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
};

/**
 * Scales muscle intensities to 0–1 against a fixed reference, so the heatmap fades as training gets older
 * instead of always showing the most worked muscle at full intensity. Values above the reference are capped at 1.
 *
 * @param areas - Body areas with their total muscle intensity.
 * @param fullIntensity - The muscle intensity that counts as fully worked (1).
 */
export const normalizeIntensity = (
  areas: WeeklyExerciseData[],
  fullIntensity: number = HEATMAP_FULL_INTENSITY,
): WeeklyExerciseData[] => {
  return areas.map((a) => ({
    ...a,
    muscleIntensity: fullIntensity <= 0 ? 0 : Math.min(1, a.muscleIntensity / fullIntensity),
  }));
};

export const lerp = (a: number, b: number, t: number): number => {
  return a + (b - a) * t;
};

export const intensityToColor = (t: number): RGB => {
  // Blue → Purple → Red
  if (t < 0.5) {
    // Blue → Purple
    const ratio = t / 0.5;
    return {
      r: lerp(0, 128, ratio),
      g: lerp(0, 0, ratio),
      b: lerp(255, 255, ratio),
    };
  } else {
    // Purple → Red
    const ratio = (t - 0.5) / 0.5;
    return {
      r: lerp(128, 255, ratio),
      g: lerp(0, 0, ratio),
      b: lerp(255, 0, ratio),
    };
  }
};

export const intensityToRed = (t: number): RGB => {
  // Clamp t between 0–1 just in case
  const clamped = Math.max(0, Math.min(1, t));

  const lightRed: RGB = { r: 255, g: 180, b: 180 };
  const darkRed: RGB = { r: 180, g: 0, b: 0 };

  return {
    r: lerp(lightRed.r, darkRed.r, clamped),
    g: lerp(lightRed.g, darkRed.g, clamped),
    b: lerp(lightRed.b, darkRed.b, clamped),
  };
};

export const rgbToCss = ({ r, g, b }: RGB): string => {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
};

export const computeHeatmapColors = (
  areas: WeeklyExerciseData[],
  fullIntensity: number = HEATMAP_FULL_INTENSITY,
) => {
  // areas has one entry per exercise per body area, so total them per body area first
  const totals = new Map<string, number>();
  for (const a of areas) {
    totals.set(a.bodyArea, (totals.get(a.bodyArea) ?? 0) + a.muscleIntensity);
  }
  const summed: WeeklyExerciseData[] = [...totals].map(([bodyArea, muscleIntensity]) => ({
    exerciseId: 0,
    bodyArea,
    muscleIntensity,
  }));

  const normalized = normalizeIntensity(summed, fullIntensity);

  return normalized.map((a) => ({
    bodyArea: a.bodyArea,
    intensity: a.muscleIntensity,
    color: rgbToCss(intensityToRed(a.muscleIntensity)),
  }));
};

/**
 * Gets the progress metrics that make sense for an exercise type. The first entry is the default.
 *
 * @param exerciseType - The exercise type name, e.g. 'bodyweight' or 'weight'.
 * @returns The available progress metrics, or an empty array if none apply.
 */
export const getProgressMetrics = (exerciseType: string): PROGRESSMETRIC[] => {
  switch (exerciseType) {
    case EXERCISETYPE.WEIGHT:
      return [
        PROGRESSMETRIC.WEIGHT,
        PROGRESSMETRIC.REPS,
        PROGRESSMETRIC.REPSATWEIGHT,
      ];
    case EXERCISETYPE.BODYWEIGHT:
      return [PROGRESSMETRIC.REPS];
    case EXERCISETYPE.CARDIO:
      return [PROGRESSMETRIC.DISTANCE, PROGRESSMETRIC.TIME];
    case EXERCISETYPE.STRETCH:
      return [PROGRESSMETRIC.TIME];
    default:
      return [];
  }
};

/**
 * Picks the default weight for the "reps at weight" view: the weight used on the most days,
 * preferring the heavier weight when tied.
 *
 * @param options - The weights used for an exercise, ordered by weight ascending.
 * @returns The default weight, or `undefined` if there are no options.
 */
export const getDefaultProgressWeight = (
  options: ExerciseWeightOption[],
): number | undefined => {
  let best: ExerciseWeightOption | undefined;
  for (const option of options) {
    if (!best || option.sessionCount >= best.sessionCount) best = option;
  }
  return best?.weight;
};

/**
 * Computes evenly spaced y-axis ticks for a chart, with every tick a multiple of `unit`.
 * Adds roughly 15% padding below the smallest value and above the largest value.
 *
 * @param values - The values to plot. Must not be empty.
 * @param unit - Every tick is a multiple of this (e.g. 1 for reps, 2.5 for kg).
 * @param tickCount - The number of ticks to return.
 * @returns The axis minimum and maximum, and the tick values from highest to lowest.
 */
export const computeAxisTicks = (
  values: number[],
  unit: number,
  tickCount = 5,
): { min: number; max: number; ticks: number[] } => {
  const minRaw = Math.min(...values);
  const maxRaw = Math.max(...values);
  const min = Math.max(0, Math.floor((minRaw * 0.85) / unit) * unit);
  const target = Math.max(maxRaw * 1.15, min + unit);
  const tickStep =
    Math.max(1, Math.ceil((target - min) / (tickCount - 1) / unit)) * unit;
  const max = min + tickStep * (tickCount - 1);
  const ticks = Array.from(
    { length: tickCount },
    (_, index) => max - index * tickStep,
  );
  return { min, max, ticks };
};

/**
 * Formats a number for display, dropping trailing zeros (e.g. 20, 22.5, 5.25).
 *
 * @param value - The number to format.
 * @param decimals - The maximum number of decimal places to show.
 */
export const formatProgressValue = (value: number, decimals = 1): string =>
  `${Number(value.toFixed(decimals))}`;

/**
 * Gets how a progress metric is drawn on the chart's y-axis.
 * Time is plotted in seconds when every value is under two minutes, otherwise in minutes.
 *
 * @param metric - The metric being plotted.
 * @param values - The raw values being plotted (kg, reps, km or seconds).
 */
export const getProgressDisplay = (
  metric: PROGRESSMETRIC,
  values: number[],
): ProgressDisplay => {
  switch (metric) {
    case PROGRESSMETRIC.WEIGHT:
      return { axisLabel: "Weight (kg)", tickUnit: 2.5, scale: 1 };
    case PROGRESSMETRIC.DISTANCE:
      return { axisLabel: "Distance (km)", tickUnit: 0.5, scale: 1 };
    case PROGRESSMETRIC.TIME:
      return values.length && Math.max(...values) < 120
        ? { axisLabel: "Time (s)", tickUnit: 5, scale: 1 }
        : { axisLabel: "Time (min)", tickUnit: 1, scale: 60 };
    default:
      return { axisLabel: "Reps", tickUnit: 1, scale: 1 };
  }
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** How many calendar days (including today) the body heatmap and day pills cover. */
export const HEATMAP_WINDOW_DAYS = 7;

/** Every this many days, a set counts half as much towards the body heatmap. */
export const HEATMAP_HALF_LIFE_DAYS = 2;

/**
 * The muscle intensity shown as full red on the body heatmap: 3 x 10 reps done today
 * on a muscle rated 5 for that exercise (5 x 30 = 150). Anything above it is capped at full red.
 */
export const HEATMAP_FULL_INTENSITY = 150;

/**
 * How much a set done at `datetime` still counts, halving every `halfLifeDays`.
 *
 * @example
 * ```typescript
 * getRecencyWeight(twoDaysAgo); // 0.5
 * getRecencyWeight(fourDaysAgo); // 0.25
 * ```
 */
export const getRecencyWeight = (
  datetime: string,
  now: Date = new Date(),
  halfLifeDays: number = HEATMAP_HALF_LIFE_DAYS,
): number => {
  const daysAgo = Math.max(0, (now.getTime() - new Date(datetime).getTime()) / MS_PER_DAY);
  return Math.pow(0.5, daysAgo / halfLifeDays);
};

/**
 * Scales each exercise's body areas by the recency weighted volume (reps x recency weight) of its sets.
 *
 * @param sets - Sets in the heatmap window, with the datetime of the workout they belong to.
 * @param bodyAreas - Body areas (with base muscle intensity) of the exercises in `sets`.
 * @returns One entry per exercise per body area, with muscleIntensity scaled by that exercise's volume.
 */
export const computeRecencyWeightedBodyAreas = (
  sets: { exerciseId: number; reps: number; datetime: string }[],
  bodyAreas: WeeklyExerciseData[],
  now: Date = new Date(),
  halfLifeDays: number = HEATMAP_HALF_LIFE_DAYS,
): WeeklyExerciseData[] => {
  const exerciseVolume = new Map<number, number>();
  for (const set of sets) {
    // cardio and timed holds are logged as 1 rep, so every set counts at least once
    const volume = Math.max(set.reps, 1) * getRecencyWeight(set.datetime, now, halfLifeDays);
    exerciseVolume.set(set.exerciseId, (exerciseVolume.get(set.exerciseId) ?? 0) + volume);
  }

  return bodyAreas
    .filter((area) => exerciseVolume.has(area.exerciseId))
    .map((area) => ({
      ...area,
      muscleIntensity: area.muscleIntensity * exerciseVolume.get(area.exerciseId)!,
    }));
};

export type StatisticsDay = {
  /** Local calendar date, "YYYY-MM-DD". */
  key: string;
  /** Single letter day name, e.g. "M". */
  letter: string;
  /** Day of the month, e.g. 8. */
  dayOfMonth: number;
};

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"]; // indexed by Date.getDay(), Sunday = 0

/**
 * Gets the device's local calendar date of a date as "YYYY-MM-DD".
 */
export const toLocalDateKey = (date: Date): string => {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, "0");
  const d = date.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/**
 * Gets the last `count` local calendar days, oldest first and ending with today.
 */
export const getLastDays = (
  now: Date = new Date(),
  count: number = HEATMAP_WINDOW_DAYS,
): StatisticsDay[] => {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - i));
    return {
      key: toLocalDateKey(day),
      letter: DAY_LETTERS[day.getDay()],
      dayOfMonth: day.getDate(),
    };
  });
};

/**
 * Gets the start (local midnight) of the oldest of the last `count` days as a UTC ISO string,
 * for querying the UTC datetimes stored for workouts.
 */
export const getLastDaysStartUTC = (
  now: Date = new Date(),
  count: number = HEATMAP_WINDOW_DAYS,
): string => {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1)).toISOString();
};
