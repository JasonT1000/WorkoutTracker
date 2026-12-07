import ExercisePickerSheet from "@/components/Statistics/ExercisePickerSheet";
import ProgressChart, { CHART_HEIGHT } from "@/components/Statistics/ProgressChart";
import {
  getExerciseProgressSeries,
  getExerciseWeightOptions,
  getProgressExerciseOptions,
} from "@/db/queries/workouts";
import {
  formatProgressValue,
  formatTimerTime,
  getDefaultProgressWeight,
  getProgressMetrics,
  toTitleCase,
} from "@/helperFiles/helperFunctions";
import {
  ExerciseProgressPoint,
  ExerciseWeightOption,
  PROGRESSMETRIC,
  ProgressExerciseOption,
  REPAGGREGATION,
} from "@/helperFiles/helperTypes";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

const METRIC_LABELS: Record<PROGRESSMETRIC, string> = {
  [PROGRESSMETRIC.WEIGHT]: "Weight",
  [PROGRESSMETRIC.REPS]: "Reps",
  [PROGRESSMETRIC.REPSATWEIGHT]: "Reps @ weight",
  [PROGRESSMETRIC.DISTANCE]: "Distance",
  [PROGRESSMETRIC.TIME]: "Time",
};

/** Lower-case name of what each metric measures, used in subtitles and empty states. */
const METRIC_NOUNS: Record<PROGRESSMETRIC, string> = {
  [PROGRESSMETRIC.WEIGHT]: "weight",
  [PROGRESSMETRIC.REPS]: "reps",
  [PROGRESSMETRIC.REPSATWEIGHT]: "reps",
  [PROGRESSMETRIC.DISTANCE]: "distance",
  [PROGRESSMETRIC.TIME]: "time",
};

const formatMetricValue = (metric: PROGRESSMETRIC, value: number): string => {
  switch (metric) {
    case PROGRESSMETRIC.WEIGHT:
      return `${formatProgressValue(value)} kg`;
    case PROGRESSMETRIC.DISTANCE:
      return `${formatProgressValue(value, 2)} km`;
    case PROGRESSMETRIC.TIME:
      return formatTimerTime(Math.round(value));
    default:
      return `${value} reps`;
  }
};

const formatDayCount = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

export default function ExerciseProgressScreen() {
  const [exerciseOptions, setExerciseOptions] = useState<ProgressExerciseOption[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [chosenMetric, setChosenMetric] = useState<PROGRESSMETRIC>(PROGRESSMETRIC.WEIGHT);
  const [aggregation, setAggregation] = useState<REPAGGREGATION>(REPAGGREGATION.MAX);
  const [chosenWeight, setChosenWeight] = useState<number | null>(null);
  const [weightMenuOpen, setWeightMenuOpen] = useState(false);
  const [weightOptions, setWeightOptions] = useState<{
    exerciseId: number;
    options: ExerciseWeightOption[];
  } | null>(null);
  const [series, setSeries] = useState<{ key: string; points: ExerciseProgressPoint[] } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadExercises = async () => {
      const options = await getProgressExerciseOptions();
      setExerciseOptions(options);
      if (options.length > 0) {
        setSelectedExerciseId(options[0].id);
      }
      setLoading(false);
    };

    loadExercises();
  }, []);

  const selectExercise = (exerciseId: number) => {
    setSelectedExerciseId(exerciseId);
    setChosenWeight(null);
    setWeightMenuOpen(false);
    setPickerVisible(false);
  };

  const selectMetric = (value: PROGRESSMETRIC) => {
    setChosenMetric(value);
    setWeightMenuOpen(false);
  };

  const selectedExercise = exerciseOptions.find(
    (exerciseItem) => exerciseItem.id === selectedExerciseId,
  );

  // Keep the user's chosen metric when the exercise supports it, otherwise fall back to its default.
  const availableMetrics = getProgressMetrics(selectedExercise?.exerciseType ?? "");
  const metric: PROGRESSMETRIC | undefined = availableMetrics.includes(chosenMetric)
    ? chosenMetric
    : availableMetrics[0];
  const showAggregation = metric !== undefined && metric !== PROGRESSMETRIC.WEIGHT;
  const isRepsAtWeight = metric === PROGRESSMETRIC.REPSATWEIGHT;

  useEffect(() => {
    if (selectedExerciseId === null || metric !== PROGRESSMETRIC.REPSATWEIGHT) return;
    if (weightOptions?.exerciseId === selectedExerciseId) return;

    let cancelled = false;
    getExerciseWeightOptions(selectedExerciseId).then((options) => {
      if (!cancelled) setWeightOptions({ exerciseId: selectedExerciseId, options });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedExerciseId, metric, weightOptions?.exerciseId]);

  const currentWeightOptions =
    weightOptions?.exerciseId === selectedExerciseId ? weightOptions.options : null;
  const selectedWeight =
    currentWeightOptions === null
      ? undefined
      : currentWeightOptions.some((option) => option.weight === chosenWeight)
        ? (chosenWeight as number)
        : getDefaultProgressWeight(currentWeightOptions);

  const waitingForWeights = isRepsAtWeight && currentWeightOptions === null;
  const seriesKey = `${selectedExerciseId}|${metric}|${aggregation}|${selectedWeight}`;

  useEffect(() => {
    if (selectedExerciseId === null || waitingForWeights || metric === undefined) return;

    let cancelled = false;
    getExerciseProgressSeries(selectedExerciseId, metric, aggregation, selectedWeight).then(
      (points) => {
        if (!cancelled) setSeries({ key: seriesKey, points });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [seriesKey, selectedExerciseId, metric, aggregation, selectedWeight, waitingForWeights]);

  // null while the series for the current selection is still loading.
  const data: ExerciseProgressPoint[] | null =
    metric === undefined ? [] : series?.key === seriesKey ? series.points : null;

  const selectedExerciseName = toTitleCase(selectedExercise?.name ?? "Exercise");
  const metricNoun = metric === undefined ? "" : METRIC_NOUNS[metric];
  const weightSuffix =
    isRepsAtWeight && selectedWeight !== undefined
      ? ` at ${formatProgressValue(selectedWeight)} kg`
      : "";
  const chartSubtitle =
    metric === PROGRESSMETRIC.WEIGHT
      ? "Max weight per day"
      : `${aggregation === REPAGGREGATION.MAX ? "Best set" : "Total"} ${metricNoun} per day${weightSuffix}`;

  const emptyStateText =
    isRepsAtWeight && currentWeightOptions?.length === 0
      ? `No weighted sets logged for ${selectedExerciseName}.`
      : `No logged ${metricNoun} data found for ${selectedExerciseName}${weightSuffix}.`;

  const aggregationToggle = showAggregation ? (
    <View style={styles.pillToggle}>
      {[
        { value: REPAGGREGATION.MAX, label: "Best set" },
        { value: REPAGGREGATION.SUM, label: "Total" },
      ].map((option) => {
        const isSelected = option.value === aggregation;
        return (
          <Pressable
            key={option.value}
            onPress={() => setAggregation(option.value)}
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            style={[styles.pill, isSelected && styles.pillSelected]}
          >
            <Text style={isSelected ? styles.pillTextSelected : styles.pillText}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  ) : null;

  const renderChartArea = () => {
    if (data === null) {
      return (
        <View style={styles.chartPlaceholder}>
          <ActivityIndicator size="large" color="#2ca0ffff" />
        </View>
      );
    }

    if (!data.length || metric === undefined) {
      return (
        <View style={styles.chartPlaceholder}>
          <Text style={styles.emptyStateText}>{emptyStateText}</Text>
        </View>
      );
    }

    return (
      <>
        <ProgressChart points={data} metric={metric} />
        <View style={styles.latestRow}>
          <Text style={styles.latestLabel}>Latest</Text>
          <Text style={styles.latestValue}>
            {formatMetricValue(metric, data[data.length - 1].value)}
          </Text>
        </View>
      </>
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color="#2ca0ffff" />
      </View>
    );
  }

  if (!exerciseOptions.length) {
    return (
      <View style={[styles.container, styles.centered]}>
        <Text style={styles.emptyStateText}>Log a workout to see your exercise progress.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => setPickerVisible(true)}
        android_ripple={{ color: "#2c2c2c" }}
        accessibilityRole="button"
        accessibilityLabel={`Exercise: ${selectedExerciseName}. Tap to change.`}
        style={styles.selector}
      >
        <View style={styles.selectorText}>
          <Text style={styles.selectorLabel}>EXERCISE</Text>
          <Text style={styles.selectorName} numberOfLines={1}>
            {selectedExerciseName}
          </Text>
        </View>
        {selectedExercise ? (
          <Text style={styles.typeBadge}>{toTitleCase(selectedExercise.exerciseType)}</Text>
        ) : null}
        <Ionicons name="chevron-down" size={20} color="#bdbdbd" />
      </Pressable>

      <View style={styles.card}>
        {availableMetrics.length > 1 && metric !== undefined ? (
          <View style={styles.tabs}>
            {availableMetrics.map((value) => {
              const isSelected = value === metric;
              return (
                <Pressable
                  key={value}
                  onPress={() => selectMetric(value)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.tab, isSelected && styles.tabSelected]}
                >
                  <Text style={isSelected ? styles.tabTextSelected : styles.tabText}>
                    {METRIC_LABELS[value]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={styles.cardBody}>
          {isRepsAtWeight && currentWeightOptions?.length && selectedWeight !== undefined ? (
            <>
              <View style={styles.controlRow}>
                <Pressable
                  onPress={() => setWeightMenuOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: weightMenuOpen }}
                  accessibilityLabel={`Weight: ${formatProgressValue(selectedWeight)} kg. Tap to change.`}
                  style={[styles.weightDropdown, weightMenuOpen && styles.weightDropdownOpen]}
                >
                  <Text style={styles.weightDropdownPrefix}>At</Text>
                  <Text style={styles.weightDropdownValue}>
                    {formatProgressValue(selectedWeight)} kg
                  </Text>
                  <Ionicons
                    name={weightMenuOpen ? "chevron-up" : "chevron-down"}
                    size={16}
                    color="#bdbdbd"
                  />
                </Pressable>
                {aggregationToggle}
              </View>
              <Text style={styles.cardSubtitle}>{chartSubtitle}</Text>
            </>
          ) : (
            <View style={styles.controlRow}>
              <Text style={[styles.cardSubtitle, styles.flexShrink]}>{chartSubtitle}</Text>
              {aggregationToggle}
            </View>
          )}

          {renderChartArea()}

          {isRepsAtWeight && weightMenuOpen && currentWeightOptions?.length ? (
            <View style={styles.weightMenu}>
              {currentWeightOptions.map((option) => {
                const isSelected = option.weight === selectedWeight;
                return (
                  <Pressable
                    key={option.weight}
                    onPress={() => {
                      setChosenWeight(option.weight);
                      setWeightMenuOpen(false);
                    }}
                    android_ripple={{ color: "#2c2c2c" }}
                    style={[styles.weightMenuItem, isSelected && styles.weightMenuItemSelected]}
                  >
                    <Text style={isSelected ? styles.weightMenuTextSelected : styles.weightMenuText}>
                      {formatProgressValue(option.weight)} kg
                    </Text>
                    <Text style={isSelected ? styles.weightMenuCountSelected : styles.weightMenuCount}>
                      {formatDayCount(option.sessionCount)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>

      <ExercisePickerSheet
        visible={pickerVisible}
        options={exerciseOptions}
        selectedExerciseId={selectedExerciseId}
        onSelect={selectExercise}
        onClose={() => setPickerVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101010",
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  selector: {
    minHeight: 64,
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    overflow: "hidden",
  },
  selectorText: {
    flex: 1,
    gap: 2,
  },
  selectorLabel: {
    color: "#9a9a9a",
    fontSize: 11,
    letterSpacing: 0.6,
  },
  selectorName: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "600",
  },
  typeBadge: {
    color: "#bdbdbd",
    fontSize: 12,
    backgroundColor: "#2a2a2a",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  card: {
    backgroundColor: "#171717",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#2d2d2d",
  },
  tabs: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#2d2d2d",
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    marginBottom: -1,
  },
  tabSelected: {
    borderBottomColor: "#2ca0ffff",
  },
  tabText: {
    color: "#bdbdbd",
    fontSize: 14,
  },
  tabTextSelected: {
    color: "#2ca0ffff",
    fontSize: 14,
    fontWeight: "600",
  },
  cardBody: {
    padding: 16,
    gap: 12,
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  flexShrink: {
    flexShrink: 1,
  },
  cardSubtitle: {
    color: "#bdbdbd",
    fontSize: 13,
    letterSpacing: 0.2,
  },
  pillToggle: {
    flexDirection: "row",
    backgroundColor: "#101010",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 999,
    padding: 3,
  },
  pill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 999,
    justifyContent: "center",
  },
  pillSelected: {
    backgroundColor: "#2ca0ffff",
  },
  pillText: {
    color: "#ffffff",
    fontSize: 12,
  },
  pillTextSelected: {
    color: "#0d0d0d",
    fontSize: 12,
    fontWeight: "600",
  },
  weightDropdown: {
    height: 38,
    paddingLeft: 12,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 10,
    backgroundColor: "#1d1d1d",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  weightDropdownOpen: {
    borderColor: "#2ca0ffff",
  },
  weightDropdownPrefix: {
    color: "#bdbdbd",
    fontSize: 13,
  },
  weightDropdownValue: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  weightMenu: {
    position: "absolute",
    top: 60,
    left: 16,
    width: 190,
    paddingVertical: 6,
    backgroundColor: "#222222",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 12,
    overflow: "hidden",
    zIndex: 10,
    elevation: 8,
  },
  weightMenuItem: {
    height: 44,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  weightMenuItemSelected: {
    backgroundColor: "#1f2a33",
  },
  weightMenuText: {
    color: "#ffffff",
    fontSize: 14,
  },
  weightMenuTextSelected: {
    color: "#2ca0ffff",
    fontSize: 14,
    fontWeight: "600",
  },
  weightMenuCount: {
    color: "#9a9a9a",
    fontSize: 12,
  },
  weightMenuCountSelected: {
    color: "#9ccfff",
    fontSize: 12,
  },
  chartPlaceholder: {
    height: CHART_HEIGHT,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  emptyStateText: {
    color: "#ffffff",
    fontSize: 16,
    textAlign: "center",
  },
  latestRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderTopWidth: 1,
    borderTopColor: "#2d2d2d",
    paddingTop: 12,
  },
  latestLabel: {
    color: "#bdbdbd",
    fontSize: 13,
  },
  latestValue: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
});
