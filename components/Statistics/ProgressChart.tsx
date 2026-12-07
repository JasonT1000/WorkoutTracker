import {
  computeAxisTicks,
  formatProgressValue,
  getProgressDisplay,
} from "@/helperFiles/helperFunctions";
import { ExerciseProgressPoint, PROGRESSMETRIC } from "@/helperFiles/helperTypes";
import { Fragment, useMemo } from "react";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";

export const CHART_HEIGHT = 220;
const TOP_PADDING = 18;
const BOTTOM_PADDING = 30;
/** Where the y-axis is drawn. */
const AXIS_START_X = 62;
/** Where the first and last data points are drawn. */
const PLOT_START_X = AXIS_START_X + 12;
const PLOT_END_X = 314;
/** The x-axis and grid lines extend past the last point so it and its date label sit inside the chart. */
const AXIS_END_X = PLOT_END_X + 18;
export const CHART_WIDTH = AXIS_END_X + 4;

const X_AXIS_Y = CHART_HEIGHT - BOTTOM_PADDING + 4;

type ProgressChartProps = {
  points: ExerciseProgressPoint[];
  metric: PROGRESSMETRIC;
};

/**
 * Line chart of one value per day. Values are in the metric's raw unit (kg, reps, km or seconds)
 * and are scaled for display by `getProgressDisplay`.
 */
export default function ProgressChart({ points, metric }: ProgressChartProps) {
  const { chartPoints, yAxisTicks, axisLabel } = useMemo(() => {
    if (!points.length) {
      return { chartPoints: [], yAxisTicks: [], axisLabel: "" };
    }

    const rawValues = points.map((point) => point.value);
    const display = getProgressDisplay(metric, rawValues);
    const { min, max, ticks } = computeAxisTicks(
      rawValues.map((value) => value / display.scale),
      display.tickUnit,
    );
    const range = max - min || 1;

    const stepX =
      points.length > 1 ? (PLOT_END_X - PLOT_START_X) / (points.length - 1) : 0;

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
      chartPoints: points.map((point, index) => ({
        ...point,
        x: PLOT_START_X + index * stepX,
        y: valueToY(point.value / display.scale),
      })),
    };
  }, [points, metric]);

  const chartPolyline = chartPoints
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  return (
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
      <Line
        x1={AXIS_START_X}
        y1={X_AXIS_Y}
        x2={AXIS_END_X}
        y2={X_AXIS_Y}
        stroke="#5c5b5bff"
        strokeWidth={1}
      />
      <Line
        x1={AXIS_START_X}
        y1={TOP_PADDING}
        x2={AXIS_START_X}
        y2={X_AXIS_Y}
        stroke="#5c5b5bff"
        strokeWidth={1}
      />

      {yAxisTicks.map((tick) => (
        <Fragment key={`y-axis-${tick.value}`}>
          <Line
            x1={AXIS_START_X}
            y1={tick.y}
            x2={AXIS_END_X}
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
  );
}
