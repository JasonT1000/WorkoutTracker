import { formatTime, formatWorkoutSaveErrors, matchesSearch, getElapsedSeconds, getWorkoutSaveErrors, MIN_WORKOUT_SECONDS } from "@/helperFiles/helperFunctions";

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

describe("statistics day pills", () => {
  const { getLastDays, getLastDaysStartUTC, toLocalDateKey } = require("@/helperFiles/helperFunctions");
  const now = new Date(2026, 11, 8, 15, 30); // Tue 8 Dec 2026, local time

  it("returns the last 7 days oldest first, ending today", () => {
    expect(getLastDays(now)).toEqual([
      { key: "2026-12-02", letter: "W", dayOfMonth: 2 },
      { key: "2026-12-03", letter: "T", dayOfMonth: 3 },
      { key: "2026-12-04", letter: "F", dayOfMonth: 4 },
      { key: "2026-12-05", letter: "S", dayOfMonth: 5 },
      { key: "2026-12-06", letter: "S", dayOfMonth: 6 },
      { key: "2026-12-07", letter: "M", dayOfMonth: 7 },
      { key: "2026-12-08", letter: "T", dayOfMonth: 8 },
    ]);
  });

  it("crosses month boundaries", () => {
    expect(getLastDays(new Date(2026, 2, 2)).map((d: { key: string }) => d.key)[0]).toBe("2026-02-24");
  });

  it("starts the query at local midnight of the oldest day", () => {
    expect(getLastDaysStartUTC(now)).toBe(new Date(2026, 11, 2).toISOString());
  });

  it("keys a UTC datetime by its local date", () => {
    const localEvening = new Date(2026, 11, 7, 21, 0);
    expect(toLocalDateKey(new Date(localEvening.toISOString()))).toBe("2026-12-07");
  });
});

describe("getElapsedSeconds", () => {
  const start = 1_700_000_000_000;

  it.each([
    [0, 0],
    [999, 0],
    [1000, 1],
    [59_999, 59],
    [60_000, 60], // the old `% 60000` version returned 0 here
    [10 * 60_000 + 5_000, 605],
    [2 * 3_600_000, 7200],
  ])("%i ms elapsed is %i s", (elapsedMs, expected) => {
    expect(getElapsedSeconds(start, start + elapsedMs)).toBe(expected);
  });

  it("never returns a negative value", () => {
    expect(getElapsedSeconds(start, start - 5_000)).toBe(0);
  });
});

describe("getWorkoutSaveErrors", () => {
  it("allows saving at exactly the minimum duration", () => {
    expect(getWorkoutSaveErrors(MIN_WORKOUT_SECONDS, 1, 1)).toEqual([]);
  });

  it("rejects a workout shorter than the minimum duration", () => {
    expect(getWorkoutSaveErrors(MIN_WORKOUT_SECONDS - 1, 1, 1)).toEqual([
      "minimum workout time is 5 seconds",
    ]);
  });

  it("rejects a workout with exercises but no completed sets", () => {
    expect(getWorkoutSaveErrors(60, 2, 0)).toEqual(["you have no completed sets"]);
  });

  it("lists every problem at once", () => {
    expect(getWorkoutSaveErrors(0, 0, 0)).toHaveLength(3);
  });
});

describe("formatWorkoutSaveErrors", () => {
  it("capitalises and joins the errors", () => {
    expect(formatWorkoutSaveErrors(["your workout needs some exercises", "you have no completed sets"]))
      .toBe("Your workout needs some exercises and you have no completed sets");
  });
});

describe("matchesSearch", () => {
  it.each([
    ["Grand stationary bike 1", "grand", true],
    ["Grand stationary bike 1", "GRAND", true],
    ["Grand stationary bike 1", "  bike ", true],
    ["Pull ups", "pull", true],
    ["Pull ups", "", true],
    ["Pull ups", "dips", false],
  ])("%s matches %j: %s", (name, term, expected) => {
    expect(matchesSearch(name, term)).toBe(expected);
  });
});
