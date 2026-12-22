import { entityDisplayCategory } from "./bft-layout";
import type { TacticalEntity } from "./protocol";

const LABEL_COLLATOR = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base"
});

export function sortTacticalEntitiesByLabel(
  entities: readonly TacticalEntity[]
): TacticalEntity[] {
  return [...entities].sort((left, right) =>
    LABEL_COLLATOR.compare(left.label, right.label)
      || left.id.localeCompare(right.id)
  );
}

// Count the unstacked cTab inventory. Each group or vehicle is one contact
// regardless of its crew size. The local arrow has its own layer.
export function buildUnitRoster(entities: readonly TacticalEntity[]) {
  const contacts = entities.filter(entity => entity.kind !== "player");
  const members: TacticalEntity[] = [];
  const groups: TacticalEntity[] = [];
  const vehicles: TacticalEntity[] = [];
  const sections = { member: members, group: groups, vehicle: vehicles };
  for (const entity of sortTacticalEntitiesByLabel(contacts.filter(entity => entity.is_ai !== true))) {
    sections[entityDisplayCategory(entity)].push(entity);
  }
  return { members, playerUnits: [...members, ...groups, ...vehicles], total: contacts.length };
}
