import { describe, expect, it } from "vitest";
import { buildUnitRoster, sortTacticalEntitiesByLabel } from "./panel";
import type { TacticalEntity } from "./protocol";

function entity(id: string, label: string): TacticalEntity {
  return {
    id,
    label,
    kind: "bft_unit",
    position: { x: 0, y: 0 },
    direction: 0,
    side: "west",
    color: "#155a93",
    icon_path: "",
    overlay_icon_path: ""
  };
}

describe("unit panel ordering", () => {
  it("counts each player contact once even when all six squadmates share the player's position", () => {
    const members = Array.from({ length: 6 }, (_, index) =>
      entity("ctab-original-unit:1:" + index, "Member " + (index + 1)));
    const vehicle = { ...entity("ctab-original-vehicle:1:1", "Vulkan Actual"), kind: "bft_vehicle" as const };
    const roster = buildUnitRoster([
      { ...entity("player-local", "You"), kind: "player" }, vehicle, ...members
    ]);
    expect(roster.members).toEqual(members);
    expect(roster.playerUnits).toEqual([...members, vehicle]);
    expect(roster.total).toBe(7);
  });

  it("keeps groups and vehicles as single contacts and counts AI only on the unit layer", () => {
    const member = entity("ctab-devastator-unit:1:7", "Zulu");
    const group = entity("ctab-solar_60th-group:1:12", "Alpha 2-4");
    const other = { ...entity("ctab-original-group:1:13", "Alpha 2-3"), is_ai: false };
    const vehicle = { ...entity("ctab-original-vehicle:1:2", "Able"), kind: "bft_vehicle" as const };
    const bots = [member, group, vehicle].map(unit => ({ ...unit, id: unit.id + "0", is_ai: true }));
    const roster = buildUnitRoster([vehicle, group, ...bots, other, member]);
    expect(roster.members).toEqual([member]);
    expect(roster.playerUnits).toEqual([member, other, group, vehicle]);
    expect(roster.total).toBe(7);
    expect(buildUnitRoster(bots)).toEqual({ members: [], playerUnits: [], total: 3 });
  });

  it("sorts labels alphabetically and uses natural number ordering", () => {
    const source = [
      entity("3", "Sabre-1"),
      entity("2", "Alpha 10"),
      entity("1", "alpha 2")
    ];

    expect(sortTacticalEntitiesByLabel(source).map((item) => item.label))
      .toEqual(["alpha 2", "Alpha 10", "Sabre-1"]);
    expect(source.map((item) => item.label))
      .toEqual(["Sabre-1", "Alpha 10", "alpha 2"]);
  });
});
