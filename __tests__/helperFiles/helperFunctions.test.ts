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
