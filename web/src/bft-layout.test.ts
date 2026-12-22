import { describe, expect, it } from "vitest";
import { detailForScale, layoutContacts, metisTextBounds, type Contact, type ContactKind } from "./bft-layout";
import { distanceTo } from "./bft-display";

const viewport = { x: 0, y: 0, width: 800, height: 500 };

function contact(kind: ContactKind, x = 400, y = 250, key = String(kind)): Contact {
  return {
    key, kind, ai: false, priority: 0, x, y, radiusX: 15, radiusY: 15,
    labelWidth: kind === "player" ? 0 : 80, labelHeight: 22
  };
}

describe("BFT layout", () => {
  it("uses physical scale rather than raw Leaflet zoom for detail", () => {
    expect([0.1, 0.5, 1, 2, 8].map(detailForScale)).toEqual([
      "overview", "overview", "mixed", "close", "close"
    ]);
  });

  it("shows free Adaptive marker names across the 100 m and 50 m scales", () => {
    const markers = [contact("arma", 120), contact("metis", 300), contact("area", 480), contact("ctab", 660)];
    // On Abel the 64 px scale bar covers 100 m or 50 m on adjacent zoom levels.
    for (const scale of [0.16, 0.64, 1.28, 2.56]) {
      const items = layoutContacts(markers, viewport, [], "Adaptive", detailForScale(scale), null);
      expect(items.filter(item => item.label)).toHaveLength(markers.length);
    }
  });

  it("moves an overview marker name away from a group and hides it only when blocked", () => {
    const enemy = contact("arma", 340, 250, "Enemy");
    const contacts = [enemy, contact("group", 400)];
    const items = layoutContacts(contacts, viewport, [], "Adaptive", "overview", null);
    expect(items[0]?.symbol.kind).toBe("group");
    expect(items[0]?.label?.x).toBe(420);
    expect(items[1]?.label?.x).toBe(240);
    const blocked = layoutContacts([enemy], viewport, [viewport], "Adaptive", "overview", null);
    expect(blocked[0]?.label).toBeUndefined();
    expect(layoutContacts([enemy], viewport, [], "Squad", "overview", null)[0]?.label).toBeUndefined();
  });

  it("protects the player from a nearby Arma tooltip by moving it to the left", () => {
    const rally = contact("arma", 344);
    const result = layoutContacts([rally, contact("player")], viewport, [], "Adaptive", "mixed", null);
    expect(result[1]?.label).toEqual({ x: 244, y: 239, width: 80, height: 22 });
  });

  it("tries vertical positions before suppressing the name and respects controls and edges", () => {
    const item = contact("group", 16);
    const blocked = [{ x: 32, y: 235, width: 120, height: 30 }];
    expect(layoutContacts([item], viewport, blocked, "Command", "mixed", null)[0]?.label?.y).toBeLessThan(230);
    expect(layoutContacts([item], viewport, [viewport], "Command", "mixed", null)[0]?.label).toBeUndefined();
  });

  it("keeps squad members ahead of AI and reveals AI names at close scale", () => {
    const input = [{ ...contact("group", 370), ai: true }, contact("member")];
    const mixed = layoutContacts(input, viewport, [], "Adaptive", "mixed", null);
    expect(mixed.map(item => item.symbol.kind)).toEqual(["member", "group"]);
    expect(mixed.map(item => !!item.label)).toEqual([true, false]);
    const close = layoutContacts(input, viewport, [], "Adaptive", "close", null);
    expect(close.every(item => item.label)).toBe(true);
  });

  it("keeps player and squad icons at overview while limiting names", () => {
    const contacts = [contact("player"), contact("member", 100), contact("group", 230),
      contact("ctab", 530), contact("vehicle", 690)];
    const items = layoutContacts(contacts, viewport, [], "Adaptive", "overview", null);
    expect(items).toHaveLength(5);
    expect(items.filter(item => item.label).map(item => item.symbol.kind)).toEqual(["group", "vehicle", "ctab"]);
  });

  it("distinguishes squad and command priorities and promotes a manual selection", () => {
    const input = [contact("group"), contact("member"), contact("vehicle")];
    const squad = layoutContacts(input, viewport, [], "Squad", "mixed", null);
    const command = layoutContacts(input, viewport, [], "Command", "mixed", null);
    const selected = layoutContacts(input, viewport, [], "Command", "mixed", "member");
    expect(squad[0]?.symbol.kind).toBe("member");
    expect(command[0]?.symbol.kind).toBe("group");
    expect(selected[0]?.symbol.kind).toBe("member");
    expect(selected[0]?.members).toEqual(command[0]?.members);
    expect(selected[0]?.label).toBeDefined();
    expect(layoutContacts([input[0]!, contact("member", 500)], viewport, [], "Squad", "mixed", null)).toHaveLength(2);
  });

  it("keeps the player on top even when selecting a co-located vehicle", () => {
    const group = layoutContacts([contact("vehicle"), contact("player")], viewport, [], "Command", "mixed", "vehicle")[0]!;
    expect(group.symbol.kind).toBe("player");
    expect(group.focus.kind).toBe("vehicle");
    expect(group.label).toBeDefined();
  });

  it.each(["overview", "mixed", "close"] as const)("only stacks nearly coincident units at %s detail", detail => {
    const radius = { overview: 10, mixed: 8, close: 6 }[detail];
    const input = [contact("player", 64), contact("member", 64 - radius + 1), contact("group", 64 + radius)];
    const placements = layoutContacts(input, viewport, [], "Adaptive", detail, null);
    expect(placements.map(p => [p.symbol.kind, p.badge])).toEqual([["player", "+1"], ["group", ""]]);
    const diagonal = [contact("vehicle", 64), contact("member", 64 + radius - 1, 250 + radius - 1)];
    expect(layoutContacts(diagonal, viewport, [], "Command", detail, null)).toHaveLength(2);
  });

  it("separates six neighbors from the player at the 100 m scale and keeps their true positions", () => {
    const neighbors = Array.from({ length: 6 }, (_, i) => {
      const angle = Math.PI * i / 3;
      return contact("member", 400 + Math.round(14 * Math.cos(angle)), 250 + Math.round(14 * Math.sin(angle)), "m" + i);
    });
    const input = [contact("player"), ...neighbors];
    const items = layoutContacts(input, viewport, [], "Adaptive", detailForScale(0.5), null);
    expect(items.map(item => item.symbol)).toEqual(input);
    expect(items.every(item => !item.badge)).toBe(true);
  });

  it("keeps objectives and cTab points out of unit badges and selection cycles", () => {
    const input = [contact("player"), contact("group"), contact("arma"), contact("ctab")];
    const items = layoutContacts(input, viewport, [], "Adaptive", "overview", "group");
    expect(items.map(item => item.members.map(c => c.kind))).toEqual([["player", "group"], ["ctab", "arma"]]);
    expect(items.map(item => item.badge)).toEqual(["+1", "+1"]);
    expect(items.every(item => item.label)).toBe(true);
    const single = layoutContacts([contact("member"), contact("arma")], viewport, [], "Squad", "mixed", null);
    expect(single.map(item => item.badge)).toEqual(["", ""]);
  });

  it("reserves label space for the full mixed stack count and identifies hidden AI", () => {
    const input = [contact("group"), contact("vehicle"), { ...contact("member"), ai: true }];
    const result = layoutContacts(input, viewport, [], "Command", "mixed", null)[0]!;
    expect(result.badge).toBe("+2 · 1 AI");
    expect(result.label?.x).toBeGreaterThan(470);
    const selected = layoutContacts(input, viewport, [], "Command", "mixed", "member")[0]!;
    expect(selected.badge).toBe("+2");
  });

  it.each([0.8, 1.2, 2])("fits Metis additional information above the right-hand designation at scale %s", scale => {
    const text = { ...contact("metis"), radiusX: 16 * scale, radiusY: 16 * scale, labelWidth: 40 };
    const left = metisTextBounds("mts_alphanum_lb_2_S", text.x, text.y, 256 * scale, 0)!;
    const right = metisTextBounds("mts_alphanum_rb_3_L", text.x, text.y, 256 * scale, 0)!;
    const placed = layoutContacts([text], viewport, [left, right], "Adaptive", "overview", null)[0]!.label!;
    expect(placed.x).toBeGreaterThan(text.x + text.radiusX);
    expect(placed.y + placed.height).toBeLessThan(right.y);
    const cleared = layoutContacts([text], viewport, [left], "Adaptive", "overview", null)[0]!.label!;
    expect(cleared.y).toBe(text.y - text.labelHeight / 2);
  });

  it("reserves Metis character slots, punctuation and date groups without blocking the transparent canvas", () => {
    const bounds = (type: string, direction = 0) => metisTextBounds(type, 0, 0, 256, direction);
    expect(bounds("mts_alphanum_lb_2_S")).toEqual({ x: -34, y: 4, width: 18, height: 14 });
    expect(bounds("MTS_SPECIAL_RB_5_DOT")).toEqual({ x: 16, y: 4, width: 36, height: 14 });
    expect(bounds("mts_dtg_2_jan")).toEqual({ x: -46, y: -18, width: 30, height: 14 });
    expect(bounds("mts_alphanum_rb_0_C", 90)?.x).toBeCloseTo(-18);
    expect(bounds("mts_alphanum_rb_0_C", 90)?.y).toBeCloseTo(16);
    expect(bounds("mts_red_frameshape")).toBeUndefined();
    expect(bounds("mts_special_textmarker")).toBeUndefined();
  });

  it("keeps all Metis components independent while ranking overlapping Arma icons", () => {
    const input = [contact("metis"), contact("metis", 400, 250, "modifier"),
      contact("arma"), { ...contact("arma", 400, 250, "higher"), priority: 0.25 }];
    const result = layoutContacts(input, viewport, [], "Adaptive", "mixed", null);
    expect(result).toHaveLength(3);
    expect(result.find(item => item.members.length === 2)?.symbol.key).toBe("higher");
  });

  it("handles dense stacks without losing any contact records", () => {
    const input = Array.from({ length: 2048 }, (_, i) => contact("group", 400, 250, "g" + i));
    const result = layoutContacts(input, viewport, [], "Command", "mixed", "g99");
    expect(result).toHaveLength(1);
    expect(result[0]?.members).toHaveLength(input.length);
    expect(result[0]?.symbol.key).toBe("g99");
  });

  it("does not display distance without a player fix", () => {
    expect(distanceTo(undefined, { x: 2, y: 3 })).toBe("");
  });
});
