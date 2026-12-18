import { describe, expect, it, vi } from "vitest";
import { CheckpointAssembler } from "./checkpoint";
import type { SnapshotEnvelope, TacticalEnvelope, TacticalMarker } from "./protocol";

const marker: TacticalMarker = {
  id: "marker-1", label: "Objective", kind: "icon", position: { x: 10, y: 20 },
  direction: 0, color: "#cc1111", alpha: 1, marker_type: "mil_dot", icon_path: "",
  overlay_icon_path: "", brush: "Border", size: { x: 1, y: 1 }, polyline: [], channel: 0
};
const base: SnapshotEnvelope = {
  protocol_version: 1, session_id: "checkpoint", sequence: 1, type: "session_snapshot",
  payload: {
    mission_name: "Checkpoint", ctab_edition: "original",
    capabilities: { map: true, own_position: true, bft: true },
    terrain: { world_name: "Altis", display_name: "Altis", world_size: 30720 },
    entities: [], markers: [], snapshot_counts: { entities: 0, markers: 2 }
  }
};
function chunk(sequence: number, markers: TacticalMarker[], session = "checkpoint"): TacticalEnvelope {
  return { protocol_version: 1, session_id: session, sequence, type: "marker_delta", payload: { updated: markers, removed: [] } };
}

describe("atomic inventory checkpoints", () => {
  it("publishes only after every unique ID arrives and removes the transport counts", () => {
    const assembler = new CheckpointAssembler();
    expect(assembler.push(base)).toBeNull();
    expect(assembler.push(chunk(2, [marker]))).toBeNull();
    expect(assembler.push(chunk(3, [marker]))).toBeNull();
    expect(assembler.push(chunk(4, [{ ...marker, id: "marker-2" }], "foreign"))).toBeNull();
    const complete = assembler.push(chunk(4, [{ ...marker, id: "marker-2" }]));
    if (complete?.type !== "session_snapshot") throw new Error("checkpoint missing");
    expect(complete.payload.markers.map(item => item.id)).toEqual(["marker-1", "marker-2"]);
    expect(complete.payload.snapshot_counts).toBeUndefined();
  });

  it("passes movement through and abandons incomplete data when access is revoked", () => {
    const assembler = new CheckpointAssembler();
    assembler.push(base);
    const movement: TacticalEnvelope = {
      protocol_version: 1, session_id: "checkpoint", sequence: 2, type: "position_delta",
      payload: { updated: [], removed: [] }
    };
    expect(assembler.push(movement)).toBe(movement);
    const reset = { ...base, sequence: 5, payload: { ...base.payload } };
    delete reset.payload.snapshot_counts;
    reset.payload.capabilities = { map: false, own_position: false, bft: false };
    expect(assembler.push(reset)).toBe(reset);
  });

  it("does not commit a timed out checkpoint when a missing chunk arrives late", () => {
    const assembler = new CheckpointAssembler();
    const clock = vi.spyOn(performance, "now");
    clock.mockReturnValue(0);
    assembler.push(base);
    clock.mockReturnValue(16000);
    expect(assembler.push(chunk(2, [marker, { ...marker, id: "marker-2" }]))).toBeNull();
    clock.mockRestore();
  });
});
