import {
  getExerciseProgressSeries,
  getExerciseWeightOptions,
  getProgressExerciseOptions,
} from "@/db/queries/workouts";
import {
  computeAxisTicks,
  formatProgressValue,
  formatTimerTime,
  getDefaultProgressWeight,
  getProgressDisplay,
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
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";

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

const CHART_WIDTH = 320;
const CHART_HEIGHT = 220;
const LEFT_PADDING = 62;
const RIGHT_PADDING = 18;
const TOP_PADDING = 18;
const BOTTOM_PADDING = 30;

type SegmentedControlProps<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  return (
    <View style={styles.segmentedControl}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.segment, isSelected && styles.segmentSelected]}
          >
            <Text style={isSelected ? styles.segmentTextSelected : styles.segmentText}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function ExerciseProgressScreen() {
  const [exerciseOptions, setExerciseOptions] = useState<ProgressExerciseOption[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(null);
  const [searchText, setSearchText] = useState("");
  const [chosenMetric, setChosenMetric] = useState<PROGRESSMETRIC>(PROGRESSMETRIC.WEIGHT);
  const [aggregation, setAggregation] = useState<REPAGGREGATION>(REPAGGREGATION.MAX);
  const [chosenWeight, setChosenWeight] = useState<number | null>(null);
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
  const isRepsMetric = metric === PROGRESSMETRIC.REPS || metric === PROGRESSMETRIC.REPSATWEIGHT;
  const aggregationOptions = [
    { value: REPAGGREGATION.MAX, label: "Best set" },
    { value: REPAGGREGATION.SUM, label: isRepsMetric ? "Total reps" : "Total" },
  ];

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

  const waitingForWeights = metric === PROGRESSMETRIC.REPSATWEIGHT && currentWeightOptions === null;
  const seriesKey = `${selectedExerciseId}|${metric}|${aggregation}|${selectedWeight}`;

  useEffect(() => {
    if (selectedExerciseId === null || waitingForWeights) return;

    if (metric === undefined) {
      setSeries({ key: seriesKey, points: [] });
      return;
    }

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

  const data = series?.key === seriesKey ? series.points : null;

  const filteredExerciseOptions = useMemo(() => {
    const query = searchText.trim().toLowerCase();

    if (!query) {
      return exerciseOptions;
    }

    return exerciseOptions.filter((exerciseItem) =>
      exerciseItem.name.toLowerCase().includes(query),
    );
  }, [exerciseOptions, searchText]);

  useEffect(() => {
    if (!filteredExerciseOptions.length) return;

    const isSelectedVisible = filteredExerciseOptions.some(
      (exerciseItem) => exerciseItem.id === selectedExerciseId,
    );

    if (!isSelectedVisible) {
      setSelectedExerciseId(filteredExerciseOptions[0].id);
      setChosenWeight(null);
    }
  }, [filteredExerciseOptions, selectedExerciseId]);

  const { chartPoints, yAxisTicks, axisLabel } = useMemo(() => {
    if (!data?.length || metric === undefined) {
      return { chartPoints: [], yAxisTicks: [], axisLabel: "" };
    }

    const rawValues = data.map((point) => point.value);
    const display = getProgressDisplay(metric, rawValues);
    const { min, max, ticks } = computeAxisTicks(
      rawValues.map((value) => value / display.scale),
      display.tickUnit,
    );
    const range = max - min || 1;

    const stepX =
      data.length > 1
        ? (CHART_WIDTH - LEFT_PADDING - RIGHT_PADDING) / (data.length - 1)
        : 0;

    const valueToY = (value: number) => {
      const normalized = (value - min) / range;
      return (
        CHART_HEIGHT -
        BOTTOM_PADDING -
        normalized * (CHART_HEIGHT - TOP_PADDING - BOTTOM_PADDING)
      );
    };

    return {
      axisLabel: display.axisLabel,
      yAxisTicks: ticks.map((value) => ({ value, y: valueToY(value) })),
      chartPoints: data.map((point, index) => ({
        ...point,
        x: LEFT_PADDING + 12 + index * stepX,
        y: valueToY(point.value / display.scale),
      })),
    };
  }, [data, metric]);

  const chartPolyline = chartPoints
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  const selectedExerciseName = toTitleCase(selectedExercise?.name ?? "Exercise");
  const weightSuffix =
    metric === PROGRESSMETRIC.REPSATWEIGHT && selectedWeight !== undefined
      ? ` at ${formatProgressValue(selectedWeight)} kg`
      : "";
  const metricNoun = metric === undefined ? "" : METRIC_NOUNS[metric];
  const chartSubtitle =
    metric === PROGRESSMETRIC.WEIGHT
      ? "Max weight per day"
      : `${aggregation === REPAGGREGATION.MAX ? "Best set" : "Total"} ${metricNoun} per day${weightSuffix}`;

  const emptyStateText =
    metric === PROGRESSMETRIC.REPSATWEIGHT && currentWeightOptions?.length === 0
      ? `No weighted sets logged for ${selectedExerciseName}.`
      : `No logged ${metricNoun} data found for ${selectedExerciseName}${weightSuffix}.`;

  const renderContent = () => {
    if (loading || (selectedExerciseId !== null && data === null)) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2ca0ffff" />
        </View>
      );
    }

    if (!exerciseOptions.length) {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>
            Log a workout to see your exercise progress.
          </Text>
        </View>
      );
    }

    if (!chartPoints.length) {
      return (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>{emptyStateText}</Text>
        </View>
      );
    }

    return (
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>{selectedExerciseName}</Text>
          <Text style={styles.cardSubtitle}>{chartSubtitle}</Text>
        </View>
        <Svg width={CHART_WIDTH} height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}>
          <SvgText
            x={20}
            y={110}
            fill="#bdbdbd"
            fontSize={10}
            textAnchor="middle"
            transform="rotate(-90 20 110)"
          >
            {axisLabel}
          </SvgText>
          <Line x1="62" y1="194" x2="294" y2="194" stroke="#5c5b5bff" strokeWidth={1} />
          <Line x1="62" y1="18" x2="62" y2="194" stroke="#5c5b5bff" strokeWidth={1} />

          {yAxisTicks.map((tick) => (
            <Fragment key={`y-axis-${tick.value}`}>
              <Line
                x1="62"
                y1={tick.y}
                x2="294"
                y2={tick.y}
                stroke="#2a2a2a"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <SvgText x={56} y={tick.y + 4} fill="#ffffff" fontSize={10} textAnchor="end">
                {formatProgressValue(tick.value)}
              </SvgText>
            </Fragment>
          ))}

          <Polyline
            points={chartPolyline}
            fill="none"
            stroke="#2ca0ffff"
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {chartPoints.map((point) => (
            <Circle
              key={point.date}
              cx={point.x}
              cy={point.y}
              r={4}
              fill="#ffffff"
              stroke="#2ca0ffff"
              strokeWidth={2}
            />
          ))}

          {chartPoints.map((point, index) => (
            <SvgText
              key={`${point.date}-label`}
              x={point.x}
              y={210}
              fill="#ffffff"
              fontSize={10}
              textAnchor="middle"
            >
              {index === 0 || index === chartPoints.length - 1 ? point.date.slice(5) : ""}
            </SvgText>
          ))}
        </Svg>

        <View style={styles.legendRow}>
          <Text style={styles.legendLabel}>Latest</Text>
          <Text style={styles.legendValue}>
            {metric !== undefined &&
              formatMetricValue(metric, chartPoints[chartPoints.length - 1].value)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <View style={styles.searchInputWrapper}>
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search exercises"
            placeholderTextColor="#9a9a9a"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchText ? (
            <Pressable
              onPress={() => setSearchText("")}
              style={styles.clearButton}
              hitSlop={8}
            >
              <Text style={styles.clearButtonText}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipPicker}>
        {filteredExerciseOptions.map((exerciseItem) => {
          const isSelected = exerciseItem.id === selectedExerciseId;

          return (
            <Pressable
              key={exerciseItem.id}
              onPress={() => selectExercise(exerciseItem.id)}
              style={[
                styles.chip,
                isSelected ? styles.chipSelected : styles.chipDefault,
              ]}
            >
              <Text style={isSelected ? styles.chipTextSelected : styles.chipText}>
                {exerciseItem.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {availableMetrics.length > 1 && metric !== undefined ? (
        <SegmentedControl
          options={availableMetrics.map((value) => ({ value, label: METRIC_LABELS[value] }))}
          value={metric}
          onChange={setChosenMetric}
        />
      ) : null}

      {showAggregation ? (
        <SegmentedControl
          options={aggregationOptions}
          value={aggregation}
          onChange={setAggregation}
        />
      ) : null}

      {metric === PROGRESSMETRIC.REPSATWEIGHT && currentWeightOptions?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipPicker}>
          {currentWeightOptions.map((option) => {
            const isSelected = option.weight === selectedWeight;

            return (
              <Pressable
                key={option.weight}
                onPress={() => setChosenWeight(option.weight)}
                style={[styles.chip, isSelected ? styles.chipSelected : styles.chipDefault]}
              >
                <Text style={isSelected ? styles.chipTextSelected : styles.chipText}>
                  {formatProgressValue(option.weight)} kg
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {renderContent()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#101010",
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  searchContainer: {
    marginBottom: 12,
  },
  searchInputWrapper: {
    position: "relative",
    justifyContent: "center",
  },
  searchInput: {
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    paddingRight: 36,
    color: "#ffffff",
    fontSize: 14,
  },
  clearButton: {
    position: "absolute",
    right: 12,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#2f2f2f",
    alignItems: "center",
    justifyContent: "center",
  },
  clearButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 12,
  },
  chipPicker: {
    maxHeight: 52,
    flexGrow: 0,
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    marginRight: 8,
    justifyContent: "center",
  },
  chipDefault: {
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
  },
  chipSelected: {
    backgroundColor: "#2ca0ffff",
  },
  chipText: {
    color: "#ffffff",
    fontSize: 14,
  },
  chipTextSelected: {
    color: "#0d0d0d",
    fontSize: 14,
    fontWeight: "600",
  },
  segmentedControl: {
    flexDirection: "row",
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
    borderRadius: 12,
    padding: 3,
    marginBottom: 12,
  },
  segment: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: "center",
  },
  segmentSelected: {
    backgroundColor: "#2ca0ffff",
  },
  segmentText: {
    color: "#ffffff",
    fontSize: 13,
  },
  segmentTextSelected: {
    color: "#0d0d0d",
    fontSize: 13,
    fontWeight: "600",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  emptyStateText: {
    color: "#ffffff",
    fontSize: 16,
    textAlign: "center",
  },
  card: {
    backgroundColor: "#171717",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2d2d2d",
  },
  cardHeaderRow: {
    marginBottom: 8,
  },
  cardTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "600",
  },
  cardSubtitle: {
    color: "#bdbdbd",
    fontSize: 12,
    marginTop: 2,
    letterSpacing: 0.2,
  },
  legendRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
  },
  legendLabel: {
    color: "#bdbdbd",
    fontSize: 13,
  },
  legendValue: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
});
