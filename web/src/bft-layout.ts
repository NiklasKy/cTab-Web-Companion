import type { TacticalEntity, TacticalMarker } from "./protocol";

export type DisplayMode = "Adaptive" | "Squad" | "Command";
export type ContactKind = "player" | "group" | "vehicle" | "member" | "ctab" | "arma" | "area" | "metis";
export type Detail = "overview" | "mixed" | "close";

export function entityDisplayCategory(entity: TacticalEntity): "group" | "vehicle" | "member" {
  if (entity.kind === "bft_vehicle") return "vehicle";
  return entity.id.includes("-group:") ? "group" : "member";
}

export function displayOverlayPath(source: TacticalEntity | TacticalMarker): string {
  // cTab uses a vehicle's second icon as an alternative for the aircraft TAD.
  // Only group sizes and marker modifiers are composited on the normal map.
  return source.kind === "bft_vehicle" ? "" : source.overlay_icon_path;
}

export function markerCategory(marker: TacticalMarker): ContactKind {
  if (marker.kind !== "icon") return "area";
  if (marker.marker_type.startsWith("ctab_user_")) return "ctab";
  return /^mts_/i.test(marker.marker_type) ? "metis" : "arma";
}

// Use projected metres so the grid fallback and different tile pyramids agree.
export function detailForScale(pixelsPerMetre: number): Detail {
  return pixelsPerMetre < 0.75 ? "overview" : pixelsPerMetre < 1.5 ? "mixed" : "close";
}

export interface Box { x: number; y: number; width: number; height: number }
export interface Contact {
  key: string;
  kind: ContactKind;
  ai: boolean;
  priority: number;
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
  labelWidth: number;
  labelHeight: number;
}

export interface Placement {
  symbol: Contact;
  members: Contact[];
  focus: Contact;
  badge: string;
  label?: Box;
}

function rank(c: Contact, mode: DisplayMode, detail: Detail): number {
  if (c.kind === "player") return 100;
  if (c.ai) return 10;
  switch (c.kind) {
    case "member": return mode === "Squad" || (mode === "Adaptive" && detail === "close") ? 80 : 40;
    case "ctab": return mode === "Squad" ? 70 : 50;
    case "group": return 65;
    case "vehicle": return 60;
    case "area": return 20;
    default: return 30;
  }
}

function allowLabel(c: Contact, mode: DisplayMode, detail: Detail): boolean {
  if (c.ai) return mode !== "Squad" && detail === "close";
  if (c.kind === "ctab" || c.kind === "group" || c.kind === "vehicle") return true;
  if (mode === "Squad") return c.kind === "member";
  if (mode === "Command") return c.kind !== "member" || detail === "close";
  // In Adaptive, free space decides whether map annotations fit at any scale.
  return c.kind !== "member" || detail !== "overview";
}

// Metis draws each character on a separate 256-unit canvas at the frame's
// anchor. Reserve the row up to that slot, including month names in date groups.
export function metisTextBounds(
  type: string, x: number, y: number, canvasSize: number, direction: number
): Box | undefined {
  const lower = /^mts_(?:alphanum|special)_(lb|rb)_([0-5])_/i.exec(type);
  let slots: number;
  if (lower) {
    slots = Number(lower[2]) + 1;
  } else {
    const date = /^mts_dtg_(1[01]|[0-9])_([a-z0-9]{1,3})$/i.exec(type);
    if (!date) return undefined;
    slots = Number(date[1]) + date[2]!.length;
  }

  const scale = canvasSize / 256;
  // Allow six units per character, starting just outside the 32-unit frame.
  const width = slots * 6 * scale, height = 14 * scale;
  const dx = (lower?.[1]?.toLowerCase() === "rb" ? 1 : -1) * (16 * scale + width / 2);
  const dy = (lower ? 11 : -11) * scale;
  if (direction === 0) return { x: x + dx - width / 2, y: y + dy - height / 2, width, height };

  const angle = direction * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const w = Math.abs(width * cos) + Math.abs(height * sin);
  const h = Math.abs(width * sin) + Math.abs(height * cos);
  return {
    x: x + dx * cos - dy * sin - w / 2, y: y + dx * sin + dy * cos - h / 2,
    width: w, height: h
  };
}

// Index only occupied screen cells. Large inventories must not scan all previous
// contacts for every candidate label on each position update.
class ScreenIndex<T> {
  readonly #cells = new Map<string, T[]>();

  public add(box: Box, value: T): void {
    this.#visit(box, bucket => { bucket.push(value); return false; }, true);
  }

  public find(box: Box, match: (value: T) => boolean): T | undefined {
    let found: T | undefined;
    this.#visit(box, bucket => {
      found = bucket.find(match);
      return found !== undefined;
    }, false);
    return found;
  }

  #visit(box: Box, visit: (bucket: T[]) => boolean, create: boolean): void {
    for (let x = Math.floor(box.x / 64); x <= Math.floor((box.x + box.width) / 64); x++) {
      for (let y = Math.floor(box.y / 64); y <= Math.floor((box.y + box.height) / 64); y++) {
        const key = x + ":" + y;
        let bucket = this.#cells.get(key);
        if (!bucket && create) {
          bucket = [];
          this.#cells.set(key, bucket);
        }
        if (bucket && visit(bucket)) return;
      }
    }
  }
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.y < b.y + b.height
    && a.x + a.width > b.x && a.y + a.height > b.y;
}

function stackBadge({ symbol, members }: Placement): string {
  const count = members.length - 1;
  if (!count) return "";
  const ai = members.filter(c => c !== symbol && c.ai).length;
  return "+" + count + (ai === 0 ? "" : ai === count ? " AI" : " · " + ai + " AI");
}

function symbolBox({ symbol, badge }: Placement): Box {
  const { x, y, radiusX, radiusY } = symbol;
  if (badge && (symbol.kind === "arma" || symbol.kind === "ctab")) {
    // Marker counts sit below and left of the anchor, opposite unit counts.
    const left = Math.max(radiusX, 16 + 7 * badge.length);
    return { x: x - left, y: y - radiusY, width: left + radiusX, height: radiusY + Math.max(radiusY, 30) };
  }
  // Include the full monospace count, padding and offset of the stack button.
  const player = symbol.kind === "player";
  const right = badge ? Math.max(radiusX, (player ? 16 : 12) + 7 * badge.length) : radiusX;
  const top = badge ? Math.max(radiusY, player ? 30 : 24) : radiusY;
  return {
    x: x - radiusX, y: y - top,
    width: radiusX + right, height: top + radiusY + (symbol.ai ? 16 : 0)
  };
}

// Keep the stacking threshold independent of the larger label and click boxes.
// The same physical separation should reveal more contacts as the map zooms in.
const stackRadius: Record<Detail, number> = { overview: 10, mixed: 8, close: 6 };

export function layoutContacts(
  contacts: Contact[], viewport: Box, obstacles: Box[], mode: DisplayMode, detail: Detail,
  selected: string | null
): Placement[] {
  const units = new ScreenIndex<Placement>();
  const markers = new ScreenIndex<Placement>();
  const radius = stackRadius[detail];
  const occupied = new ScreenIndex<Box>();
  const reserve = (box: Box): void => occupied.add(box, box);
  obstacles.forEach(reserve);
  const groups: Placement[] = [];
  // Group before considering selection so cycling through 3+ entries stays stable.
  const sorted = [...contacts].sort((a, b) => rank(b, mode, detail) - rank(a, mode, detail)
    || b.priority - a.priority || a.key.localeCompare(b.key));
  for (const c of sorted) {
    // An objective on a squad's position must never count as another unit.
    // Metis components and area labels remain independent.
    const anchors = c.kind === "metis" || c.kind === "area" ? null
      : c.kind === "arma" || c.kind === "ctab" ? markers : units;
    const nearby = anchors?.find({ x: c.x - radius, y: c.y - radius, width: 2 * radius, height: 2 * radius },
      ({ symbol }) => Math.hypot(symbol.x - c.x, symbol.y - c.y) < radius);
    if (nearby) {
      nearby.members.push(c);
    } else {
      const group = { symbol: c, members: [c], focus: c, badge: "" };
      groups.push(group);
      anchors?.add({ x: c.x, y: c.y, width: 0, height: 0 }, group);
    }
  }
  for (const group of groups) {
    group.focus = group.members.find(c => c.key === selected) ?? group.symbol;
    if (group.symbol.kind !== "player") group.symbol = group.focus;
    group.badge = stackBadge(group);
    const box = symbolBox(group);
    if (box.width && box.height) reserve(box);
  }
  groups.sort((a, b) => Number(b.focus.key === selected) - Number(a.focus.key === selected));
  for (const group of groups) {
    const { focus, symbol } = group;
    const { labelWidth: w, labelHeight: h } = focus;
    if (!w || !h || (focus.key !== selected && !allowLabel(focus, mode, detail))) continue;
    const box = symbolBox(group);
    const left = box.x - w - 5, right = box.x + box.width + 5;
    const above = box.y - h - 5, below = box.y + box.height + 5;
    const midX = symbol.x - w / 2, midY = symbol.y - h / 2;
    const options: [number, number][] = [[right, midY]];
    // Keep additional information on the right, above the higher formation text.
    if (focus.kind === "metis") options.push([right, symbol.y - h]);
    options.push([left, midY], [midX, above], [midX, below],
      [right, above], [left, above], [right, below], [left, below]);
    for (const [x, y] of options) {
      const label = { x: Math.round(x), y: Math.round(y), width: w, height: h };
      const padded = { x: label.x - 2, y: label.y - 2, width: w + 4, height: h + 4 };
      if (padded.x < viewport.x || padded.y < viewport.y
        || padded.x + padded.width > viewport.x + viewport.width
        || padded.y + padded.height > viewport.y + viewport.height
        || occupied.find(padded, other => intersects(other, padded))) continue;
      group.label = label;
      reserve(label);
      break;
    }
  }
  return groups;
}
