/// <reference types="node" />
import { BODY_AREAS, muscleMap } from "@/helperFiles/maps";
import { PATHS_BACK_DATA, PATHS_FRONT_DATA } from "@/helperFiles/svgPathMaps";
import { readFileSync } from "fs";
import { join } from "path";

type Shape = { id: string; d: string; transform?: string };

const front: Shape[] = PATHS_FRONT_DATA;
const back: Shape[] = PATHS_BACK_DATA;
const drawnIds = [...front, ...back].map((shape) => shape.id);

// Each test compares a list of problems with [], so a failure names the shapes and muscles involved.
describe("muscle map", () => {
  it("only uses path ids that exist", () => {
    const missing = Object.entries(muscleMap).flatMap(([muscle, ids]) =>
      ids.filter((id) => !drawnIds.includes(id)).map((id) => `${muscle} → ${id}`),
    );
    expect(missing).toEqual([]);
  });

  it("does not share a shape between muscles", () => {
    const musclesById = new Map<string, string[]>();
    for (const [muscle, ids] of Object.entries(muscleMap)) {
      for (const id of ids) musclesById.set(id, [...(musclesById.get(id) ?? []), muscle]);
    }
    const shared = [...musclesById]
      .filter(([, muscles]) => muscles.length > 1)
      .map(([id, muscles]) => `${id} → ${muscles.join(", ")}`);
    expect(shared).toEqual([]);
  });

  it("gives every body area at least one drawn shape", () => {
    const withoutShape = BODY_AREAS.filter(
      (area) => !muscleMap[area]?.some((id) => drawnIds.includes(id)),
    );
    expect(withoutShape).toEqual([]);
  });

  it("gives every drawn shape a muscle", () => {
    const mappedIds = Object.values(muscleMap).flat();
    expect(drawnIds.filter((id) => !mappedIds.includes(id))).toEqual([]);
  });

  it("has no muscles that are missing from the seeded body areas", () => {
    expect(Object.keys(muscleMap).sort()).toEqual([...BODY_AREAS].sort());
  });

  it("keeps body area order, because the seed data refers to areas by position", () => {
    const existingOrder = [
      "traps",
      "chestTop",
      "chestMain",
      "deltoidFront",
      "deltoidSide",
      "deltoidBack",
      "teresmajor",
      "teresminor",
      "infraspinatus",
      "biceps",
      "brachialis",
      "triceps",
      "forearms",
      "abs",
      "absObliques",
      "lats",
      "lowerback",
      "hamstrings",
      "glutes",
      "adductor",
      "quads",
      "calves",
    ];
    expect(BODY_AREAS.slice(0, existingOrder.length)).toEqual(existingOrder);
  });
});

describe("SVG path data", () => {
  const svg = readFileSync(join(__dirname, "../../assets/images/Musculature_FrontBack.svg"), "utf8");

  const getShapesInGroup = (groupId: string): Shape[] => {
    const group = svg.match(new RegExp(`id="${groupId}"[\\s\\S]*?</g>`))![0];
    return [...group.matchAll(/<path\s[^>]*>/g)].map(([tag]) => {
      const attribute = (name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
      const transform = attribute("transform");
      return { id: attribute("id")!, d: attribute("d")!, ...(transform && { transform }) };
    });
  };

  it.each([
    ["Front", front],
    ["Back", back],
  ])("%s paths match the SVG file, including order and transforms", (groupId, shapes) => {
    expect(shapes).toEqual(getShapesInGroup(groupId));
  });

  it("has no duplicate path ids", () => {
    expect(new Set(drawnIds).size).toBe(drawnIds.length);
  });
});
