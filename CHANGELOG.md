# Changelog

All notable changes to cTab Web Companion are documented in this file.

## Unreleased

- Keep the player arrow and BFT icons at their normal size at every zoom level, even when units are close together.

## 1.0.7 - 2026-12-20

- Load Aoraki (Snow) from the installed AORAKI3 mod when Atlas has no matching map. Support older world files with a separate satellite texture archive.
- Include tracked human squadmates in the unit panel and count every BFT contact except your own position in the Units toolbar.
- Keep nearby units separate at more zoom levels. Blue counts show additional units and gold counts show additional map markers.
- Select closely spaced units by clicking near their centers. Click a marker name to inspect it even when a unit covers its icon.
- Show one cTab aircraft symbol on the map and in the unit panel. The separate air contact symbol belongs to the aircraft display.

## 1.0.6 - 2026-12-18

- View the map on a second device over a private LAN. Pair with a QR code or a 12-character code. There is no countdown, and each pairing generates a fresh code.
- Switch between Adaptive, Squad and Command views. Select contacts, check distances and cycle through overlapping units.
- Use matching satellite imagery from Arma or terrain mods when PlanOps Atlas has no usable map. The grid follows the active terrain, including CUP Terrains CWA maps such as Abel.
- Restore missing cTab vehicle icons and respect Arma marker drawing priorities. Adaptive shows labels at any zoom where they fit and keeps Metis text clear.
- Reduce map clutter with a simpler unit panel and a muted terrain view. Follow player and Center player remain available, and your position stays visible when units are hidden.

## 1.0.5 - 2026-11-29

- Keep all top map controls reachable in narrow windows using visible scroll
  arrows, ordinary mouse-wheel scrolling, touch gestures, and keyboard navigation.
- Retain Center player and Fit terrain at every window width and hide the scroll
  arrows automatically when the complete toolbar fits.
- Respect the configured CfgMarkers canvas size when rendering map icons,
  keeping Metis frame, modifier, echelon, and text components at their native scale.
- Preserve custom icon sizes in full snapshots and marker updates with bounded
  protocol validation and a compatible default for older exporters.
- Keep Metis frames behind their modifier and character layers when a frame
  changes independently, and position labels outside the configured icon canvas.

## 1.0.4 - 2026-11-23

- Assemble large authoritative checkpoints completely before replacing the
  published inventory. Keep existing map symbols mounted during the periodic
  30-second reconciliation and retain the last complete state on missing chunks.
- Include bounded inventory counts in split Arma exports and browser frames;
  keep movement, heartbeats, and browser refreshes available during assembly.
- List only player-containing BFT groups and vehicles in the left panel while
  retaining AI contacts on the map with an always-visible AI badge.
- Export AI classification for supported cTab providers, including mixed groups,
  human vehicle occupants, active UAV operators, and headless-client exclusion.
  Refresh classification when control changes and preserve it during movement.
- Move OPEN cWEB to a standalone button at the top right of the pause menu.
  Stop moving the menu header and Continue button or intercepting Configure,
  preventing conflicts with Game settings and additional mod menu entries.
- Keep long mission titles within the unit panel and wrap them across up to
  three lines, with the complete name available on hover.
- Prevent mission titles from widening the system cards and clipping the
  diagnostics and collapse buttons.
- Update Vite, Vitest, and source-map-js to patched versions so the frontend
  dependency audit passes during packaging.

## 1.0.3 - 2026-09-30

- Add read-only adapter support for the cTab provider integrated into the
  60th Solar Detachment AuxMod through `solar_60th_equipment_cTab`.
- Recognize the AuxMod's cTab marker texture paths and resolve those textures
  from the player's loaded local mod without packaging third-party assets.
- Expose the 60th Solar provider in the protocol, browser diagnostics, and
  adapter regression tests while retaining original and Devastator support.

## 1.0.2 - 2026-09-26

- Load satellite-only Atlas terrains such as Vidda when no supported topographic
  layer is available, while retaining topographic preference on other terrains.
- Place the pause-menu browser action directly below Continue, including after
  expanding or collapsing Configure.
- Keep concurrent Arma exports ordered and periodically reconcile the complete
  marker state to repair missed edits and deletions.
- Retry busy Windows named pipes when consecutive tactical updates arrive.
- Skip markers deleted during collection and identify rejected marker fields
  in diagnostics without logging their contents.
- Reconnect interrupted or stalled browser sessions automatically and replace
  stale state with the current authoritative snapshot.
- Split large reconciled snapshots into bounded browser messages and keep
  slow browser connections from holding the tactical-state lock.
- Batch map updates per animation frame, avoid rebuilding the unit panel for
  marker-only changes, and reduce label collision layout work.

## 1.0.1 - 2026-09-08

- Keep player-follow mode active while zooming with the mouse wheel.
- Add an `OPEN cWEB` action to the Arma pause menu for reopening the running
  companion in the default browser.
- Preserve manual browser-open requests during companion recovery without
  opening an additional automatic tab or replaying old browser requests.
- Reject unexpected fields in authenticated browser-control messages.

## 1.0.0 - 2026-09-06

- Add a protected localhost browser display for locally visible cTab and Arma
  map data.
- Support original cTab 2.2.2.1 and cTab Devastator Edition 2.3.0.0.
- Display the local player, friendly BFT groups and vehicles, cTab user
  markers, and regular Arma map markers.
- Extract loaded mod marker icons and colors on demand without packaging
  third-party assets.
- Resolve supported terrain maps through PlanOps Atlas with a bounded local
  cache and coordinate-grid fallback.
- Add player following, label collision handling, map muting, and independent
  visibility controls.
- Add automatic companion lifecycle handling and privacy-safe diagnostics.
- Publish the cWEB launcher branding and signed `cweb_1_0_0` PBO release.
- Target 64-bit Arma 3 without shipping the deprecated 32-bit extension.
