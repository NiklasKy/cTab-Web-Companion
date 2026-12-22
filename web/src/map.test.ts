import { afterEach, describe, expect, it, vi } from "vitest";
import L from "leaflet";
import { BftDisplay } from "./bft-display";
import {
  catalogDisplayMaxZoom,
  createArmaMarkerIcon,
  createCtabEntityIcon,
  createOwnPositionIcon,
  entityDisplayCategory,
  compareMarkerOrder,
  setOwnPositionDirection,
  TacticalMap,
  type TerrainStatus
} from "./map";
import type { SessionSnapshot, TacticalMarker } from "./protocol";

const snapshot: SessionSnapshot = Object.freeze({
  mission_name: "Map render smoke",
  ctab_edition: "original",
  capabilities: Object.freeze({ map: true, own_position: true, bft: true }),
  terrain: Object.freeze({
    world_name: "Altis",
    display_name: "Altis",
    world_size: 30_720
  }),
  entities: Object.freeze([
    Object.freeze({
      id: "player",
      label: "Player",
      kind: "player" as const,
      position: Object.freeze({ x: 14_693, y: 16_239 }),
      direction: 0,
      side: "west" as const,
      color: "#155a93",
      icon_path: "",
      overlay_icon_path: ""
    })
  ]) as SessionSnapshot["entities"],
  markers: Object.freeze([]) as unknown as SessionSnapshot["markers"]
});

describe("original cTab BFT icons", () => {
  it("keeps the same icon styling as zoom brings unstacked units closer together", () => {
    const root = document.createElement("div");
    root.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    const map = L.map(root, { crs: L.CRS.Simple, zoomAnimation: false }).setView([0, 0], 1);
    const display = new BftDisplay(() => undefined, () => undefined);
    const player = { ...snapshot.entities[0]!, position: { x: 0, y: 0 } };
    const member = { ...player, id: "member", kind: "bft_unit" as const, position: { x: 12, y: 0 } };
    const entities = [player, member];
    const layers = new Map(entities.map(entity => [
      entity.id, L.marker([0, entity.position.x], {
        icon: entity.kind === "player" ? createOwnPositionIcon(0) : createCtabEntityIcon(entity, "a".repeat(64))
      }).addTo(map)
    ]));
    const iconClasses = (zoom: number) => {
      map.setZoom(zoom);
      display.render(map, { ...snapshot, entities }, layers, new Map());
      return [...layers.values()].map(layer => layer.getElement()!.className);
    };
    try {
      const separated = iconClasses(1); // 24 px apart
      expect(iconClasses(0)).toEqual(separated); // 12 px apart
    } finally {
      map.remove();
    }
  });

  it.each(["b_air", "b_plane"])("displays %s without the alternative TAD air contact on top", icon => {
    const vehicle = {
      ...snapshot.entities[0]!, id: "ctab-original-vehicle:1:3", kind: "bft_vehicle" as const,
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\" + icon + ".paa",
      overlay_icon_path: JSON.stringify(["ctab_mod_icon_v1", "@cTab", "871504836", "", "\\cTab\\img\\icon_air_contact_ca.paa"])
    };
    const root = createCtabEntityIcon(vehicle, "viewer").options.html as HTMLElement;
    expect(root.querySelector(".ctab-bft-primary img")?.getAttribute("src")).toContain("/primary/");
    expect(root.querySelector(".ctab-bft-overlay")).toBeNull();
  });

  it("uses token-scoped local primary and overlay icon URLs", () => {
    const token = "b".repeat(64);
    const icon = createCtabEntityIcon({
      id: "ctab-og-group:1:7",
      label: "Alpha 1-2",
      kind: "bft_unit",
      position: { x: 100, y: 200 },
      direction: 450,
      side: "west",
      color: "#00ccff",
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\b_inf.paa",
      overlay_icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\group_1.paa"
    }, token);
    const root = icon.options.html as HTMLElement;
    const sources = Array.from(root.querySelectorAll<HTMLImageElement>("img"))
      .map((image) => image.getAttribute("src"));

    expect(sources[0]).toMatch(new RegExp(`^/entity-icon/${token}/primary/ctab-og-group%3A1%3A7\\?v=[a-f0-9]{8}$`));
    expect(sources[1]).toMatch(new RegExp(`^/entity-icon/${token}/overlay/ctab-og-group%3A1%3A7\\?v=[a-f0-9]{8}$`));
    expect(root.querySelector<HTMLElement>(".ctab-bft-primary")?.style.transform)
      .toBe("rotate(90deg)");
    expect(root.querySelector(".ctab-bft-label")?.textContent).toBe("Alpha 1-2");
    expect(root.style.getPropertyValue("--ctab-bft-color")).toBe("#00ccff");
  });

  it("replaces the AI vehicle dot when the cTab texture loads in a paired viewer", () => {
    const icon = createCtabEntityIcon({
      id: "ctab-original-vehicle:1:3",
      label: "Alpha 1-3",
      kind: "bft_vehicle",
      is_ai: true,
      position: { x: 100, y: 200 },
      direction: 0,
      side: "west",
      color: "#155a93",
      icon_path: JSON.stringify(["ctab_mod_icon_v1", "@cTab", "871504836", "", "\\cTab\\img\\b_mech_inf_wheeled.paa"]),
      overlay_icon_path: ""
    }, "viewer");
    const root = icon.options.html as HTMLElement;
    const layer = root.querySelector(".ctab-bft-primary")!;
    const texture = layer.querySelector("img")!;
    expect(texture.getAttribute("src")).toMatch(/^\/entity-icon\/viewer\/primary\/ctab-original-vehicle%3A1%3A3\?v=[a-f0-9]{8}$/);
    expect(layer.classList.contains("ctab-bft-layer-ready")).toBe(false);
    texture.dispatchEvent(new Event("load"));
    expect(layer.classList.contains("ctab-bft-layer-ready")).toBe(true);
    expect(root.querySelector(".ctab-bft-ai-badge")?.textContent).toBe("AI");
    expect(root.querySelector(".ctab-bft-overlay")).toBeNull();
  });

  it("classifies groups and vehicles above individual squad members", () => {
    const member = {
      id: "ctab-original-unit:1:8",
      label: "Rifleman",
      kind: "bft_unit" as const,
      position: { x: 100, y: 200 },
      direction: 0,
      side: "west" as const,
      color: "#55aaff",
      icon_path: "",
      overlay_icon_path: ""
    };
    expect(entityDisplayCategory(member)).toBe("member");
    expect(entityDisplayCategory({ ...member, id: "ctab-original-group:1:7" })).toBe("group");
    expect(entityDisplayCategory({ ...member, kind: "bft_vehicle" })).toBe("vehicle");
  });

  it("changes the cached overlay URL when cTab reports a new group size", () => {
    const token = "b".repeat(64);
    const base = {
      id: "ctab-devastator-group:1:7",
      label: "Alpha 2-4",
      kind: "bft_unit" as const,
      position: { x: 100, y: 200 },
      direction: 0,
      side: "west" as const,
      color: "#155a93",
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\b_inf.paa"
    };
    const squad = createCtabEntityIcon({
      ...base,
      overlay_icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\group_1.paa"
    }, token);
    const team = createCtabEntityIcon({
      ...base,
      overlay_icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\group_0.paa"
    }, token);
    const squadUrl = (squad.options.html as HTMLElement)
      .querySelector<HTMLImageElement>(".ctab-bft-overlay img")?.src;
    const teamUrl = (team.options.html as HTMLElement)
      .querySelector<HTMLImageElement>(".ctab-bft-overlay img")?.src;

    expect(squadUrl).toContain(`/entity-icon/${token}/overlay/ctab-devastator-group%3A1%3A7?v=`);
    expect(teamUrl).toContain(`/entity-icon/${token}/overlay/ctab-devastator-group%3A1%3A7?v=`);
    expect(teamUrl).not.toBe(squadUrl);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("overlapping contact buttons", () => {
  it("uses the nearest center for pointer clicks and preserves badge and keyboard targets", () => {
    const display = new BftDisplay(() => undefined, () => undefined);
    const next = vi.spyOn(display, "next").mockImplementation(() => undefined);
    const icon = (id: string, x: number) => {
      const root = document.createElement("span");
      display.attachButton(root, id, id);
      root.getBoundingClientRect = () => new DOMRect(x - 15, 35, 30, 30);
      return root.querySelector("button")!;
    };
    const player = icon("player", 50);
    const squadmate = icon("member", 62);
    // The own-position pane is above the unit pane even at a neighbor's center.
    const hits = vi.fn(() => [player, squadmate]);
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: hits });
    try {
      const click = () => player.dispatchEvent(new MouseEvent("click", { clientX: 62, clientY: 50, detail: 1 }));
      click();
      expect(next).toHaveBeenLastCalledWith("member");
      player.click();
      expect(next).toHaveBeenLastCalledWith("player");
      player.textContent = "+1";
      player.getBoundingClientRect = () => new DOMRect(58, 40, 20, 17);
      click();
      expect(next).toHaveBeenLastCalledWith("player");
    } finally {
      Reflect.deleteProperty(document, "elementsFromPoint");
    }
  });
});

describe("tactical map startup", () => {
  it("updates AI badges on control changes without duplicating the contact", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), (status) => statuses.push(status));
    const aiGroup = {
      ...snapshot.entities[0]!, id: "ctab-original-group:1:2", label: "Alpha 1-2",
      kind: "bft_unit" as const, is_ai: true
    };
    const withAi = { ...snapshot, entities: [aiGroup] };
    map.render(withAi);
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("fallback"));
    const badge = element.querySelector(".ctab-bft-ai-badge");
    expect(badge?.textContent).toBe("AI");
    expect(badge?.closest(".ctab-bft-label")).toBeNull();
    map.setBftNamesVisible(false);
    expect(element.querySelector(".ctab-bft-ai-badge")).toBe(badge);

    map.updateEntities({ ...snapshot, entities: [{ ...aiGroup, is_ai: false }] });
    expect(element.querySelectorAll(".ctab-bft-marker")).toHaveLength(1);
    expect(element.querySelector(".ctab-bft-ai-badge")).toBeNull();
    map.updateEntities(withAi);
    expect(element.querySelectorAll(".ctab-bft-marker")).toHaveLength(1);
    expect(element.querySelectorAll(".ctab-bft-ai-badge")).toHaveLength(1);
  });

  it("does not request terrain data without map capability", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), (status) => statuses.push(status));

    map.render({
      ...snapshot,
      capabilities: { map: false, own_position: true, bft: false },
      markers: []
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(statuses.at(-1)).toEqual({
      kind: "fallback",
      message: "GPS available - terrain map requires a map item"
    });
  });

  it("renders a snapshot before the terrain request completes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), (status) => statuses.push(status));

    expect(() => map.render(snapshot)).not.toThrow();
    await vi.waitFor(() => {
      expect(statuses.at(-1)?.kind).toBe("fallback");
    });
  });

  it("moves the own-position marker and updates its live heading", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const map = new TacticalMap(element, "a".repeat(64), () => undefined);
    map.render(snapshot);
    const originalCore = element.querySelector(".own-position-core");
    const updated: SessionSnapshot = {
      ...snapshot,
      entities: snapshot.entities.map((entity) => ({
        ...entity,
        position: { x: 15_000, y: 17_000 },
        direction: 135
      }))
    };

    map.updatePositions(updated);

    expect(element.querySelector(".own-position-core")).toBe(originalCore);
    expect(element.querySelector<HTMLElement>(".own-position-heading")?.style.transform).toBe("rotate(135deg)");
  });

  it("toggles tactical layers without rebuilding the map", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const map = new TacticalMap(element, "a".repeat(64), () => undefined);
    map.render(snapshot);
    expect(element.querySelector(".own-position-core")).not.toBeNull();

    map.setLayerVisible("entities", false);
    expect(element.querySelector(".own-position-core")).not.toBeNull();
    map.setLayerVisible("entities", true);
    expect(element.querySelector(".own-position-core")).not.toBeNull();

    expect(element.classList.contains("map-muted")).toBe(true);
    map.setMapMuted(false);
    expect(element.classList.contains("map-muted")).toBe(false);
    map.setBftNamesVisible(false);
    expect(element.classList.contains("hide-bft-labels")).toBe(true);
  });

  it("keeps an unchanged cTab symbol mounted during topology sync", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const map = new TacticalMap(element, "a".repeat(64), () => undefined);
    const withBft: SessionSnapshot = {
      ...snapshot,
      entities: [...snapshot.entities, {
        id: "ctab-og-unit:1:2", label: "Alpha 1-2", kind: "bft_unit",
        position: { x: 100, y: 200 }, direction: 0, side: "west",
        color: "#155A93CC", icon_path: "\\A3\\ui_f\\data\\map\\vehicleicons\\iconMan_ca.paa",
        overlay_icon_path: ""
      }]
    };
    map.render(withBft);
    const originalMarker = element.querySelector(".ctab-bft-marker");
    const moved: SessionSnapshot = {
      ...withBft,
      entities: withBft.entities.map((entity) => entity.id === "ctab-og-unit:1:2"
        ? { ...entity, position: { x: 300, y: 400 }, direction: 90 }
        : entity)
    };

    map.updateEntities(moved);

    expect(element.querySelector(".ctab-bft-marker")).toBe(originalMarker);
    expect(originalMarker?.querySelector<HTMLElement>(".ctab-bft-primary")?.style.transform)
      .toBe("rotate(90deg)");
  });

  it("keeps tracking the player through real wheel zoom and releases on manual movement", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const createMap = vi.spyOn(L, "map");
    const element = document.createElement("div");
    document.body.append(element);
    const changes: boolean[] = [];
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), (status) => statuses.push(status), (following) => {
      changes.push(following);
    });
    map.render(snapshot);
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("fallback"));
    const leafletMap = createMap.mock.results.at(-1)?.value as L.Map;

    try {
      expect(map.setFollowPlayer(true)).toBe(true);
      const previousZoom = leafletMap.getZoom();
      element.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, bubbles: true }));
      await vi.waitFor(() => expect(leafletMap.getZoom()).toBeLessThan(previousZoom));

      expect(map.isFollowingPlayer()).toBe(true);
      expect(changes).toEqual([true]);
      const movedPlayer = { ...snapshot.entities[0]!, position: { x: 15_000, y: 17_000 } };
      map.updatePositions({ ...snapshot, entities: [movedPlayer] });
      expect(leafletMap.getCenter().lng).toBeCloseTo(movedPlayer.position.x);
      expect(leafletMap.getCenter().lat).toBeCloseTo(movedPlayer.position.y);

      element.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
      expect(map.isFollowingPlayer()).toBe(false);
      expect(changes).toEqual([true, false]);

      map.setFollowPlayer(true);
      leafletMap.fire("dragstart");
      expect(map.isFollowingPlayer()).toBe(false);
      expect(changes).toEqual([true, false, true, false]);
    } finally {
      leafletMap.remove();
      createMap.mockRestore();
    }
  });

  it("does not enable follow mode without an own-position entity", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const map = new TacticalMap(element, "a".repeat(64), () => undefined);
    map.render({
      ...snapshot,
      capabilities: { map: false, own_position: false, bft: false },
      entities: []
    });

    expect(map.setFollowPlayer(true)).toBe(false);
    expect(map.isFollowingPlayer()).toBe(false);
  });
});

describe("Arma marker icons", () => {
  const marker: TacticalMarker = {
    id: "marker-1",
    label: "Objective",
    kind: "icon",
    position: { x: 1_000, y: 2_000 },
    direction: 450,
    color: "ColorEAST",
    alpha: 0.75,
    marker_type: "mil_objective",
    icon_path: "\\A3\\ui_f\\data\\map\\markers\\military\\objective_CA.paa",
    overlay_icon_path: "",
    brush: "Solid",
    size: { x: 1, y: 1 },
    polyline: [],
    channel: 0
  };

  it("sorts signed Arma priorities inside the frame and cTab bands", () => {
    const frame = { ...marker, marker_type: "mts_blu_frameshape", draw_priority: 200 };
    const high = { ...marker, draw_priority: 2.5 };
    const low = { ...marker, draw_priority: -0.5 };
    const ctab = { ...marker, marker_type: "ctab_user_original_unknown_none" };
    expect([ctab, high, frame, low, marker].sort(compareMarkerOrder)).toEqual([frame, low, marker, high, ctab]);
  });

  it("uses configured canvas sizes for Metis components without shrinking their transparent padding", () => {
    const icon = createArmaMarkerIcon({
      ...marker, marker_type: "mts_red_frameshape", icon_size: 256,
      size: { x: 1.3, y: 1.3 }
    }, "a".repeat(64));
    expect(icon.options.iconSize).toEqual([333, 333]);
    expect(icon.options.iconAnchor).toEqual([166.5, 166.5]);
    const root = icon.options.html as HTMLElement;
    expect(root.style.width).toBe("333px");
    expect(createArmaMarkerIcon({ ...marker, icon_size: 256, size: { x: 0.2, y: 0.3 } }, "a".repeat(64)).options.iconSize)
      .toEqual([51, 77]);
  });

  it("retains legacy icon dimensions, allows hidden symbols, and caps oversized rendering", () => {
    expect(createArmaMarkerIcon(marker, "a".repeat(64)).options.iconSize).toEqual([32, 32]);
    expect(createArmaMarkerIcon({ ...marker, size: { x: 0, y: 0 } }, "a".repeat(64)).options.iconSize).toEqual([0, 0]);
    expect(createArmaMarkerIcon({ ...marker, icon_size: 1024, size: { x: 100000, y: 100000 } }, "a".repeat(64)).options.iconSize)
      .toEqual([2048, 2048]);
  });

  it("uses a token-scoped local icon URL and applies rotation and color", () => {
    const token = "a".repeat(64);
    const icon = createArmaMarkerIcon(marker, token);
    const root = icon.options.html as HTMLElement;
    const texture = root.querySelector<HTMLImageElement>(".arma-marker-texture");

    expect(texture?.getAttribute("src")).toMatch(
      new RegExp(`^/marker-icon/${token}/mil_objective\\?v=[a-f0-9]{8}$`)
    );
    expect(texture?.draggable).toBe(false);
    expect(root.style.getPropertyValue("--arma-marker-color")).toBe("#9b1118");
    expect(root.style.opacity).toBe("0.75");
    expect(root.querySelector<HTMLElement>(".arma-marker-symbol")?.style.transform)
      .toBe("rotate(90deg)");

    texture?.dispatchEvent(new Event("load"));
    expect(root.classList.contains("arma-marker-icon-ready")).toBe(true);
  });

  it("keeps the fallback and does not request invalid marker paths", () => {
    const unsafe = { ...marker, marker_type: "../secret" };
    const icon = createArmaMarkerIcon(unsafe, "a".repeat(64));
    const root = icon.options.html as HTMLElement;

    expect(root.querySelector(".arma-marker-fallback")).not.toBeNull();
    expect(root.querySelector(".arma-marker-texture")).toBeNull();
    expect(root.querySelector(".arma-marker-mask")).toBeNull();
  });

  it("requests an icon reported by a loaded Workshop mod", () => {
    const modMarker: TacticalMarker = {
      ...marker,
      marker_type: "marker_pack_artillery",
      icon_path: JSON.stringify([
        "ctab_mod_icon_v1",
        "@marker_pack",
        "3123456789",
        "7de4bd5c",
        "marker_pack\\data\\artillery_ca.paa"
      ])
    };
    const token = "b".repeat(64);
    const icon = createArmaMarkerIcon(modMarker, token);
    const root = icon.options.html as HTMLElement;

    expect(root.querySelector<HTMLImageElement>(".arma-marker-texture")?.src)
      .toContain(`/marker-icon/${token}/marker_pack_artillery?v=`);
  });

  it("keeps cTab user-marker overlays and movement separate from symbol rotation", () => {
    const ctabMarker: TacticalMarker = {
      ...marker,
      id: "ctab-og-user:17",
      marker_type: "ctab_user_17",
      overlay_icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\group_1.paa",
      direction: 135,
      polyline: [{ x: 1_000, y: 2_000 }, { x: 1_177, y: 1_823 }]
    };
    const token = "c".repeat(64);
    const icon = createArmaMarkerIcon(ctabMarker, token);
    const root = icon.options.html as HTMLElement;

    expect(root.querySelector<HTMLElement>(".arma-marker-symbol")?.style.transform)
      .toBe("rotate(0deg)");
    expect(root.querySelector<HTMLImageElement>(".arma-marker-overlay-texture")?.src)
      .toContain(`/marker-icon/${token}/ctab_user_17/overlay?v=`);
    expect(root.querySelector<HTMLElement>(".ctab-user-direction")?.style.transform)
      .toBe("rotate(135deg)");
  });

  it("renders a Devastator-only naval marker through the local base-game icon route", () => {
    const devastatorMarker: TacticalMarker = {
      ...marker,
      id: "ctab-devastator-user:41",
      marker_type: "ctab_user_devastator_opfor_naval_none",
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\nato\\o_naval.paa"
    };
    const token = "d".repeat(64);
    const icon = createArmaMarkerIcon(devastatorMarker, token);
    const root = icon.options.html as HTMLElement;

    expect(root.querySelector<HTMLImageElement>(".arma-marker-texture")?.src)
      .toContain(`/marker-icon/${token}/ctab_user_devastator_opfor_naval_none?v=`);
  });

  it("requests a 60th Solar cTab texture through the loaded-mod icon route", () => {
    const solarMarker: TacticalMarker = {
      ...marker,
      id: "ctab-solar_60th-user:17",
      marker_type: "ctab_user_solar_60th_opfor_rifle_squad",
      icon_path: JSON.stringify([
        "ctab_mod_icon_v1",
        "@60th_Solar_Detachment_Aux_Mod",
        "0",
        "7de4bd5c",
        "\\z\\solar_60th\\addons\\equipment\\cTab\\img\\o_inf_rifle.paa"
      ])
    };
    const token = "f".repeat(64);
    const icon = createArmaMarkerIcon(solarMarker, token);
    const root = icon.options.html as HTMLElement;

    expect(root.querySelector<HTMLImageElement>(".arma-marker-texture")?.src)
      .toContain(`/marker-icon/${token}/ctab_user_solar_60th_opfor_rifle_squad?v=`);
  });

  it("uses crossed swords instead of a circular fallback for loc_Attack", () => {
    const attack: TacticalMarker = {
      ...marker,
      marker_type: "loc_Attack",
      icon_path: "\\A3\\ui_f\\data\\map\\markers\\military\\attack_CA.paa",
      color: "#ed1b24"
    };
    const icon = createArmaMarkerIcon(attack, "f".repeat(64));
    const root = icon.options.html as HTMLElement;
    const fallback = root.querySelector<HTMLElement>(".arma-marker-fallback");

    expect(fallback?.classList.contains("arma-marker-fallback-crossed-swords")).toBe(true);
    expect(fallback?.textContent).toBe("⚔");
  });

  it("keeps updated Metis frames behind their mounted modifier layers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), value => statuses.push(value));
    const frame = { ...marker, id: "metis-frame", marker_type: "mts_red_frameshape", icon_size: 256, label: "" };
    const modifier = { ...frame, id: "metis-modifier", marker_type: "mts_red_mod_infantry" };
    map.render({ ...snapshot, markers: [frame, modifier] });
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("fallback"));
    const originalModifier = element.querySelectorAll<HTMLElement>(".arma-marker-icon-host")[1]!;
    map.updateMarkers({ ...snapshot, markers: [{ ...frame, color: "#ff8080" }, modifier] });
    const frameElement = Array.from(element.querySelectorAll<HTMLElement>(".arma-marker-icon-host"))
      .find(item => item !== originalModifier)!;
    expect(originalModifier.isConnected).toBe(true);
    expect(Number(frameElement.style.zIndex)).toBeLessThan(Number(originalModifier.style.zIndex));
  });

  it("keeps unchanged markers mounted across authoritative snapshots and removes stale markers", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const element = document.createElement("div");
    document.body.append(element);
    const map = new TacticalMap(element, "a".repeat(64), () => undefined);
    const withMarker: SessionSnapshot = { ...snapshot, markers: [marker] };
    map.render(withMarker);
    const originalMarker = element.querySelector(".arma-marker-icon");

    map.render({ ...withMarker, entities: withMarker.entities.map((entity) => ({
      ...entity,
      position: { x: entity.position.x + 10, y: entity.position.y + 10 }
    })) });
    expect(element.querySelector(".arma-marker-icon")).toBe(originalMarker);

    map.render({ ...withMarker, markers: [] });
    expect(element.querySelector(".arma-marker-icon")).toBeNull();
  });

  it("replaces moved and renamed markers and removes their symbols, area outlines, and labels", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const createMap = vi.spyOn(L, "map");
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), (value) => statuses.push(value));
    let current = { ...snapshot, markers: [marker, { ...marker, id: "area", kind: "rectangle" as const, label: "Old area" }] };
    map.render(current);
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("fallback"));
    const leafletMap = createMap.mock.results.at(-1)?.value as L.Map;
    try {
      for (let index = 0; index < 30; index++) {
        current = { ...current, markers: current.markers.map((item) => ({
          ...item, label: `Updated ${item.id} ${index}`, position: { x: 1000 + index * 10, y: 2000 }
        })) };
        map.updateMarkers(current);
        expect(element.querySelectorAll(".arma-marker-icon")).toHaveLength(1);
        expect(element.querySelectorAll(".arma-marker-label")).toHaveLength(2);
        expect(element.textContent).not.toContain("Old area");
      }
      // An authoritative checkpoint also removes records whose deletion delta was missed.
      map.render({ ...current, markers: [] });
      expect(element.querySelectorAll(".arma-marker-icon, .arma-marker-label")).toHaveLength(0);
      const polygons: L.Polygon[] = [];
      leafletMap.eachLayer((layer) => { if (layer instanceof L.Polygon) polygons.push(layer); });
      expect(polygons).toHaveLength(1); // Only the fallback terrain boundary remains.
    } finally { leafletMap.remove(); createMap.mockRestore(); }
  });

  it("uses an explicit semantic fallback for Devastator-only cTab textures", () => {
    const checkpoint: TacticalMarker = {
      ...marker,
      id: "ctab-devastator-user:37",
      marker_type: "ctab_user_devastator_checkpoint_none",
      icon_path: "\\cTab\\img\\ckp_ca.paa"
    };
    const icon = createArmaMarkerIcon(checkpoint, "e".repeat(64));
    const root = icon.options.html as HTMLElement;
    const fallback = root.querySelector<HTMLElement>(".ctab-marker-fallback");

    expect(fallback?.textContent).toBe("CKP");
    expect(root.querySelector(".arma-marker-texture")).toBeNull();
  });
});

describe("own-position marker", () => {
  it("renders a compact own-position core with a normalized heading", () => {
    const icon = createOwnPositionIcon(450);
    const root = icon.options.html as HTMLElement;

    expect(icon.options.iconSize).toEqual([36, 36]);
    expect(root.querySelector(".own-position-core")).not.toBeNull();
    expect(root.querySelector(".own-position-ring")).toBeNull();
    expect(root.querySelector<HTMLElement>(".own-position-heading")?.style.transform).toBe("rotate(90deg)");
  });

  it("normalizes cTab symbol rotation", () => {
    const symbol = document.createElement("span");
    setOwnPositionDirection(symbol, -45);
    expect(symbol.style.transform).toBe("rotate(315deg)");
  });
});

describe("terrain source selection", () => {
  it("requests local tiles for the active terrain when Atlas does not list it", async () => {
    const request = vi.fn(async (url: string) => url.endsWith("/local/metadata")
      ? Response.json({ world_name: "Altis", size_in_meters: 30720, max_zoom: 7 })
      : new Response("", { status: 404 }));
    vi.stubGlobal("fetch", request);
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), status => statuses.push(status));
    map.render(snapshot);
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("ready"));
    expect(request.mock.calls.map(([url]) => url.split("/Altis/")[1])).toEqual(["metadata", "local/metadata"]);
    expect(statuses.at(-1)?.message).toContain("local satellite");
  });

  it("does not render a local texture with the wrong world size", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      world_name: "Altis", size_in_meters: 8192, max_zoom: 5
    })));
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    new TacticalMap(element, "a".repeat(64), status => statuses.push(status)).render(snapshot);
    await vi.waitFor(() => expect(statuses.at(-1)?.kind).toBe("fallback"));
    expect(element.querySelector(".leaflet-tile")).toBeNull();
  });

  it("discards a late fallback when the map is unequipped", async () => {
    let finish!: (value: Response) => void;
    const local = new Promise<Response>(resolve => { finish = resolve; });
    const request = vi.fn(async (url: string) => url.endsWith("/local/metadata")
      ? local : new Response("", { status: 404 }));
    vi.stubGlobal("fetch", request);
    const element = document.createElement("div");
    document.body.append(element);
    const statuses: TerrainStatus[] = [];
    const map = new TacticalMap(element, "a".repeat(64), status => statuses.push(status));
    map.render(snapshot);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    map.render({ ...snapshot, capabilities: { map: false, own_position: true, bft: false } });
    finish(Response.json({ world_name: "Altis", size_in_meters: 30720, max_zoom: 7 }));
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(statuses.at(-1)?.message).toContain("GPS");
    expect(element.querySelector(".leaflet-tile")).toBeNull();
  });
});

describe("catalog overzoom", () => {
  it("allows three browser zoom levels above native map tiles", () => {
    expect(catalogDisplayMaxZoom(6)).toBe(9);
    expect(catalogDisplayMaxZoom(23)).toBe(24);
  });
});
