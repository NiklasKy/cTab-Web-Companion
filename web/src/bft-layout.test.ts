import { describe, expect, it } from "vitest";
import { detailForScale, layoutContacts, type Contact, type ContactKind } from "./bft-layout";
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

  it("reserves label space for the full mixed stack count and identifies hidden AI", () => {
    const input = [contact("group"), contact("vehicle"), { ...contact("member"), ai: true }];
    const result = layoutContacts(input, viewport, [], "Command", "mixed", null)[0]!;
    expect(result.badge).toBe("+2 · 1 AI");
    expect(result.label?.x).toBeGreaterThan(470);
    const selected = layoutContacts(input, viewport, [], "Command", "mixed", "member")[0]!;
    expect(selected.badge).toBe("+2");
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
