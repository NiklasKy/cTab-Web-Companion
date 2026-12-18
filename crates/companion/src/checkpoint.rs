use ctab_web_protocol::{Envelope, SessionSnapshot, TacticalMessage};
use std::collections::HashMap;
use std::time::{Duration, Instant};

/// Keep the last published inventory intact until a bounded checkpoint is complete.
/// Movement and heartbeats continue while inventory chunks are assembled.
#[derive(Debug, Default)]
pub(crate) struct CheckpointAssembler {
    pending: Option<(Envelope, Instant)>,
}

impl CheckpointAssembler {
    pub(crate) fn push(&mut self, envelope: Envelope) -> Option<Envelope> {
        if let TacticalMessage::SessionSnapshot(snapshot) = &envelope.message {
            self.pending = None;
            if snapshot.snapshot_counts.is_none() {
                return Some(envelope);
            }
            self.pending = Some((envelope, Instant::now()));
            return self.take_complete();
        }
        let Some((pending, started)) = self.pending.as_mut() else {
            return Some(envelope);
        };
        if envelope.session_id != pending.session_id || envelope.sequence <= pending.sequence {
            return None;
        }
        // A missing chunk must never commit a partial inventory. The next snapshot
        // replaces the abandoned checkpoint, while live movement remains available.
        let expired = started.elapsed() > Duration::from_secs(15);
        let TacticalMessage::SessionSnapshot(snapshot) = &mut pending.message else {
            unreachable!()
        };
        pending.sequence = envelope.sequence;
        match &envelope.message {
            TacticalMessage::EntityDelta(delta) if !expired => {
                merge(
                    &mut snapshot.entities,
                    &delta.updated,
                    &delta.removed,
                    |entity| &entity.id,
                );
            }
            TacticalMessage::MarkerDelta(delta) if !expired => {
                merge(
                    &mut snapshot.markers,
                    &delta.updated,
                    &delta.removed,
                    |marker| &marker.id,
                );
            }
            TacticalMessage::EntityDelta(_) | TacticalMessage::MarkerDelta(_) => return None,
            TacticalMessage::PositionDelta(delta) => {
                for update in &delta.updated {
                    if let Some(entity) = snapshot
                        .entities
                        .iter_mut()
                        .find(|entity| entity.id == update.id)
                    {
                        entity.position = update.position;
                        entity.direction = update.direction;
                    }
                }
                return Some(envelope);
            }
            TacticalMessage::Heartbeat(_) | TacticalMessage::Error(_) => return Some(envelope),
            TacticalMessage::SessionSnapshot(_) => unreachable!(),
        }
        // Bounds are checked before this state reaches the published inventory.
        if snapshot.entities.len() > ctab_web_protocol::MAX_ENTITIES
            || snapshot.markers.len() > ctab_web_protocol::MAX_MARKERS
        {
            *started = Instant::now() - Duration::from_secs(16);
            snapshot.entities.clear();
            snapshot.markers.clear();
            return None;
        }
        self.take_complete()
    }

    fn take_complete(&mut self) -> Option<Envelope> {
        let (envelope, _) = self.pending.as_ref()?;
        let TacticalMessage::SessionSnapshot(snapshot) = &envelope.message else {
            unreachable!()
        };
        if !complete(snapshot) {
            return None;
        }
        let (mut envelope, _) = self.pending.take()?;
        if let TacticalMessage::SessionSnapshot(snapshot) = &mut envelope.message {
            snapshot.snapshot_counts = None;
        }
        Some(envelope)
    }
}

fn complete(snapshot: &SessionSnapshot) -> bool {
    snapshot.snapshot_counts.is_some_and(|counts| {
        snapshot.entities.len() == counts.entities && snapshot.markers.len() == counts.markers
    })
}

fn merge<T: Clone>(
    items: &mut Vec<T>,
    updated: &[T],
    removed: &[String],
    id: impl Fn(&T) -> &String,
) {
    items.retain(|item| !removed.contains(id(item)));
    let mut indices: HashMap<String, usize> = items
        .iter()
        .enumerate()
        .map(|(index, item)| (id(item).clone(), index))
        .collect();
    for item in updated {
        if let Some(index) = indices.get(id(item)).copied() {
            items[index] = item.clone();
        } else {
            indices.insert(id(item).clone(), items.len());
            items.push(item.clone());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ctab_web_protocol::{MarkerDelta, SnapshotCounts, synthetic_snapshot};

    fn split_fixture() -> (Envelope, Envelope) {
        let mut base = synthetic_snapshot();
        let TacticalMessage::SessionSnapshot(snapshot) = &mut base.message else {
            unreachable!()
        };
        let markers = std::mem::take(&mut snapshot.markers);
        snapshot.snapshot_counts = Some(SnapshotCounts {
            entities: snapshot.entities.len(),
            markers: markers.len(),
        });
        let mut chunk = base.clone();
        chunk.sequence += 1;
        chunk.message = TacticalMessage::MarkerDelta(MarkerDelta {
            updated: markers,
            removed: Vec::new(),
        });
        (base, chunk)
    }

    #[test]
    fn commits_only_complete_checkpoints_and_strips_transport_counts() {
        let (base, chunk) = split_fixture();
        let mut assembler = CheckpointAssembler::default();
        assert!(assembler.push(base).is_none());
        let complete = assembler.push(chunk).unwrap();
        let TacticalMessage::SessionSnapshot(snapshot) = complete.message else {
            unreachable!()
        };
        assert_eq!(snapshot.markers.len(), 1);
        assert_eq!(snapshot.entities.len(), 2);
        assert!(snapshot.snapshot_counts.is_none());
    }

    #[test]
    fn duplicate_chunks_cannot_complete_and_new_snapshots_revoke_pending_state() {
        let (mut base, chunk) = split_fixture();
        let TacticalMessage::SessionSnapshot(snapshot) = &mut base.message else {
            unreachable!()
        };
        snapshot.snapshot_counts.as_mut().unwrap().markers = 2;
        let mut assembler = CheckpointAssembler::default();
        assert!(assembler.push(base).is_none());
        assert!(assembler.push(chunk.clone()).is_none());
        assert!(assembler.push(chunk).is_none());
        let mut revoked = synthetic_snapshot();
        revoked.sequence = 10;
        let TacticalMessage::SessionSnapshot(snapshot) = &mut revoked.message else {
            unreachable!()
        };
        snapshot.capabilities = Default::default();
        snapshot.entities.clear();
        snapshot.markers.clear();
        assert_eq!(assembler.push(revoked.clone()), Some(revoked));
        assert!(assembler.pending.is_none());
    }

    #[test]
    fn expired_or_foreign_chunks_do_not_publish_partial_state() {
        let (base, chunk) = split_fixture();
        let mut assembler = CheckpointAssembler::default();
        assembler.push(base);
        let mut foreign = chunk.clone();
        foreign.session_id = "another-session".into();
        assert!(assembler.push(foreign).is_none());
        assembler.pending.as_mut().unwrap().1 = Instant::now() - Duration::from_secs(16);
        assert!(assembler.push(chunk).is_none());
    }
}
