import L from "leaflet";
import {
  detailForScale, displayOverlayPath, entityDisplayCategory, layoutContacts, markerCategory, metisTextBounds,
  type Box, type Contact, type ContactKind, type DisplayMode
} from "./bft-layout";
import type { Point2, SessionSnapshot, TacticalEntity, TacticalMarker } from "./protocol";

export interface Selection {
  key: string;
  name: string;
  category: ContactKind;
  ai: boolean;
  range: string;
  index: number;
  count: number;
}

export function distanceTo(player: TacticalEntity | undefined, point: Point2): string {
  if (!player) return "";
  const metres = Math.hypot(player.position.x - point.x, player.position.y - point.y);
  return metres >= 1000 ? (metres / 1000).toFixed(1) + " km" : Math.round(metres) + " m";
}

interface Visual {
  source: TacticalMarker | TacticalEntity;
  contact: Contact;
  host: HTMLElement | null;
  button: HTMLButtonElement | null;
  label: HTMLElement | null;
}

function category(source: TacticalMarker | TacticalEntity): ContactKind {
  if ("marker_type" in source) return markerCategory(source);
  return source.kind === "player" ? "player" : entityDisplayCategory(source);
}

const names: Record<ContactKind, string> = {
  player: "You", group: "Group", member: "Squad", vehicle: "Vehicle",
  ctab: "cTab", arma: "Arma", metis: "Metis", area: "Area / line"
};

export class BftDisplay {
  mode: DisplayMode = "Adaptive";
  #selected: string | null = null;
  readonly #cycles = new Map<string, string[]>();
  readonly #buttonKeys = new WeakMap<HTMLButtonElement, string>();

  constructor(
    private readonly refresh: () => void,
    private readonly notify: (selection: Selection | null) => void
  ) {}

  select(key: string | null): void {
    this.#selected = key;
    this.refresh();
  }

  next(key = this.#selected): void {
    if (key === null) return;
    const keys = this.#cycles.get(key);
    if (!keys?.length) return;
    const index = this.#selected === null ? -1 : keys.indexOf(this.#selected);
    this.select(keys.length === 1 && index === 0 ? null : keys[(index + 1) % keys.length]!);
  }

  // A 30 px hit area can span several independent symbols. Honor a direct
  // badge click, otherwise pick the closest center under the pointer.
  #pointerTarget(event: MouseEvent, fallback: string): string {
    if (!event.detail) return fallback;
    const { clientX: x, clientY: y } = event;
    let best = fallback, distance = Infinity;
    for (const button of document.elementsFromPoint(x, y)) {
      if (!(button instanceof HTMLButtonElement)) continue;
      const key = this.#buttonKeys.get(button);
      if (!key || !button.parentElement) continue;
      if (button.textContent) {
        const badge = button.getBoundingClientRect();
        if (x >= badge.left && x < badge.right && y >= badge.top && y < badge.bottom) return key;
      }
      const box = button.parentElement.getBoundingClientRect();
      const d = Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2);
      if (d < distance) {
        distance = d;
        best = key;
      }
    }
    return best;
  }

  attachButton(root: HTMLElement, key: string, label: string): void {
    // Limit the hit area to the symbol. Leaflet div icons can have a wide label
    // canvas, and capturing it would prevent dragging the map next to a contact.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "contact-button";
    this.#buttonKeys.set(button, key);
    button.setAttribute("aria-label", "Select " + label);
    button.title = label;
    L.DomEvent.disableClickPropagation(button);
    button.addEventListener("click", event => {
      event.stopPropagation();
      this.next(this.#pointerTarget(event, key));
    });
    root.append(button);
  }

  render(
    map: L.Map, snapshot: SessionSnapshot,
    entities: ReadonlyMap<string, L.Marker>, markers: ReadonlyMap<string, L.Layer>
  ): void {
    const root = map.getContainer();
    const viewport = root.getBoundingClientRect();
    const player = snapshot.entities.find(c => c.kind === "player");
    const detail = detailForScale(map.project([0, 1]).x - map.project([0, 0]).x);
    const visuals = new Map<string, Visual>();
    const contacts: Contact[] = [];
    const obstacles: Box[] = [];
    const controls = root.parentElement?.querySelectorAll<HTMLElement>("[data-map-control], .leaflet-control-zoom, .leaflet-control-scale, .grid-label");
    for (const control of controls ?? []) {
      const box = control.getBoundingClientRect();
      if (box.width && box.height) obstacles.push({
        x: box.left - viewport.left, y: box.top - viewport.top, width: box.width, height: box.height
      });
    }

    // Read geometry in one pass. Leaflet's own transforms continue to handle panning.
    const measure = (source: TacticalEntity | TacticalMarker, layer: L.Layer | undefined): void => {
      if (!layer || !map.hasLayer(layer)) return;
      const marker = "marker_type" in source;
      if (marker && (source.alpha === 0
        || (source.kind === "icon" && (!source.size.x || !source.size.y)))) return;
      const kind = category(source);
      const key = (marker ? "marker:" : "unit:") + source.id;
      const host = layer instanceof L.Marker ? layer.getElement() ?? null : null;
      const tooltip = marker ? layer.getTooltip() : undefined;
      const label = (marker ? tooltip?.getElement() : host?.querySelector<HTMLElement>(".ctab-bft-label")) ?? null;
      const button = host?.querySelector<HTMLButtonElement>(".contact-button") ?? null;
      const anchor = layer instanceof L.Marker ? layer.getLatLng() : tooltip?.getLatLng();
      if (!anchor) return;
      const point = map.latLngToContainerPoint(anchor);
      const onScreen = point.x >= 0 && point.x <= viewport.width && point.y >= 0 && point.y <= viewport.height;
      const radius = kind === "player" ? 20 : displayOverlayPath(source) ? 22 : 14;
      // Metis reserves a central frame plus separate rows of offset characters.
      // The texture uses object-fit: contain inside the full transparent canvas.
      const halfWidth = (host?.offsetWidth ?? 0) / 2;
      const halfHeight = (host?.offsetHeight ?? 0) / 2;
      const metis = marker && kind === "metis";
      if (metis && halfWidth && halfHeight) {
        const bounds = metisTextBounds(source.marker_type, point.x, point.y,
          2 * Math.min(halfWidth, halfHeight), source.direction);
        if (bounds && bounds.x < viewport.width && bounds.y < viewport.height
          && bounds.x + bounds.width > 0 && bounds.y + bounds.height > 0) obstacles.push(bounds);
      }
      const contact: Contact = {
        key, kind, ai: !marker && source.is_ai === true,
        priority: marker ? source.draw_priority ?? 0 : 0,
        x: point.x, y: point.y,
        radiusX: metis ? Math.min(halfWidth, source.size.x * 16) : marker ? halfWidth : radius,
        radiusY: metis ? Math.min(halfHeight, source.size.y * 16) : marker ? halfHeight : radius,
        labelWidth: onScreen && label ? label.offsetWidth : 0,
        labelHeight: onScreen && label ? label.offsetHeight : 0
      };
      visuals.set(key, { contact, host, button, label, source });
      if (onScreen) contacts.push(contact);
    };
    for (const entity of snapshot.entities) measure(entity, entities.get(entity.id));
    for (const marker of snapshot.markers) measure(marker, markers.get(marker.id));

    const groups = layoutContacts(contacts, {
      x: 0, y: 0, width: viewport.width, height: viewport.height
    }, obstacles, this.mode, detail, this.#selected);
    const badges = new Map<string, string>();
    const labels = new Map<string, Box>();
    this.#cycles.clear();
    for (const group of groups) {
      badges.set(group.symbol.key, group.badge);
      const keys = group.members.map(c => c.key);
      for (const key of keys) this.#cycles.set(key, keys);
      if (group.label) labels.set(group.focus.key, group.label);
    }

    const focused = document.activeElement;
    let transferFocus = false;
    let activeButton: HTMLButtonElement | null = null;
    for (const [key, { host, label, button, contact }] of visuals) {
      const keys = this.#cycles.get(key);
      const collapsed = !!keys && !badges.has(key);
      const selected = this.#selected === key;
      const active = selected || (contact.kind === "player" && !!this.#selected && !!keys?.includes(this.#selected));
      host?.classList.toggle("contact-stacked", collapsed);
      host?.classList.toggle("contact-selected", active);
      if (button) {
        if (button === focused && collapsed) transferFocus = true;
        if (active && !collapsed) activeButton = button;
        const badge = badges.get(key) ?? "";
        if (button.textContent !== badge) {
          button.textContent = badge;
          if (badge) {
            const type = contact.kind === "arma" || contact.kind === "ctab" ? "markers" : "units";
            button.setAttribute("aria-description", keys?.length + " stacked " + type + ". Select to cycle.");
          } else button.removeAttribute("aria-description");
        }
        const tabIndex = !collapsed && keys ? 0 : -1;
        if (button.tabIndex !== tabIndex) button.tabIndex = tabIndex;
        if (button.getAttribute("aria-pressed") !== String(active)) button.setAttribute("aria-pressed", String(active));
      }
      if (!label) continue;
      const target = labels.get(key);
      label.classList.toggle("tactical-label-collision-hidden", !target);
      label.classList.toggle("label-selected", selected);
      if (target) {
        // Tooltips are centered by Leaflet. BFT labels share their icon's 24px anchor.
        const x = target.x - contact.x, y = target.y - contact.y;
        if (label.classList.contains("leaflet-tooltip")) {
          label.style.translate = (x + Math.round(target.width / 2)) + "px " + (y + Math.round(target.height / 2)) + "px";
        } else {
          label.style.left = (24 + x) + "px";
          label.style.top = (24 + y) + "px";
        }
      }
    }
    if (transferFocus) activeButton?.focus({ preventScroll: true });
    const selection = this.#selected ? visuals.get(this.#selected) : undefined;
    if (!selection) {
      this.#selected = null;
      this.notify(null);
      return;
    }
    const { source, contact } = selection;
    const stack = this.#cycles.get(contact.key) ?? [contact.key];
    this.notify({
      key: contact.key, name: source.label || names[contact.kind], category: contact.kind, ai: contact.ai,
      range: distanceTo(player, source.position), index: stack.indexOf(contact.key) + 1, count: stack.length
    });
  }
}
