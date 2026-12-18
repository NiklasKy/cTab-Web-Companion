# Changelog

All notable changes to cTab Web Companion are documented in this file.

## Unreleased

- Keep mission and terrain names inside the unit panel. Use a matching local Arma satellite layer when Atlas coverage is unavailable. Align the grid with the active terrain configuration.
- Add Adaptive, Squad and Command views with selectable contacts, team colors, live distances and cycling through overlapping contacts.
- Protect the player heading and symbols during label placement. Keep the player visible when Units is hidden and center correctly at terrain edges.
- Export Arma marker draw priority in snapshots and deltas. Preserve compound Metis symbols and support older marker records.
- Darken bright terrain by default while retaining Follow player, Center player, Muted map and all other map actions.
- Remove the map legend, persistent connection badge, cache and update counters, and diagnostics button. Show connection warnings only during interruptions or errors.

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
