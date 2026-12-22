# cTab Web Companion

cTab Web Companion is a read-only Arma 3 client mod that mirrors cTab and regular map data into a browser on the same computer. Optional LAN sharing lets other devices on a trusted private network display the map.

## Status

Version 1.0.7 supports original cTab 2.2.2.1, cTab Devastator Edition 2.3.0.0, and the cTab provider integrated into the 60th Solar Detachment AuxMod through one shared read-only adapter contract. It includes lifecycle heartbeats, automatic companion shutdown and bounded restart, safe cache limits, and non-tactical diagnostics alongside the live map and adapter implementation.

The first edition targets:

- cTab 2.2.2.1 (original edition)
- cTab 2.3.0.0 (Devastator Edition)
- 60th Solar Detachment AuxMod (`solar_60th_equipment_cTab`)
- Regular Arma map markers
- Vanilla and community terrains resolved by exact Arma world name or catalog alias through PlanOps Atlas and cached locally
- Steam Workshop-only installation and updates

The display is read-only. Marker editing, cTab messaging, video feeds and internet hosting are outside the scope.

Author: `[GRP9] NiklasKy`

## Intended Player Experience

1. Subscribe to the Workshop item.
2. Enable it together with a supported cTab edition in the Arma 3 Launcher.
3. Start Arma normally through Steam.
4. The bundled local companion starts automatically.
5. The browser opens when the player enters a mission.
6. Terrain tiles are downloaded from PlanOps Atlas on demand and cached for later use. Topographic layers are preferred; satellite-only terrains such as Vidda use their satellite layer. If Atlas has no usable map, the companion looks for a matching satellite layer in the local Arma installation or the active terrain mod.

Use **OPEN cWEB** at the top right of the mission pause menu to reopen a closed browser tab.

### Network sharing

1. Enter a mission with map access. On the game PC, click the network icon at the right of the top bar.
2. Select the Windows adapter connected to your trusted private network and enable **LAN access**. The second device needs a browser on the same IPv4 subnet. Only the game PC needs Arma.
3. Scan the QR code or open the displayed HTTPS address and enter the 12-character code. Keep the code and link private. They have no countdown while sharing is active. Pairing consumes both and automatically displays a fresh invitation for the next device. Choose **Generate new code** to replace both at any time or to resume pairing after eight failed attempts.
4. The companion generates a new self-signed certificate for each activation. Expand **Verify the self-signed certificate** on the PC and match the SHA-256 fingerprint on the other device before trusting it. **Save public certificate** exports the public certificate for clients that support explicit trust. If your browser cannot verify or trust it, use the local display. Never disable browser certificate checks.
5. The PC displays paired browser sessions and their IP addresses. Each viewer controls its own zoom, layers, tracking view, player follow and map brightness. Use **Disconnect** to revoke one session, **Disconnect all** to revoke all sessions and replace the current invitation, or turn off **LAN access** to close the listener.

Sharing is off by default. Windows must classify the selected network as **Private**. If the firewall blocks access, allow only the companion executable on TCP 8765 on that private network from the local subnet. Keep router port forwarding disabled. The companion never changes firewall rules or network profiles. Closing the PC browser keeps sharing active. Reopen **OPEN cWEB** in Arma to manage it.

Sharing stops at mission end, mission change, loss of a map, position or BFT capability, network profile or adapter loss, and companion shutdown. A new session or an IP address change requires pairing again. The existing heartbeat timeout covers interrupted game shutdowns.

### Terrain sources

1. The companion tries cached or online PlanOps Atlas coverage first.
2. Missing or incompatible metadata, or a completely unavailable tile view, triggers the local satellite fallback. The addon checks the loaded PBOs for the exact world file path once per mission. This resolves split installations such as CUP Terrains Core and CWA, where the configuration and the WRP belong to different mods. The active terrain must have a matching WRP world size and a complete set of supported PBO satellite textures with verifiable material transforms. The local view uses geographic texture data, without the in-game vector overlays for buildings and place names. No Arma or Workshop assets are included in the mod package.
3. Encrypted EBOs, unavailable mod directories and unsupported map layouts can leave only the coordinate grid. GPS-only access continues to show the grid and own position without loading map imagery.

The **Unit panel** shows the mission, terrain and active map source. Grid lines use the active world's CfgWorlds offsets, signed steps and label formats. Player and marker positions stay in local Arma metres. Older snapshots that lack grid settings use the standard metric grid.

### Tracking views

- **Adaptive** starts with the map expanded. Map marker labels appear at every zoom level where they fit. Group, vehicle and cTab point names take priority over regular map labels. Zoom in for squad names, then individual AI names.
- **Squad** puts human squad members in a scrollable strip using their team colors and gives their names priority.
- **Command** opens the **Unit panel** with live distances. The panel is available in every view.

**PLAYER UNITS** lists tracked human squadmates, groups with players and vehicles with players. Each cTab contact counts once, even when several players share a group or vehicle. The **Units** toolbar count also includes AI contacts. Both counts exclude your own position and stay independent of zoom.

Click a symbol to inspect it. A blue **+N** above the symbol counts additional units. A gold **+N** below it counts additional map markers. Use **Next** to cycle within a stack, or select a unit directly in the panel. You can also click a marker name when a unit covers the marker. Press Escape or click empty map space to clear the selection. The blue arrow indicates your heading and remains visible with **Units** off whenever your equipment provides a position.

**Follow player** stays enabled during wheel zoom and view changes. Dragging, arrow-key panning, choosing a unit from a list or using **Fit terrain** releases follow mode. **Center player** recenters once. **Muted map** starts enabled and only darkens the terrain tiles.

The web display uses each Arma marker's local drawing priority within its layer. Older records default to zero. Metis frames stay beneath their modifiers.

No separate shortcut, administrator installation, or manually started web server is intended.

## Support

For help with this mod, [join our Discord](https://discord.gg/C2adpmAsR9) and
open a support ticket. This invite automatically assigns the Mod Support role,
giving you access to the mod support area.

Please include the mod name, version, and a description of the issue. Add
screenshots or RPT logs when relevant.

## Developer Validation

Use Node.js 22.13+ on the 22.x line or Node.js 24 LTS for the frontend tests.
Build the frontend before running Rust commands because the companion executable embeds the production web assets.

```powershell
npm ci
npm run typecheck
npm test
npm run build
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
hemtt check
hemtt build
```

The same validation can be run with `./tools/Test-Project.ps1`.

The frontend wrapper uses an isolated temporary source copy because Vite treats the `#` in this repository's parent path as a URL fragment. It removes the copy after each command and copies only generated `web/dist` assets back after a successful build.

## Local Test Mod

Build the complete unsigned local test mod with:

```powershell
.\tools\Build-TestMod.ps1
```

The command runs the project validation suite, then creates:

- `build\@cTab Web Companion Test v55` for the Arma Launcher **Local mod** action
- `build\cTab-Web-Companion-Test-v55.zip` as a portable copy of the same folder

The generated `README_TESTING.md` contains the editor, browser, RPT, and shutdown checklist. BattlEye must remain disabled for this unsigned development smoke test.

## Public Release

Build the signed Publisher folder and matching release archive with:

```powershell
.\tools\Build-PublicMod.ps1
```

The command expects the private `cweb_1_0_0.biprivatekey` and its public
`cweb_1_0_0.bikey` counterpart in the sibling `Arma 3 Mod BiKey` directory by
default. Use `-PrivateKeyPath` for another private location. The private key is
never copied into the repository, Publisher folder, or archive.

If the Arma signing utilities are not available on `PATH` or in Steam's
standard Program Files library, pass their directory explicitly:

```powershell
.\tools\Build-PublicMod.ps1 -SigningToolsDirectory "X:\SteamLibrary\steamapps\common\Arma 3 Tools\DSSignFile"
```

The generated Publisher folder is `build\public\1.0.7\@cTab Web Companion`.
PBO signature verification and BattlEye approval of the native binaries remain
separate release checks.

## Git Policy

Commits and pushes require the project owner's explicit approval immediately before each action.
