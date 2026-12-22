# cTab Web Companion Local Test v55

This is an unsigned local development build. It is not a Workshop release and has not been approved by BattlEye.

## Before Starting

1. Close Arma 3 and any previous `ctab-web-companion.exe` process.
2. Keep BattlEye disabled for this local editor smoke test.
3. In the Arma 3 Launcher, add the complete `@cTab Web Companion Test v55` folder as a local mod. Disable the Workshop copy and older cWEB test builds for this run.
4. Confirm the Arma 3 Launcher displays the 512-pixel cWEB logo without a missing-picture warning.
5. Enable original `cTab` 2.2.2.1, cTab Devastator Edition 2.3.0.0, or the 60th Solar Detachment AuxMod together with this test mod, then start the 64-bit Arma 3 client. Load only one cTab provider at a time.

## Live Mission Test

1. Open the Eden Editor on Altis, place one playable unit, and start the scenario.
2. Wait up to ten seconds for the browser to open on a random `127.0.0.1` port.
3. Confirm that the map shows the local player and available cTab BFT contacts. Mission and terrain names should appear only in the open **Unit panel**. A healthy session should have no persistent connection badge or map legend.
4. Confirm that the local player uses the blue heading arrow with a soft glow. Turn, teleport or move the player and verify the heading. Its position should update within approximately 250 milliseconds without refreshing.
5. Enable player following, zoom in and out with the mouse wheel, and keep moving the player. Following must stay enabled and the map must continue tracking the player. Drag the map or press an arrow key over the map and confirm following turns off.
6. Create several icon markers with text on the Arma map. Their original Arma symbols should appear in the browser within approximately one second. Black outlines and internal black details must remain black while white icon areas receive the selected marker color.
7. Set markers to BLUFOR, OPFOR, Independent, Civilian, and Unknown side colors. Confirm that the browser shows blue, red, green, purple, and yellow instead of white.
8. Edit a marker's position, direction, color, alpha, text, or size and confirm the browser follows the change.
9. Create rectangle and ellipse markers. If the mission supports Arma polyline markers, create one as well.
10. Delete every test marker and confirm none remains in the browser after approximately one second.
11. Enable a Workshop marker pack, place one of its custom `CfgMarkers` icons, and select one of its custom `CfgMarkerColors` entries. Confirm the browser uses the mod icon and the same RGBA color as Arma instead of a fallback symbol or vanilla color. Also leave several custom markers on their default color and confirm inherited `CfgMarkers` colors, multitone black details, and white flag areas match Arma.
12. Refresh the browser tab and confirm the latest player position and marker state is restored.
13. Add at least one other cTab-equipped unit, one friendly group, and one occupied friendly vehicle. Compare their browser symbols, labels, colors, and movement with the original cTab display.
14. Move a BFT contact, change its group, enter or leave a vehicle, respawn it, and delete it. Membership should reconcile within a few seconds and movement should update at approximately 4 Hz.
15. Change a tracked group's size across the cTab team/squad/section thresholds. The black size dots must update within approximately two seconds without refreshing the page.
16. Create cTab user markers with a group-size overlay and reported movement direction. Confirm creation, update, deletion, and browser refresh behavior.
17. Confirm **Adaptive** starts with the panel closed. Switch to **Squad** for the team strip and **Command** for the unit list. Check that the view switch keeps the current center, zoom, follow state and tile filter. Select a list entry and verify the map locates the contact, shows its distance and releases following.
18. Toggle **Unit panel**, **Units**, **Markers**, **Grid**, **BFT names**, and **Muted map** independently. In a narrow window, use the left/right arrows or the ordinary mouse wheel over the toolbar to reach every control, including **Center player** and **Fit terrain**. Test keyboard navigation with Tab, Left/Right, Home, and End. Widen the window and confirm the scroll arrows disappear when everything fits.
19. Open **PLAYER UNITS** in each view. Confirm tracked human squadmates appear first, followed by groups and vehicles containing players. Exclude your position and AI-only contacts. Check that symbols fit without clipping and the list scrolls without widening the panel. Per-row coordinates and presence dots must stay hidden.
20. Collapse the left panel and confirm the map uses the released space. Reopen it with the floating **Units** control at the bottom-left map edge.
21. Confirm BFT symbols use bright blue while their names remain readable in compact dark labels over both bright and dark terrain. Disabling **BFT names** must keep the symbols visible.
22. Confirm **Muted map** starts enabled. On a near-white terrain confirm the switch darkens and desaturates only the terrain tiles without muting the grid, unit symbols, marker symbols, or labels.
23. Place a marker just west of the player. Its label must move clear of the player. Overlap a vehicle with a group, click the count and cycle both records with **Next**. Clear with Escape or a blank map click. Check that a player member takes precedence over an AI group, and verify that an AI-only contact stays identifiable when its name is hidden.
24. In **Adaptive**, place an isolated Arma dot named **Enemy**. Zoom between the 200 m, 100 m and 50 m scales. The name should remain visible with a gap from the dot. Move it near another symbol and check that the label moves or hides to avoid overlap.
25. Confirm the system panel shows the map source, detected cTab edition, terrain and **Collapse panel**. Check that the cache, update age and diagnostics action are absent.
26. End the mission. The browser may remain open, but its localhost server must stop accepting connections after the 15-second heartbeat grace period.
27. Start another mission without restarting Arma. The bridge must restart the companion and open the new protected localhost session automatically.

## Local terrain regression

1. Load CUP Terrains Core and CUP Terrains CWA. Open an Abel mission with a map item and no available Atlas layer.
2. Check the RPT for `Terrain source (world=abel, method=archive, workshop=853743366)`. The configuration may belong to Core, but the world file belongs to CWA.
3. Check **Unit panel** for **local satellite**. Verify that **Fit terrain** covers the island. At a 100 m grid scale, the point 7800 m east and 10200 m north should align with grid 078 026 on Abel.
4. Remove map access and confirm the local imagery disappears. Restore access and confirm the same terrain returns.

## Optional LAN testing

1. Start a mission with map access and open **Network sharing** using the top-right network icon on the PC. Confirm **LAN access** is off. Choose an active IPv4 adapter on a trusted Windows **Private** network. A public adapter must be unavailable.
2. Enable **LAN access**. The PC listens on the selected address on TCP 8765. If required, restrict the firewall exception to this companion executable, the private profile and the local subnet. Keep port forwarding off.
3. On a browser in the same subnet, scan the QR code or open the address and enter the 12-character code. The certificate is self-signed. Compare its SHA-256 fingerprint with **Verify the self-signed certificate** on the PC before trusting it. Use **Save public certificate** for manual verification if supported. Each activation creates a new certificate. Stop if your browser cannot verify it.
4. Leave the code unused for over two minutes and reopen the dialog. The same code should still work. Pair once and verify both the code and QR link change automatically. The previous credentials must fail. **Generate new code** replaces both without affecting paired devices. After eight failed attempts, use this button to resume pairing. At eight connected sessions, disconnect one device to show the next code. Keep links, codes and tactical screenshots private.
5. Verify the same player, contacts, markers, heading, grid and terrain on both screens. Try an Atlas terrain and a local satellite fallback. Change **Follow player**, zoom, tracking mode and **Muted map** on the tablet. The PC view must remain independent. Only the PC has a network button.
6. Reload a paired tab. Check that **Disconnect** removes its access while a second paired browser keeps working. Test **Disconnect all**, then turn off **LAN access** and verify the HTTPS address stops responding. The local browser must stay connected.
7. Re-enable sharing and test mission end, mission change and equipment loss. Existing viewers must lose access. The next mission starts with sharing off. Closing the PC browser alone leaves the listener active until sharing ends. Use **OPEN cWEB** to return to the controls.

## cTab BFT vehicle icons

Check a helicopter and a plane in the panel and on the map. Each should have one NATO symbol without the circular TAD contact and heading line. Nearby infantry groups must retain their size indicator.

1. Track a wheeled mechanized infantry vehicle with the cTab icon `\cTab\img\b_mech_inf_wheeled.paa` and an infantry group with an Arma icon.
2. Compare both contacts in cTab and the browser. The vehicle should show its wheeled symbol with the **AI** badge below it for an AI crew. The infantry group should retain its own symbol and group overlay.
3. Refresh the browser, toggle **Units** and check the same contacts on a paired device if available.

## Nearby Contacts

1. Compare a human squadmate, a mixed group and a player vehicle at nearby positions. Check the same three panel entries and distances at every zoom. Your position stays separate. A group or vehicle counts once regardless of crew size.
2. Zoom in and out with nearby contacts. The player arrow, unit and vehicle icons and group size indicators should keep their screen size. Move contacts closer together. Units stack when their centers are less than 10 CSS pixels apart in overview, 8 at intermediate zoom or 6 at close zoom. At 12 pixels you should be able to select each neighbor by its center, including near your arrow.
3. Place two icons on a unit sharing your position. Check a blue **+1** above the arrow and a gold **+1** below. Use **Next** to cycle each pair separately. Click a visible marker name to reach a covered icon. Toggle **Markers** and **Units** independently and check the remaining count.
4. Choose a stacked squadmate in the panel, move them clear and check that the distance updates and the stack disappears. In **Squad**, focus a strip button and check that a roster update preserves keyboard focus in the strip.

## AI Contacts

1. With BFT access, compare an AI-only group, a mixed group with an AI leader
   and human member, an AI-crewed vehicle, and a vehicle carrying a player.
   Only the mixed group and player vehicle belong in **PLAYER UNITS**.
   All tracked contacts must remain on the map; AI-only contacts have an
   **AI** badge below their normal symbol without changing their side color.
2. Move the AI contacts, hide **BFT names**, and overlap their labels. Their
   AI badges must remain visible. Toggle **Units** off and on: the own-position arrow stays visible. The switch controls
   both player and AI contacts, and the toolbar count includes both.
3. Enter or leave a tracked vehicle and join or leave a mixed group without
   changing its leader or name. After the next full BFT collection (normally
   about two seconds), the panel entry and badge must reflect the new crew
   or membership without duplicate symbols. Refresh the browser and confirm
   the same state is restored.
4. A connected headless client must not count as a human group member. For a
   tracked UAV, active human pilot or gunner control keeps it in the panel;
   a terminal connection without an active control role does not.
5. Repeat with original cTab, Devastator, and the 60th Solar provider. If only
   AI contacts are available, the panel should explain that no player contacts
   are available while the map continues displaying AI contacts.

## Metis Marker Components

1. Load Metis Marker (Workshop item 1508091616) with the complete matching cWEB
   test mod. Create a hostile marker with a frame, icon, echelon, unique
   designation, and additional information, such as a Guard Tower label.
2. Compare Arma and cWEB: the frame, internal symbol, echelon, and character
   textures must remain readable and aligned on the same center. Metis uses
   256-unit icon canvases with transparent padding; these must not be reduced
   to the vanilla 32-unit canvas.
3. Set the unique designation to **SIX**, higher formation to **COOL** and
   additional information to **6est**. At multiple scales, verify the label
   clears both rows of letters and any date group. Remove **COOL** and check
   that the free space becomes available to the label again.
4. Change the scale, identity/color, modifiers, alpha, and position. Confirm
   all components update together without leaving older symbols or labels.
   Delete the composite marker and refresh the browser; no components remain.
5. Compare vanilla markers and cTab user markers. Their normal dimensions,
   overlays, colors, and behavior must remain intact. Rectangle and ellipse
   dimensions continue to use world units rather than icon canvas dimensions.

## Long Mission Titles

1. Open a mission with a long name, including a name containing underscores
   without spaces. Confirm the title wraps within the left panel across at most
   three lines. Hover over it to read the complete name.
2. Resize the browser to a narrow or shorter window. The system cards
   and **Collapse panel** must stay within the panel.
   The friendly-unit list must remain independently scrollable.
3. Collapse the panel, and reopen it using the floating
   **Units** control. Repeat after a mission change to check the updated title.

## Pause Menu Browser Reopen

1. Close the browser tab during a running mission, press Escape, and select **OPEN cWEB**. The default browser must reopen the current localhost session with live data.
2. Close and reopen the pause menu several times. It must contain exactly one **OPEN cWEB** button at the top right of the screen, outside the left menu list. Confirm **CONTINUE** and the menu header retain their normal positions. Expand and collapse **CONFIGURE** repeatedly, including rapid clicks, and open **GAME**, **ADDON OPTIONS**, and available ACE settings. After returning from each dialog, all entries must remain readable and clickable, and **OPEN cWEB** must stay visible without covering them. Repeat with a large UI scale and the full mod preset that previously reproduced the overlap.
3. Repeat the browser reopen action. Each click must open one tab without resetting the mission state or revealing the browser token in the RPT.
4. During a mission, terminate only the test companion process. Allow recovery, wait at least five seconds, terminate it again, and immediately select **OPEN cWEB**. If this action triggers recovery, it must still open exactly one tab even after the automatic replacement-tab allowance has been used.
5. Repeat the menu checks with original cTab, Devastator Edition, and the 60th Solar AuxMod cTab provider, including a multiplayer mission. Record any UI-scale or other-mod conflicts.

## Multiplayer Reconciliation

Load a mission with at least 1,500 markers and watch several 30-second full
reconciliation cycles. Existing symbols must remain visible throughout chunk
delivery; unchanged symbols and terrain must not be removed and rebuilt.
Change and delete markers before a checkpoint, pan and zoom during delivery,
and refresh a second browser during delivery. Both browsers must converge to
the latest complete inventory without flashing an empty intermediate layer.
An incomplete checkpoint must preserve the previous complete state until the
next complete checkpoint arrives; capability revocation must still clear data.
Install the complete matching addon, bridge, and companion before this test.

For the 1.0.4 regression check, edit the same icon label and position repeatedly,
move a rectangle, and then delete both. Verify that old labels, positions,
and outlines disappear. A missed delta should also be repaired by the next
complete reconciliation, normally within 30 seconds plus collection time.
Use a mission with hundreds of markers and refresh the browser: all markers
must load, and subsequent edits and deletions must continue working.

Close only the browser's WebSocket connection using developer tools, or let
the computer suspend and resume. The page should reconnect on its own without
F5. The reconnect warning must disappear once the next complete snapshot arrives.
Retries back off to at most one attempt every ten seconds. If another
freeze occurs, record whether map controls still respond and note any visible
warning before refreshing. Check the RPT for `Publish failed` and record the field name.

1. Join a mission after other players have already placed regular Arma and cTab markers. Existing markers must appear within two seconds.
2. Let two players create and delete cTab markers at the same time. The browser must converge to the state currently visible in cTab without stale duplicates.
3. Rename an ACE group and move a player between groups without reopening cTab. Labels and membership must update within two seconds.
4. Let another group enter and drive a vehicle. Its marker must continue moving, and superseded individual or group markers must disappear within two seconds.
5. Join a mission whose PlanOps or Metis setup creates several thousand regular map markers. Existing BFT entities must be present as soon as the browser authenticates.
6. Keep that mission running for at least four hours. The browser must remain stable, marker changes must stay current, and the RPT must not contain repeating `uptime_ms` publish failures.

## Navigation Equipment Access

Run these checks while the browser remains open. Each equipment change should take effect within approximately one second without refreshing the page.

1. Remove every map, GPS, cTab device, and supported vehicle terminal from the local player. Confirm that terrain tiles, the coordinate grid, own position, regular markers, cTab markers, and BFT contacts are all hidden.
2. Equip only an `ItemMap`. Confirm that terrain tiles, the grid, and regular Arma markers are visible, while own position and BFT data remain hidden.
3. Equip only an `ItemGPS`. Confirm that the grid and own position are visible, while terrain tiles, regular Arma markers, and BFT data remain hidden.
4. Equip `ItemcTab`, `ItemAndroid`, or `ItemMicroDAGR`. Confirm that terrain, own position, regular markers, cTab markers, and permitted BFT contacts are visible.
5. Remove the handheld cTab device and occupy a cTab-enabled FBCB2 or TAD vehicle seat. Confirm that full cTab access remains available only while the player occupies the enabled seat.
6. Remove access again and confirm that already-rendered tactical entities and markers disappear instead of remaining cached in the browser.

## Terrain Catalog Resolution

1. Start Tanoa or a terrain variant that reports the Arma world name `Tanoa`. Confirm the browser loads the PlanOps `tanoa` map.
2. Start a community terrain represented in PlanOps Atlas by its exact world name. Confirm the terrain loads without a Companion code change.
3. If available, start a terrain whose Arma world name is a PlanOps alias. Confirm the canonical catalog map loads only when its world size matches the active Arma terrain.
4. Start a terrain absent from PlanOps Atlas that has a supported local PBO satellite layer. Check for **local satellite** in the open panel, then collapse it. Verify the map has no floating title. Check a road junction and a coastline against the in-game map at several zoom levels. Compare grid references against `mapGridPosition player` on both standard and offset terrains. Test **Muted map**, **Grid**, **Center player** and **Follow player**.
   - If the WRP size or material transforms disagree with the active terrain, or files are unavailable, expect the grid-only fallback.
   - Remove map access while local tiles are loading. No satellite imagery should remain. Re-equip the map and verify the current terrain loads again.
5. On Kamino, Jabiim, and G.O.S N'Djenahoud, confirm the terrain image, coordinate grid, player, BFT entities, and markers share the same Arma-local `0..worldSize` coordinate space despite the non-zero PlanOps raster origin.
6. On Vidda (`blud_vidda`, 12,288 metres), confirm the satellite map loads instead of the grid fallback. Compare player and marker positions with Arma, zoom across several levels, and reopen the browser to verify cached tiles. Atlas currently provides only a satellite layer for this terrain.
7. With AORAKI3 loaded, open Aoraki (Snow) (`usec_aoraki`, 20,480 metres). When Atlas has no coverage, expect **Aoraki (Snow) - local satellite**. Check the overview, both map edges and a recognizable valley at close zoom. Toggle **Muted map** and refresh the browser. The terrain and contact positions should stay aligned.

When reporting a terrain failure, note the map source message and remove the Arma
`-noLogs` launch option before collecting a new RPT. A startup-only RPT cannot
show which companion version or mission terrain actually ran.

Only validated heartbeat messages keep the companion alive. A repeated same-session failure can open at most one replacement tab; subsequent rate-limited recovery attempts remain silent. If a browser falls behind the live stream, it receives the current reconciled snapshot instead of silently dropping updates.

Only values already present in the local client's cTab lists and `allMapMarkers` result are exported. The adapter does not reconstruct server-only or encrypted marker data.

Base-game, BFT, and currently loaded mod marker textures are read from the player's own Arma 3 installation and converted on demand. A mod texture is searched only in the `Addons` directory reported for its loaded Steam Workshop item or local mod folder. Converted PNG files are stored only in `%LOCALAPPDATA%\cTabWeb\marker-cache\v1`. No extracted Arma, cTab, or third-party mod texture is included in this test package. Original-cTab-only `\cTab\img` texture paths retain a visible fallback in this build.

## RPT Check

Open the newest RPT below `%LOCALAPPDATA%\Arma 3\` and search for `cTab Web Companion`.

Expected lines:

```text
[cTab Web Companion] Native bridge accepted the start request.
[cTab Web Companion] Original cTab 2.2.2.1 adapter detected.
[cTab Web Companion] Initial live snapshot queued (... tracked entities, ... markers).
```

With the 60th Solar AuxMod, the adapter line must instead be:

```text
[cTab Web Companion] 60th Solar AuxMod cTab adapter detected.
```

Create at least one 60th cTab user marker that uses an AuxMod texture and
confirm that the real marker icon appears instead of only its text fallback.

Record any nearby `callExtension`, missing-extension, script, or companion error exactly as written.

## Shutdown and Recovery

Normal mission shutdown is automatic after the 15-second heartbeat grace period. `Stop-TestCompanion.ps1` remains available only as a manual recovery tool if a test process becomes stuck.
If no mission becomes ready, the unused companion exits after 60 seconds and is restarted automatically when a later mission publishes its first snapshot.
