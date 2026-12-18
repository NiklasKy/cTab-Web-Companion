import type { TerrainGrid } from "./protocol";

export function buildVisibleGridPositions(
  minimum: number,
  maximum: number,
  worldSize: number,
  spacing: number,
  origin = 0
): number[] {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)
    || !Number.isFinite(worldSize) || worldSize <= 0
    || !Number.isFinite(spacing) || spacing <= 0
    || !Number.isFinite(origin) || maximum < minimum) {
    return [];
  }
  const start = Math.max(Math.ceil(-origin / spacing), Math.floor((minimum - origin) / spacing));
  const end = Math.min(Math.floor((worldSize - origin) / spacing), Math.ceil((maximum - origin) / spacing));
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end - start > 512) return [];
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => origin + (start + i) * spacing);
}

export interface GridAxis {
  origin: number;
  step: number;
  format: string;
  majorEvery: number;
  skip: number;
}

export function terrainAxes(grid: TerrainGrid | undefined, size: number, pixelsPerMetre: number): [GridAxis, GridAxis] {
  const scale = Number.isFinite(pixelsPerMetre) && pixelsPerMetre > 0 ? pixelsPerMetre : 1;
  const minStep = 50 / scale;
  const axis = (origin: number, step: number, format: string): GridAxis => ({
    origin, step, format,
    majorEvery: Math.abs(step) < 1000 ? 10 : 5,
    skip: Math.max(1, Math.ceil(minStep / Math.abs(step)))
  });
  if (!grid?.levels.length) {
    const step = minStep <= 100 ? 100 : 1000;
    const standard = axis(0, step, step === 100 ? "000" : "00");
    return [standard, standard];
  }
  const span = (level: TerrainGrid["levels"][number]): number =>
    Math.min(Math.abs(level.step_x), Math.abs(level.step_y));
  const levels = [...grid.levels].sort((a,b) => span(a) - span(b));
  const level = levels.find(item => span(item) >= minStep) ?? levels[levels.length - 1]!;
  // CfgWorlds uses a top-left origin and signed southward Y increments.
  return [axis(grid.offset_x, level.step_x, level.format_x),
    axis(size - grid.offset_y, -level.step_y, level.format_y)];
}

export function gridLines(axis: GridAxis, min: number, max: number, size: number) {
  return buildVisibleGridPositions(min, max, size, Math.abs(axis.step) * axis.skip, axis.origin)
    .map(position => {
      const index = Math.round((position - axis.origin) / axis.step);
      return { position, major: index % axis.majorEvery === 0, label: gridLabel(index, axis.format) };
    });
}

function gridLabel(index: number, format: string): string {
  if (!/^[a-zA-Z]+$/.test(format)) {
    const base = /^\d+$/.test(format) ? Number(format) : 0;
    const value = base + index;
    return (value < 0 ? "-" : "") + Math.abs(value).toString().padStart(format.length, "0");
  }
  let value = index;
  let label = "";
  for (let i = format.length - 1; i >= 0; i--) {
    const start = format.charCodeAt(i) >= 97 ? 97 : 65;
    value += format.charCodeAt(i) - start;
    label = String.fromCharCode(start + ((value % 26) + 26) % 26) + label;
    value = Math.floor(value / 26);
  }
  return label;
}
