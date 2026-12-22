# cTab Web Companion (cWEB)

Version 1.0.7 displays the cTab contacts and Arma markers visible to your
local player. View the read-only map on the game PC or pair another device
on your private network.

## Requirements

- 64-bit Arma 3 on Windows
- cTab 2.2.2.1, cTab Devastator Edition 2.3.0.0, or the cTab provider
  integrated into the 60th Solar Detachment AuxMod
- A modern default browser
- Internet access for uncached PlanOps Atlas terrain tiles

## Use

Load cWEB together with a supported cTab edition. The companion starts with
Arma and opens the browser when you enter a mission. If PlanOps Atlas has no
usable coverage, cWEB looks for a matching satellite layer in your Arma
installation or loaded terrain mods, including Aoraki (Snow) from AORAKI3.
If neither source is available, the terrain grid and permitted overlays remain visible.

Choose **Adaptive** to see marker names wherever they fit, **Squad** for a
strip of team members or **Command** for the unit list with live
distances. Click a symbol to inspect it. Use **Next** to cycle through nearby
contacts. **Muted map** darkens bright terrain without dimming markers.

If you close the browser tab, select **OPEN cWEB** at the top right of the mission pause menu
to reopen it. Mouse-wheel zoom keeps player-follow mode active. Dragging the
map or moving it with the arrow keys releases player following.

The page reconnects automatically after a temporary local connection interruption.
Marker edits and deletions are also checked against periodic complete map updates.
Large updates are assembled before replacing the visible inventory, preserving
existing symbols throughout the periodic reconciliation.

The **PLAYER UNITS** panel lists tracked human squadmates and each group or
vehicle containing a player. Each contact counts once at every zoom level.
Blue **+N** badges count additional units and gold badges count additional
map markers. Select **Next** to cycle through the corresponding stack.
AI-only contacts remain on the map with an **AI** badge, including when
BFT names are hidden. Open **Unit panel** to see the mission, terrain and map
source. Hover over a long mission title to see its complete name.

In narrow windows, use the left and right arrows or the mouse wheel over the top
toolbar to reach every map control. Touch scrolling and keyboard navigation are
also supported. Center player and Fit terrain remain available at every width.

Map icons respect their configured canvas size, including layered Metis markers.
Their textures are read from the player's loaded mods without bundling those
third-party assets in cWEB.

## Optional network sharing

By default, the companion listens only on the game PC. To view the same map
on a tablet, phone or another computer, open **Network sharing** on the PC.
Choose an adapter on a trusted Windows **Private** network and turn on
**LAN access**. Both devices must use the same IPv4 subnet. If needed, allow
the companion on TCP 8765 only for the private profile and local subnet.
Keep router port forwarding off.

Open the displayed HTTPS address or scan the QR code. Each activation creates
a self-signed certificate, so your browser may show a warning. Before pairing,
compare the SHA-256 fingerprint on the device with **Verify the self-signed
certificate** on the PC. Stop if you cannot verify a match.

For manual pairing, enter the 12-character code. Keep the link and code
private. They have no countdown during the current share. Each pairing
replaces both. Use **Generate new code** to replace them manually or resume
pairing after eight failed attempts.

Up to eight paired browsers can choose their own zoom, layers and tracking
view. Use **Disconnect** to remove a device or turn off **LAN access** to
stop sharing. Closing the PC tab leaves sharing active. Sharing ends when
the mission ends or changes, the player loses access to tactical data, or
the selected private network becomes unavailable.

## Server signature key

Servers using signature verification can copy `keys/cweb_1_0_0.bikey` to the
server's `keys` directory. Never distribute a `.biprivatekey` file.

PBO signature verification does not establish BattlEye approval for the native
bridge and companion binaries. Validate those exact release binaries on a
BattlEye-protected test server before advertising protected-server support.

The deprecated 32-bit Arma extension is intentionally not included.

## Source and support

For help with this mod, [join our Discord](https://discord.gg/C2adpmAsR9) and
open a support ticket. This invite automatically assigns the Mod Support role,
giving you access to the mod support area.

Please include the mod name, version, and a description of the issue. Add
screenshots or RPT logs when relevant.

- Source: https://github.com/NiklasKy/cTab-Web-Companion
- Issues: https://github.com/NiklasKy/cTab-Web-Companion/issues

Author: `[GRP9] NiklasKy`
