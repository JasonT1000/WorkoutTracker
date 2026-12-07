import {
  computeAxisTicks,
  formatProgressValue,
  getDefaultProgressWeight,
  getProgressDisplay,
  getProgressMetrics,
} from "@/helperFiles/helperFunctions";
import { EXERCISETYPE, PROGRESSMETRIC } from "@/helperFiles/helperTypes";

describe("getProgressMetrics", () => {
  test("weighted exercises offer weight, reps and reps at weight, defaulting to weight", () => {
    expect(getProgressMetrics(EXERCISETYPE.WEIGHT)).toEqual([
      PROGRESSMETRIC.WEIGHT,
      PROGRESSMETRIC.REPS,
      PROGRESSMETRIC.REPSATWEIGHT,
    ]);
  });

  test("bodyweight exercises only offer reps", () => {
    expect(getProgressMetrics(EXERCISETYPE.BODYWEIGHT)).toEqual([PROGRESSMETRIC.REPS]);
  });

  test("cardio exercises offer distance and time, defaulting to distance", () => {
    expect(getProgressMetrics(EXERCISETYPE.CARDIO)).toEqual([
      PROGRESSMETRIC.DISTANCE,
      PROGRESSMETRIC.TIME,
    ]);
  });

  test("stretch exercises only offer time", () => {
    expect(getProgressMetrics(EXERCISETYPE.STRETCH)).toEqual([PROGRESSMETRIC.TIME]);
  });

  test.each(["", "unknown"])(
    "%p offers no metrics",
    (type) => {
      expect(getProgressMetrics(type)).toEqual([]);
    },
  );
});

describe("getDefaultProgressWeight", () => {
  test("returns undefined when there are no weights", () => {
    expect(getDefaultProgressWeight([])).toBeUndefined();
  });

  test("picks the weight used on the most days", () => {
    expect(
      getDefaultProgressWeight([
        { weight: 10, sessionCount: 2 },
        { weight: 20, sessionCount: 5 },
        { weight: 30, sessionCount: 1 },
      ]),
    ).toBe(20);
  });

  test("prefers the heavier weight on a tie", () => {
    expect(
      getDefaultProgressWeight([
        { weight: 10, sessionCount: 3 },
        { weight: 15, sessionCount: 3 },
      ]),
    ).toBe(15);
  });
});

describe("computeAxisTicks", () => {
  test.each([
    { values: [5, 8, 12], unit: 1 },
    { values: [10], unit: 1 },
    { values: [0, 0], unit: 2.5 },
    { values: [7.5, 10], unit: 2.5 },
    { values: [100, 140], unit: 2.5 },
  ])("ticks for $values (unit $unit) are evenly spaced multiples covering the data", ({ values, unit }) => {
    const { min, max, ticks } = computeAxisTicks(values, unit);

    expect(ticks).toHaveLength(5);
    expect(ticks[0]).toBe(max);
    expect(ticks[ticks.length - 1]).toBe(min);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(min).toBeLessThanOrEqual(Math.min(...values));
    expect(max).toBeGreaterThan(Math.max(...values));

    const step = ticks[0] - ticks[1];
    ticks.forEach((tick, index) => {
      expect(tick / unit).toBeCloseTo(Math.round(tick / unit));
      if (index > 0) expect(ticks[index - 1] - tick).toBeCloseTo(step);
    });
  });

  test("reps axis uses whole numbers", () => {
    expect(computeAxisTicks([5, 8, 12], 1).ticks).toEqual([16, 13, 10, 7, 4]);
  });
});

describe("formatProgressValue", () => {
  test.each([
    { value: 20, expected: "20" },
    { value: 22.5, expected: "22.5" },
    { value: 7.25, expected: "7.3" },
  ])("formats $value as $expected", ({ value, expected }) => {
    expect(formatProgressValue(value)).toBe(expected);
  });

  test.each([
    { value: 5.25, expected: "5.25" },
    { value: 5.5, expected: "5.5" },
    { value: 5.123, expected: "5.12" },
  ])("formats $value as $expected with 2 decimals", ({ value, expected }) => {
    expect(formatProgressValue(value, 2)).toBe(expected);
  });
});

describe("getProgressDisplay", () => {
  test("distance is plotted in km", () => {
    expect(getProgressDisplay(PROGRESSMETRIC.DISTANCE, [5.2])).toEqual({
      axisLabel: "Distance (km)",
      tickUnit: 0.5,
      scale: 1,
    });
  });

  test("short times are plotted in seconds", () => {
    expect(getProgressDisplay(PROGRESSMETRIC.TIME, [30, 90])).toEqual({
      axisLabel: "Time (s)",
      tickUnit: 5,
      scale: 1,
    });
  });

  test("times of two minutes or more are plotted in minutes", () => {
    expect(getProgressDisplay(PROGRESSMETRIC.TIME, [90, 1800])).toEqual({
      axisLabel: "Time (min)",
      tickUnit: 1,
      scale: 60,
    });
  });

  test.each([PROGRESSMETRIC.REPS, PROGRESSMETRIC.REPSATWEIGHT])("%p is plotted in reps", (metric) => {
    expect(getProgressDisplay(metric, [10]).axisLabel).toBe("Reps");
  });

  test("weight is plotted in kg", () => {
    expect(getProgressDisplay(PROGRESSMETRIC.WEIGHT, [20]).axisLabel).toBe("Weight (kg)");
  });
});
