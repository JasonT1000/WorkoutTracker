import { formatTime } from "@/helperFiles/helperFunctions";

describe("helperFunctions", () => {
  describe.each([
    { t: 120, expected: "00:02:00" },
    { t: 30, expected: "00:00:30" },
    { t: 3600, expected: "01:00:00" },
    { t: 3660, expected: "01:01:00" },
  ])("format $t to time string", ({ t, expected }) => {
    test(`returns ${expected}`, () => {
      const result = formatTime(t);
      expect(result).toBe(expected);
    });
  });
});

describe("body heatmap recency weighting", () => {
  const {
    getRecencyWeight,
    getHeatmapWindowStartUTC,
    computeRecencyWeightedBodyAreas,
  } = require("@/helperFiles/helperFunctions");
  const now = new Date("2026-12-08T12:00:00.000Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();

  it.each([
    [0, 1],
    [2, 0.5],
    [4, 0.25],
    [6, 0.125],
  ])("a set %i days ago has weight %f with a 2 day half-life", (days, expected) => {
    expect(getRecencyWeight(daysAgo(days), now, 2)).toBeCloseTo(expected);
  });

  it("treats future datetimes as now", () => {
    expect(getRecencyWeight(daysAgo(-1), now, 2)).toBe(1);
  });

  it("starts the window 7 days before now", () => {
    expect(getHeatmapWindowStartUTC(now)).toBe("2026-12-01T12:00:00.000Z");
  });

  it("scales body areas by reps x recency weight summed over sets", () => {
    const sets = [
      { exerciseId: 1, reps: 10, datetime: daysAgo(0) }, // 10
      { exerciseId: 1, reps: 10, datetime: daysAgo(2) }, // 5
      { exerciseId: 2, reps: 0, datetime: daysAgo(0) }, // counted as 1 rep
    ];
    const bodyAreas = [
      { exerciseId: 1, bodyArea: "quads", muscleIntensity: 5 },
      { exerciseId: 1, bodyArea: "glutes", muscleIntensity: 2 },
      { exerciseId: 2, bodyArea: "calves", muscleIntensity: 4 },
      { exerciseId: 3, bodyArea: "lats", muscleIntensity: 5 }, // no sets, dropped
    ];

    const result = computeRecencyWeightedBodyAreas(sets, bodyAreas, now, 2);

    expect(result).toEqual([
      { exerciseId: 1, bodyArea: "quads", muscleIntensity: 75 },
      { exerciseId: 1, bodyArea: "glutes", muscleIntensity: 30 },
      { exerciseId: 2, bodyArea: "calves", muscleIntensity: 4 },
    ]);
  });
});

describe("computeHeatmapColors", () => {
  const { computeHeatmapColors } = require("@/helperFiles/helperFunctions");

  it("scales against the fixed reference instead of the strongest muscle", () => {
    // a single old squat session should not be full intensity
    const result = computeHeatmapColors([{ exerciseId: 1, bodyArea: "quads", muscleIntensity: 30 }], 150);
    expect(result[0].intensity).toBeCloseTo(0.2);
  });

  it("sums the same body area across exercises and caps at 1", () => {
    const result = computeHeatmapColors(
      [
        { exerciseId: 1, bodyArea: "quads", muscleIntensity: 100 },
        { exerciseId: 2, bodyArea: "quads", muscleIntensity: 100 },
        { exerciseId: 2, bodyArea: "glutes", muscleIntensity: 75 },
      ],
      150,
    );
    expect(result).toEqual([
      { bodyArea: "quads", intensity: 1, color: "rgb(180, 0, 0)" },
      { bodyArea: "glutes", intensity: 0.5, color: "rgb(218, 90, 90)" },
    ]);
  });
});
