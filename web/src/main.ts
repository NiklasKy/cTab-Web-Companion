import "leaflet/dist/leaflet.css";
import "./style.css";
import { appendText, replaceText } from "./dom";
import { addSharingControl } from "./sharing";
import { openViewer } from "./viewer";
import { connectTacticalStream } from "./connection";
import { applyEnvelope, type LiveState } from "./live-state";
import { sortTacticalEntitiesByLabel } from "./panel";
import { resolveMarkerColor } from "./marker-style";
import type { DisplayMode } from "./bft-layout";
import { distanceTo, type Selection } from "./bft-display";
import { createScrollableToolbar } from "./toolbar";
import {
  createCtabEntityIcon,
  entityDisplayCategory,
  TacticalMap,
  type TacticalLayer,
  type TerrainStatus
} from "./map";
import type { CtabEdition, SessionSnapshot, TacticalEnvelope } from "./protocol";

const remote = window.location.protocol === "https:";
const SESSION_TOKEN_KEY = "ctab-web-session-token";

const app = requireElement("app");
const shell = document.createElement("main");
shell.className = "app-shell";

const header = document.createElement("header");
header.className = "topbar";
const brand = document.createElement("div");
brand.className = "brand";
const brandMark = document.createElement("img");
brandMark.className = "brand-mark";
brandMark.src = "/grp9-logo.png";
brandMark.alt = "Gruppe 9 logo";
const brandCopy = document.createElement("div");
appendText(brandCopy, "strong", "cTab Web Companion");
appendText(brandCopy, "span", remote ? "Remote tactical display" : "Local tactical display", "eyebrow");
brand.append(brandMark, brandCopy);

const headerActions = document.createElement("div");
headerActions.className = "header-actions";
headerActions.setAttribute("role", "toolbar");
headerActions.setAttribute("aria-label", "Map display controls");
let mode: DisplayMode = "Adaptive";
const modePicker = document.createElement("nav");
modePicker.className = "mode-picker";
modePicker.setAttribute("aria-label", "Tracking view");
const modes: DisplayMode[] = ["Adaptive", "Squad", "Command"];
for (const name of modes) {
  const button = toggleButton(name, mode === name);
  button.addEventListener("click", () => {
    mode = name;
    for (const other of modePicker.children) other.setAttribute("aria-pressed", String(other === button));
    tacticalMap?.setMode(name);
    setPanelOpen(name === "Command");
    updateSquadStrip();
  });
  modePicker.append(button);
}
const panelButton = toggleButton("Unit panel", false);
panelButton.setAttribute("aria-controls", "unit-panel");
const unitLayerButton = toggleButton("Units", true);
const unitLayerCount = appendText(unitLayerButton, "span", "0", "control-count");
const markerLayerButton = toggleButton("Markers", true);
const markerLayerCount = appendText(markerLayerButton, "span", "0", "control-count");
const gridLayerButton = toggleButton("Grid", true);
const bftNamesButton = toggleButton("BFT names", true);
const mutedMapButton = toggleButton("Muted map", true);
const followPlayerButton = toggleButton("Follow player", false);
const focusButton = actionButton("Center player");
focusButton.classList.add("view-action");
const fitButton = actionButton("Fit terrain");
fitButton.classList.add("view-action");
headerActions.append(
  followPlayerButton, focusButton, mutedMapButton, panelButton, unitLayerButton,
  markerLayerButton, gridLayerButton, bftNamesButton, fitButton
);

header.append(brand, modePicker, createScrollableToolbar(headerActions));

const body = document.createElement("div");
body.className = "workspace panel-collapsed";
const panel = document.createElement("aside");
panel.className = "side-panel";
panel.id = "unit-panel";

const operation = document.createElement("section");
operation.className = "operation-summary";
appendText(operation, "span", "OPERATION", "section-label");
const missionName = appendText(operation, "strong", "Waiting for Arma...", "mission-name");
const terrainName = appendText(operation, "span", "No terrain data", "muted");

const unitSection = document.createElement("section");
unitSection.className = "unit-section";
const unitSectionHeader = document.createElement("div");
unitSectionHeader.className = "panel-section-header";
appendText(unitSectionHeader, "span", "PLAYER UNITS", "section-label");
const unitCount = appendText(unitSectionHeader, "strong", "0", "unit-count");
const feed = document.createElement("div");
feed.className = "unit-list";
appendText(feed, "span", "A protected local session will appear here.", "empty-state");
unitSection.append(unitSectionHeader, feed);

const panelFooter = document.createElement("footer");
panelFooter.className = "panel-footer";
appendText(panelFooter, "span", "SYSTEM", "section-label");
const runtimeGrid = document.createElement("div");
runtimeGrid.className = "runtime-grid";
const editionStatus = runtimeItem("EDITION", "Waiting");
const terrainStatusItem = runtimeItem("TERRAIN", "Waiting");
runtimeGrid.append(editionStatus.root, terrainStatusItem.root);
const terrainSource = appendText(panelFooter, "span", "Map source pending", "terrain-source");
const collapseButton = actionButton("Collapse panel");
collapseButton.classList.add("collapse-button");
collapseButton.setAttribute("aria-controls", "unit-panel");
panelFooter.append(runtimeGrid, collapseButton);
panel.append(operation, unitSection, panelFooter);

const mapStage = document.createElement("section");
mapStage.className = "map-stage";
const mapElement = document.createElement("div");
mapElement.id = "map";
mapElement.setAttribute("aria-label", "Tactical map");
const panelReopenButton = actionButton("Units ›");
panelReopenButton.classList.add("panel-reopen-button");
panelReopenButton.setAttribute("aria-label", "Open friendly unit panel");
panelReopenButton.setAttribute("aria-controls", "unit-panel");
const north = appendText(mapStage, "span", "N", "north");
north.title = "North";
const selectionPanel = document.createElement("section");
selectionPanel.className = "selection";
selectionPanel.hidden = true;
selectionPanel.setAttribute("aria-label", "Selected contact");
const selectedCopy = document.createElement("div");
const selectedName = appendText(selectedCopy, "strong", "");
const selectedDetails = appendText(selectedCopy, "span", "", "section-label");
const nextButton = actionButton("Next");
nextButton.addEventListener("click", () => tacticalMap?.nextContact());
const clearButton = actionButton("×");
clearButton.setAttribute("aria-label", "Clear selection");
clearButton.addEventListener("click", () => tacticalMap?.clearSelection());
selectionPanel.append(selectedCopy, nextButton, clearButton);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") tacticalMap?.clearSelection();
});

const warning = document.createElement("div");
warning.className = "connection-warning";
warning.setAttribute("role", "alert");
warning.hidden = true;
const squad = document.createElement("div");
squad.className = "header-actions squad-list";
squad.setAttribute("role", "toolbar");
squad.setAttribute("aria-label", "Squad members");
const strip = createScrollableToolbar(squad, "squad-controls", "squad");
strip.classList.add("squad-strip");
strip.hidden = true;
for (const control of [north, panelReopenButton, strip, warning, selectionPanel]) {
  control.dataset.mapControl = "";
}
mapStage.append(mapElement, panelReopenButton, selectionPanel, warning, strip);
body.append(panel, mapStage);
shell.append(header, body);
app.append(shell);

const token = remote ? "viewer" : readSessionToken();
let tacticalMap: TacticalMap | null = null;
let liveState: LiveState | null = null;
if (token === null) {
  setStatus("Missing session token", "error");
} else if (remote) {
  openViewer(shell, status => startMap(token, status));
} else {
  addSharingControl(header, token);
  startMap(token, setStatus);
}

function startMap(session: string, onStatus: typeof setStatus): () => void {
  tacticalMap = new TacticalMap(
    mapElement,
    session,
    renderTerrainStatus,
    (following) => followPlayerButton.setAttribute("aria-pressed", String(following)),
    renderSelection
  );
  return connectTacticalStream(session, {
    onStatus,
    onEnvelope: (envelope, firstSnapshot) => {
      const previous = firstSnapshot ? null : liveState;
      liveState = applyEnvelope(previous, envelope);
      if (firstSnapshot) tacticalMap?.clearSelection();
      if (liveState !== previous && liveState !== null) scheduleRender(envelope.type);
    }
  });
}

focusButton.addEventListener("click", () => tacticalMap?.focusPlayer());
followPlayerButton.addEventListener("click", () => {
  const requested = followPlayerButton.getAttribute("aria-pressed") !== "true";
  const following = tacticalMap?.setFollowPlayer(requested) ?? false;
  followPlayerButton.setAttribute("aria-pressed", String(following));
});
fitButton.addEventListener("click", () => tacticalMap?.fitTerrain());
function setPanelOpen(open: boolean): void {
  body.classList.toggle("panel-collapsed", !open);
  panelButton.setAttribute("aria-pressed", String(open));
  window.requestAnimationFrame(() => tacticalMap?.invalidateSize());
}
const togglePanel = (): void => setPanelOpen(body.classList.contains("panel-collapsed"));
panelButton.addEventListener("click", togglePanel);
collapseButton.addEventListener("click", togglePanel);
panelReopenButton.addEventListener("click", togglePanel);
bindLayerToggle(unitLayerButton, "entities");
bindLayerToggle(markerLayerButton, "markers");
bindLayerToggle(gridLayerButton, "grid");
unitLayerButton.addEventListener("click", updateSquadStrip);
bindMapViewToggle(bftNamesButton, (visible) => tacticalMap?.setBftNamesVisible(visible));
bindMapViewToggle(mutedMapButton, (muted) => tacticalMap?.setMapMuted(muted));

const ranges = new Map<string, HTMLElement>();
let unitInventorySize = 0;
let selectedKey: string | null = null;
let renderFrame: number | null = null;
const pendingRenderTypes = new Set<TacticalEnvelope["type"]>();

function scheduleRender(type: TacticalEnvelope["type"]): void {
  pendingRenderTypes.add(type);
  if (renderFrame !== null) return;
  renderFrame = window.requestAnimationFrame(() => {
    renderFrame = null;
    const snapshot = liveState?.snapshot;
    if (snapshot !== undefined) {
      if (pendingRenderTypes.has("session_snapshot")) {
        renderSnapshot(snapshot);
      } else {
        if (pendingRenderTypes.has("entity_delta")) {
          tacticalMap?.updateEntities(snapshot);
          renderPanel(snapshot);
        } else if (pendingRenderTypes.has("position_delta")) {
          tacticalMap?.updatePositions(snapshot);
          if (snapshot.entities.length !== unitInventorySize) renderPanel(snapshot);
          else updateDistances(snapshot);
        }
        if (pendingRenderTypes.has("marker_delta")) {
          tacticalMap?.updateMarkers(snapshot);
          replaceText(markerLayerCount, String(snapshot.markers.length));
        }
      }
    }
    pendingRenderTypes.clear();
  });
}

function renderSnapshot(snapshot: SessionSnapshot): void {
  tacticalMap?.render(snapshot);
  renderPanel(snapshot);
}

function renderPanel(snapshot: SessionSnapshot): void {
  unitInventorySize = snapshot.entities.length;
  replaceText(missionName, snapshot.mission_name);
  missionName.title = snapshot.mission_name;
  replaceText(terrainName, `${snapshot.terrain.display_name} · ${Math.round(snapshot.terrain.world_size / 1_000)} km`);
  replaceText(editionStatus.value, editionLabel(snapshot.ctab_edition));
  replaceText(terrainStatusItem.value, snapshot.terrain.display_name);
  const friendlyEntities = sortTacticalEntitiesByLabel(snapshot.entities.filter(isPanelEntity))
    .sort((left, right) => Number(left.kind === "bft_vehicle") - Number(right.kind === "bft_vehicle"));
  replaceText(unitCount, String(friendlyEntities.length));
  replaceText(unitLayerCount, String(snapshot.entities.filter((entity) => entityDisplayCategory(entity) !== "member").length));
  replaceText(markerLayerCount, String(snapshot.markers.length));
  const focused = document.activeElement;
  const previous = focused instanceof HTMLElement ? focused.dataset.unitId : undefined;
  feed.replaceChildren();
  squad.replaceChildren();
  ranges.clear();
  let section = "";
  for (const entity of friendlyEntities.slice(0, 200)) {
    const group = entity.kind === "bft_vehicle" ? "Vehicles" : "Groups";
    if (group !== section) {
      section = group;
      appendText(feed, "strong", section, "section-label unit-heading");
    }
    const row = unitButton(entity.id, entity.label);
    row.classList.add("unit-row");
    const iconCell = document.createElement("span");
    iconCell.className = "unit-list-icon";
    if (token !== null) {
      const markerIcon = createCtabEntityIcon(entity, token);
      const markerRoot = markerIcon.options.html;
      if (markerRoot instanceof HTMLElement) {
        markerRoot.querySelector(".ctab-bft-label")?.remove();
        markerRoot.classList.add("unit-list-marker");
        iconCell.append(markerRoot);
      }
    }
    const copy = document.createElement("span");
    copy.className = "unit-row-copy";
    appendText(copy, "strong", entity.label);
    appendText(copy, "span", entity.kind === "bft_vehicle" ? "VEHICLE" : "FRIENDLY GROUP", "unit-type");
    const distance = appendText(row, "span", "", "unit-range");
    ranges.set(entity.id, distance);
    row.prepend(iconCell, copy);
    feed.append(row);
  }
  const members = sortTacticalEntitiesByLabel(snapshot.entities.filter(entity =>
    entity.kind === "bft_unit" && entityDisplayCategory(entity) === "member" && entity.is_ai !== true));
  for (const member of members) {
    const button = unitButton(member.id, member.label);
    button.className = "action-button";
    button.style.setProperty("--team-color", resolveMarkerColor(member.color));
    appendText(button, "span", member.label);
    squad.append(button);
  }
  updateDistances(snapshot);
  updateSquadStrip();
  if (previous !== undefined) {
    Array.from(body.querySelectorAll<HTMLButtonElement>("[data-unit-id]"))
      .find(button => button.dataset.unitId === previous)?.focus({ preventScroll: true });
  }
  if (friendlyEntities.length > 200) {
    appendText(feed, "span", "Additional friendly units remain visible on the map.", "empty-state");
  } else if (friendlyEntities.length === 0) {
    const message = snapshot.capabilities.bft
      ? "No player groups or vehicles are currently available."
      : "Equip a supported cTab device to display friendly units.";
    appendText(feed, "span", message, "empty-state");
  }
}

function unitButton(id: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.unitId = id;
  button.setAttribute("aria-label", "Locate " + label);
  button.setAttribute("aria-pressed", String(selectedKey === "unit:" + id));
  button.title = label;
  button.addEventListener("click", () => {
    if (unitLayerButton.getAttribute("aria-pressed") !== "true") unitLayerButton.click();
    if (window.matchMedia("(max-width: 760px)").matches) setPanelOpen(false);
    tacticalMap?.locateUnit(id);
  });
  return button;
}

function updateDistances(snapshot: SessionSnapshot): void {
  const player = snapshot.entities.find(entity => entity.kind === "player");
  for (const entity of snapshot.entities) {
    const range = ranges.get(entity.id);
    if (!range) continue;
    const value = distanceTo(player, entity.position);
    if (range.textContent !== value) replaceText(range, value);
  }
}

function updateSquadStrip(): void {
  const snapshot = liveState?.snapshot;
  if (!snapshot) return;
  const units = unitLayerButton.getAttribute("aria-pressed") === "true";
  const showSquad = mode === "Squad" && units && snapshot.capabilities.bft;
  strip.hidden = !showSquad || !squad.childElementCount;
}

function renderSelection(selection: Selection | null): void {
  const key = selection?.key ?? null;
  if (selectedKey !== key) {
    selectedKey = key;
    // Reflow once after the selection card changes the available label space.
    tacticalMap?.invalidateSize();
    for (const button of body.querySelectorAll<HTMLButtonElement>("[data-unit-id]")) {
      button.setAttribute("aria-pressed", String(key === "unit:" + button.dataset.unitId));
    }
  }
  selectionPanel.hidden = !selection;
  if (!selection) return;
  selectedName.title = selection.name;
  if (selectedName.textContent !== selection.name) replaceText(selectedName, selection.name);
  const info = [selection.category, selection.ai ? "AI" : "", selection.range].filter(Boolean).join(" · ");
  if (selectedDetails.textContent !== info) replaceText(selectedDetails, info);
  nextButton.hidden = selection.count < 2;
  if (!nextButton.hidden) {
    const next = `Next · ${selection.index}/${selection.count}`;
    if (nextButton.textContent !== next) replaceText(nextButton, next);
  }
}

function isPanelEntity(entity: SessionSnapshot["entities"][number]): boolean {
  return entity.is_ai !== true && entityDisplayCategory(entity) !== "member";
}

function renderTerrainStatus(terrainStatus: TerrainStatus): void {
  terrainSource.className = `terrain-source terrain-source-${terrainStatus.kind}`;
  if (terrainStatus.kind === "ready") {
    terrainSource.title = terrainStatus.attribution;
    replaceText(terrainSource, `${terrainStatus.message} | ${terrainStatus.attribution}`);
  } else {
    terrainSource.removeAttribute("title");
    replaceText(terrainSource, terrainStatus.message);
  }
}

function editionLabel(edition: CtabEdition): string {
  if (edition === "original") return "cTab Original";
  if (edition === "devastator") return "Devastator";
  if (edition === "solar_60th") return "60th Solar AuxMod";
  if (edition === "unsupported") return "Unsupported";
  return "No cTab";
}

function readSessionToken(): string | null {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const fromFragment = fragment.get("token");
  if (fromFragment !== null && /^[A-Za-z0-9_-]{32,128}$/.test(fromFragment)) {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, fromFragment);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    return fromFragment;
  }
  const stored = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
  return stored !== null && /^[A-Za-z0-9_-]{32,128}$/.test(stored) ? stored : null;
}

function runtimeItem(label: string, value: string): { root: HTMLElement; value: HTMLElement } {
  const root = document.createElement("div");
  root.className = "runtime-item";
  appendText(root, "span", label, "section-label");
  const valueNode = appendText(root, "strong", value, "runtime-value");
  return { root, value: valueNode };
}

function actionButton(label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = "action-button";
  button.type = "button";
  button.textContent = label;
  return button;
}

function toggleButton(label: string, pressed: boolean): HTMLButtonElement {
  const button = actionButton(label);
  button.classList.add("toggle-button");
  button.setAttribute("aria-pressed", String(pressed));
  return button;
}

function bindLayerToggle(button: HTMLButtonElement, layer: TacticalLayer): void {
  button.addEventListener("click", () => {
    const visible = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(visible));
    tacticalMap?.setLayerVisible(layer, visible);
  });
}

function bindMapViewToggle(
  button: HTMLButtonElement,
  apply: (enabled: boolean) => void
): void {
  button.addEventListener("click", () => {
    const enabled = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(enabled));
    apply(enabled);
  });
}

function setStatus(message: string, kind: "waiting" | "connected" | "error"): void {
  warning.hidden = kind === "connected";
  replaceText(warning, warning.hidden ? "" : message);
  tacticalMap?.invalidateSize();
}

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`Missing required element: ${id}`);
  }
  return element;
}
