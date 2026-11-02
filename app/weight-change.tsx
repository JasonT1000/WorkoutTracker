import { db } from "@/db/dbConnection";
import { getWeightChangeSeries } from "@/db/queries/workouts";
import { exercise } from "@/db/schema";
import { toTitleCase } from "@/helperFiles/helperFunctions";
import { WeightChangePoint } from "@/helperFiles/helperTypes";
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

export default function WeightChangeScreen() {
  const [exerciseOptions, setExerciseOptions] = useState<{ id: number; name: string }[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<number | null>(null);
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<WeightChangePoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadExercises = async () => {
      const allExercises = await db
        .select({
          id: exercise.id,
          name: exercise.name,
        })
        .from(exercise);

      setExerciseOptions(allExercises);
      if (allExercises.length > 0) {
        setSelectedExerciseId(allExercises[0].id);
      }
      setLoading(false);
    };

    loadExercises();
  }, []);

  useEffect(() => {
    if (selectedExerciseId === null) return;

    const loadData = async () => {
      const series = await getWeightChangeSeries([selectedExerciseId]);
      setData(series);
    };

    loadData();
  }, [selectedExerciseId]);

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
    }
  }, [filteredExerciseOptions, selectedExerciseId]);

  const { chartPoints, yAxisTicks } = useMemo(() => {
    if (!data.length) {
      return {
        chartPoints: [],
        yAxisTicks: [],
      };
    }

    const width = 320;
    const height = 220;
    const leftPadding = 62;
    const rightPadding = 18;
    const topPadding = 18;
    const bottomPadding = 30;
    const values = data.map((point) => point.maxWeight);
    const minValueRaw = Math.min(...values);
    const maxValueRaw = Math.max(...values);
    const minValue = Math.max(0, Math.floor((minValueRaw * 0.85) / 5) * 5);
    const maxValue = Math.ceil((maxValueRaw * 1.15) / 5) * 5 || 1;
    const range = maxValue - minValue || 1;

    const stepX =
      data.length > 1
        ? (width - leftPadding - rightPadding) / (data.length - 1)
        : 0;
    const yAxisTickCount = 5;

    const valueToY = (value: number) => {
      const normalized = (value - minValue) / range;
      return height - bottomPadding - normalized * (height - topPadding - bottomPadding);
    };

    const yAxisTicks = Array.from({ length: yAxisTickCount }, (_, index) => {
      const tickValue = maxValue - (index * range) / (yAxisTickCount - 1);
      return {
        value: tickValue,
        y: valueToY(tickValue),
      };
    });

    const chartPoints = data.map((point, index) => {
      const x = leftPadding + 12 + index * stepX;
      const y = valueToY(point.maxWeight);

      return {
        ...point,
        x,
        y,
      };
    });

    return { chartPoints, yAxisTicks };
  }, [data]);

  const chartPolyline = chartPoints
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  const selectedExerciseName =
    toTitleCase(
      exerciseOptions.find((exerciseItem) => exerciseItem.id === selectedExerciseId)?.name ??
        "Exercise",
    );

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

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.exercisePicker}>
        {filteredExerciseOptions.map((exerciseItem) => {
          const isSelected = exerciseItem.id === selectedExerciseId;

          return (
            <Pressable
              key={exerciseItem.id}
              onPress={() => setSelectedExerciseId(exerciseItem.id)}
              style={[
                styles.exerciseChip,
                isSelected ? styles.exerciseChipSelected : styles.exerciseChipDefault,
              ]}
            >
              <Text style={isSelected ? styles.exerciseChipTextSelected : styles.exerciseChipText}>
                {exerciseItem.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2ca0ffff" />
        </View>
      ) : !chartPoints.length ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyStateText}>No logged weight data found for {selectedExerciseName}.</Text>
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>{selectedExerciseName}</Text>
            <Text style={styles.cardSubtitle}>Weight progression</Text>
          </View>
          <Svg width={320} height={220} viewBox="0 0 320 220">
            <SvgText
              x={20}
              y={110}
              fill="#bdbdbd"
              fontSize={10}
              textAnchor="middle"
              transform="rotate(-90 20 110)"
            >
              Weight (kg)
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
                <SvgText
                  x={56}
                  y={tick.y + 4}
                  fill="#ffffff"
                  fontSize={10}
                  textAnchor="end"
                >
                  {Math.round(tick.value)}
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
              <Circle key={`${point.exerciseId}-${point.date}`} cx={point.x} cy={point.y} r={4} fill="#ffffff" stroke="#2ca0ffff" strokeWidth={2} />
            ))}

            {chartPoints.map((point, index) => (
              <SvgText
                key={`${point.exerciseId}-${point.date}-label`}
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
            <Text style={styles.legendLabel}>Max weight</Text>
            <Text style={styles.legendValue}>{Math.round(chartPoints[chartPoints.length - 1].maxWeight)} kg</Text>
          </View>
        </View>
      )}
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
  exercisePicker: {
    maxHeight: 52,
    marginBottom: 16,
  },
  exerciseChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    marginRight: 8,
    justifyContent: "center",
  },
  exerciseChipDefault: {
    backgroundColor: "#1d1d1d",
    borderWidth: 1,
    borderColor: "#3d3d3d",
  },
  exerciseChipSelected: {
    backgroundColor: "#2ca0ffff",
  },
  exerciseChipText: {
    color: "#ffffff",
    fontSize: 14,
  },
  exerciseChipTextSelected: {
    color: "#0d0d0d",
    fontSize: 14,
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
