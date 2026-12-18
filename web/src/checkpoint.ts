import { applyEnvelope, type LiveState } from "./live-state";
import type { SnapshotEnvelope, TacticalEnvelope } from "./protocol";

/** Assemble bounded snapshot chunks without exposing an empty intermediate inventory. */
export class CheckpointAssembler {
  #pending: {
    state: LiveState;
    counts: { entities: number; markers: number };
    started: number;
  } | null = null;

  public push(envelope: TacticalEnvelope): TacticalEnvelope | null {
    if (envelope.type === "session_snapshot") {
      this.#pending = null;
      const counts = envelope.payload.snapshot_counts;
      if (counts === undefined) return envelope;
      const state = applyEnvelope(null, envelope);
      if (state === null) return null;
      this.#pending = { state, counts, started: performance.now() };
    } else {
      const pending = this.#pending;
      if (pending === null) return envelope;
      if (envelope.session_id !== pending.state.sessionId || envelope.sequence <= pending.state.sequence) return null;
      if (performance.now() - pending.started > 15_000) {
        return envelope.type === "position_delta" ? envelope : null;
      }
      const state = applyEnvelope(pending.state, envelope);
      if (state !== null) pending.state = state;
      if (envelope.type === "position_delta") return envelope;
    }
    const pending = this.#pending;
    if (pending === null
      || pending.state.snapshot.entities.length !== pending.counts.entities
      || pending.state.snapshot.markers.length !== pending.counts.markers) return null;
    const payload = { ...pending.state.snapshot };
    delete payload.snapshot_counts;
    const completed: SnapshotEnvelope = {
      protocol_version: envelope.protocol_version,
      session_id: pending.state.sessionId,
      sequence: pending.state.sequence,
      type: "session_snapshot",
      payload
    };
    this.#pending = null;
    return completed;
  }
}
