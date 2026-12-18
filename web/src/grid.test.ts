import { describe, expect, it } from "vitest";
import {
  buildVisibleGridPositions,
  gridLines,
  terrainAxes
} from "./grid";

describe("Arma-style metric grid", () => {
  it("builds only the visible one-kilometre lines", () => {
    expect(buildVisibleGridPositions(5_250, 9_440, 30_720, 1_000)).toEqual([
      5_000, 6_000, 7_000, 8_000, 9_000, 10_000
    ]);
  });

  it("uses Arma-like two and three digit coordinate labels", () => {
    const [far] = terrainAxes(undefined, 30720, 0.1);
    const [,near] = terrainAxes(undefined, 30720, 1);
    expect(gridLines(far, 6000, 6000, 30720)[0]?.label).toBe("06");
    expect(gridLines(near, 14600, 14600, 30720)[0]?.label).toBe("146");
  });

  it("uses configured signed steps, origins and labels on a modded world", () => {
    const grid = { offset_x: 50, offset_y: 8192, levels: [
      { step_x: 1000, step_y: -1000, format_x: "00", format_y: "00" },
      { step_x: 100, step_y: -100, format_x: "000", format_y: "000" }
    ] };
    const [ex, ny] = terrainAxes(grid, 10240, 1);
    expect(gridLines(ex, 250, 250, 10240)).toEqual([{ position: 250, label: "002", major: false }]);
    expect(gridLines(ny, 2248, 2248, 10240)[0]?.label).toBe("002");
    expect(terrainAxes(grid, 10240, 0.2)[1].step).toBe(1000);
    expect(buildVisibleGridPositions(0, 10000000, 10000000, 1)).toEqual([]);
  });

  it("keeps Abel's southward grid aligned with the CWA satellite layer", () => {
    const [ex, ny] = terrainAxes({ offset_x: 0, offset_y: 0, levels: [
      { step_x: 100, step_y: 100, format_x: "000", format_y: "000" },
      { step_x: 1000, step_y: 1000, format_x: "00", format_y: "00" }
    ] }, 12800, 0.64);
    expect(gridLines(ex, 7800, 7800, 12800)[0]?.label).toBe("078");
    expect(gridLines(ny, 10200, 10200, 12800)[0]?.label).toBe("026");
  });

  it("handles southward labels and rectangular cells", () => {
    const [ex, ny] = terrainAxes({ offset_x: 0, offset_y: 0, levels: [
      { step_x: 200, step_y: 100, format_x: "Aa", format_y: "00" }
    ] }, 10240, 1);
    expect(gridLines(ex, 5400, 5400, 10240)[0]?.label).toBe("Bb");
    expect(gridLines(ny, 9940, 9940, 10240)[0]?.label).toBe("03");
  });

  it("changes density with zoom and rejects invalid bounds", () => {
    expect(terrainAxes(undefined, 30720, 0.01)[0].skip).toBe(5);
    expect(terrainAxes(undefined, 30720, 0.1)[0].step).toBe(1000);
    expect(terrainAxes(undefined, 30720, 1)[0].step).toBe(100);
    expect(buildVisibleGridPositions(10, 0, 30_720, 1_000)).toEqual([]);
    expect(buildVisibleGridPositions(0, 10, 0, 1_000)).toEqual([]);
  });
});
