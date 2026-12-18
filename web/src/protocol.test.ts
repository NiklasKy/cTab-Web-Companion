import { describe, expect, it } from "vitest";
import { parseSnapshotEnvelope, parseTacticalEnvelope } from "./protocol";

const fixture = {
  protocol_version: 1,
  session_id: "phase1-session",
  sequence: 1,
  type: "session_snapshot",
  payload: {
    mission_name: "Synthetic",
    ctab_edition: "original",
    capabilities: { map: true, own_position: true, bft: true },
    terrain: { world_name: "Synthetic_Altis", display_name: "Grid", world_size: 30_720 },
    entities: [{
      id: "player",
      label: "You",
      kind: "player",
      position: { x: 100, y: 200 },
      direction: 90,
      side: "west",
      color: "#155a93",
      icon_path: "",
      overlay_icon_path: ""
    }],
    markers: [{
      id: "objective",
      label: "Objective",
      kind: "icon",
      position: { x: 300, y: 400 },
      direction: 0,
      color: "#fff",
      alpha: 1,
      marker_type: "mil_objective",
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\military\\objective_CA.paa",
      overlay_icon_path: "",
      brush: "Solid",
      size: { x: 1, y: 1 },
      polyline: [],
      channel: 0
    }]
  }
};

describe("snapshot parser", () => {
  it("keeps configured grid offsets and ignores unusable or missing optional levels", () => {
    const grid = {
      offset_x: 25, offset_y: 8000, levels: [{ step_x: 200, step_y: -100, format_x: "00", format_y: "000" }]
    };
    const read = (config: unknown) => parseSnapshotEnvelope({
      ...fixture, payload: { ...fixture.payload, terrain: { ...fixture.payload.terrain, grid: config } }
    })?.payload.terrain;
    expect(read(grid)?.grid).toEqual(grid);
    expect(read(undefined)).toEqual(fixture.payload.terrain);
    expect(read({ ...grid, offset_x: Infinity })).toEqual(fixture.payload.terrain);
    expect(read({ ...grid, levels: [{ ...grid.levels[0], step_y: 0 }] })).toEqual(fixture.payload.terrain);
  });

  it("preserves configured marker sizes in snapshots and deltas with a vanilla legacy default", () => {
    expect(parseSnapshotEnvelope(fixture)?.payload.markers[0]?.icon_size).toBe(32);
    const marker = { ...fixture.payload.markers[0]!, icon_size: 256 };
    expect(parseSnapshotEnvelope({ ...fixture, payload: { ...fixture.payload, markers: [marker] } })?.payload.markers[0]?.icon_size).toBe(256);
    const delta = parseTacticalEnvelope({ ...fixture, type: "marker_delta", payload: { updated: [marker], removed: [] } });
    if (delta?.type !== "marker_delta") throw new Error("marker update rejected");
    expect(delta.payload.updated[0]?.icon_size).toBe(256);
    for (const iconSize of [null, "256", -1, 0, 1025, Infinity, NaN]) {
      expect(parseSnapshotEnvelope({ ...fixture, payload: { ...fixture.payload, markers: [{ ...marker, icon_size: iconSize }] } })).toBeNull();
    }
  });

  it("reads signed Arma priorities in snapshots and deltas and defaults legacy markers to zero", () => {
    expect(parseSnapshotEnvelope(fixture)?.payload.markers[0]?.draw_priority).toBe(0);
    const delta = (priority: unknown) => parseTacticalEnvelope({
      ...fixture, type: "marker_delta",
      payload: { updated: [{ ...fixture.payload.markers[0], draw_priority: priority }], removed: [] }
    });
    const parsed = delta(-1.25);
    if (parsed?.type !== "marker_delta") throw new Error("Missing marker delta");
    expect(parsed.payload.updated[0]?.draw_priority).toBe(-1.25);
    for (const invalid of ["2", null, Infinity, NaN]) expect(delta(invalid)).toBeNull();
  });

  it("bounds split-snapshot counts and rejects incomplete or undersized count metadata", () => {
    for (const snapshotCounts of [
      null, {}, { entities: -1, markers: 1 }, { entities: 0, markers: 1 },
      { entities: 2049, markers: 1 }, { entities: 1, markers: 4097 },
      { entities: "1", markers: 1 }, { entities: 1, markers: 1.5 }
    ]) {
      expect(parseSnapshotEnvelope({
        ...fixture, payload: { ...fixture.payload, snapshot_counts: snapshotCounts }
      })).toBeNull();
    }
    expect(parseSnapshotEnvelope({
      ...fixture, payload: { ...fixture.payload, snapshot_counts: { entities: 2048, markers: 4096 } }
    })?.payload.snapshot_counts).toEqual({ entities: 2048, markers: 4096 });
  });

  it.each([true, false])("preserves AI classification %s in snapshots and entity deltas", (isAi) => {
    const contact = { ...fixture.payload.entities[0]!, kind: "bft_unit", is_ai: isAi };
    const parsed = parseSnapshotEnvelope({
      ...fixture, payload: { ...fixture.payload, entities: [contact] }
    });
    expect(parsed?.payload.entities[0]?.is_ai).toBe(isAi);
    const delta = parseTacticalEnvelope({
      ...fixture, type: "entity_delta", payload: { updated: [contact], removed: [] }
    });
    expect(delta?.type).toBe("entity_delta");
    if (delta?.type === "entity_delta") expect(delta.payload.updated[0]?.is_ai).toBe(isAi);
  });

  it("keeps legacy contacts visible and rejects non-boolean AI classification", () => {
    expect(parseSnapshotEnvelope(fixture)?.payload.entities[0]?.is_ai).toBe(false);
    for (const isAi of ["false", "true", 0, 1, null, {}]) {
      const contact = { ...fixture.payload.entities[0]!, is_ai: isAi };
      expect(parseSnapshotEnvelope({
        ...fixture, payload: { ...fixture.payload, entities: [contact] }
      })).toBeNull();
      expect(parseTacticalEnvelope({
        ...fixture, type: "entity_delta", payload: { updated: [contact], removed: [] }
      })).toBeNull();
    }
  });

  it("accepts the phase 1 fixture", () => {
    expect(parseSnapshotEnvelope(fixture)?.payload.entities).toHaveLength(1);
  });

  it("accepts the 60th Solar AuxMod cTab edition", () => {
    const solarFixture = structuredClone(fixture);
    solarFixture.payload.ctab_edition = "solar_60th";
    expect(parseSnapshotEnvelope(solarFixture)?.payload.ctab_edition).toBe("solar_60th");
  });

  it("rejects an unsupported protocol version", () => {
    expect(parseSnapshotEnvelope({ ...fixture, protocol_version: 99 })).toBeNull();
  });

  it("rejects non-finite coordinates", () => {
    const invalid = structuredClone(fixture);
    invalid.payload.entities[0]!.position.x = Number.NaN;
    expect(parseSnapshotEnvelope(invalid)).toBeNull();
  });

  it("defaults missing capabilities to no access and rejects malformed capability values", () => {
    const legacy = structuredClone(fixture) as unknown as {
      payload: { capabilities?: unknown };
    };
    delete legacy.payload.capabilities;
    expect(parseSnapshotEnvelope(legacy)?.payload.capabilities).toEqual({
      map: false,
      own_position: false,
      bft: false
    });

    const malformed = structuredClone(fixture) as unknown as {
      payload: { capabilities: { map: unknown } };
    };
    malformed.payload.capabilities.map = "yes";
    expect(parseSnapshotEnvelope(malformed)).toBeNull();
  });

  it("canonicalizes duplicate entity and marker identifiers", () => {
    const duplicated = structuredClone(fixture);
    duplicated.payload.entities.push({
      ...duplicated.payload.entities[0]!,
      label: "Updated player",
      position: { x: 900, y: 800 }
    });
    duplicated.payload.markers.push({
      ...duplicated.payload.markers[0]!,
      label: "Updated objective"
    });

    const parsed = parseSnapshotEnvelope(duplicated);
    expect(parsed?.payload.entities).toHaveLength(1);
    expect(parsed?.payload.entities[0]?.label).toBe("Updated player");
    expect(parsed?.payload.markers).toHaveLength(1);
    expect(parsed?.payload.markers[0]?.label).toBe("Updated objective");
  });

  it("accepts empty marker text and parses deltas", () => {
    const markerFixture = structuredClone(fixture);
    markerFixture.payload.markers[0]!.label = "";
    expect(parseSnapshotEnvelope(markerFixture)).not.toBeNull();

    expect(parseTacticalEnvelope({
      protocol_version: 1,
      session_id: "phase1-session",
      sequence: 2,
      type: "position_delta",
      payload: { updated: [{ id: "player", position: { x: 500, y: 600 }, direction: 180 }], removed: [] }
    })?.type).toBe("position_delta");

    expect(parseTacticalEnvelope({
      protocol_version: 1,
      session_id: "phase1-session",
      sequence: 3,
      type: "entity_delta",
      payload: { updated: [fixture.payload.entities[0]], removed: [] }
    })?.type).toBe("entity_delta");
  });
});
