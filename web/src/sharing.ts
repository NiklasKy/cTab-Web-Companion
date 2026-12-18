import { appendText } from "./dom";

type Adapter = { ip: string; name: string; private: boolean };
type Viewer = { id: string; name: string; ip: string; online: boolean };
type Invite = { link: string; qr: string[]; code: string };
type Share = {
  ip: string; origin: string; fingerprint: string; certificate: number[];
  invite: Invite | null; devices: Viewer[];
};
type Status = { ready: boolean; adapters: Adapter[] | null; active: Share | null; limit: number };

function button(parent: HTMLElement, label: string, action: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "action-button";
  b.textContent = label;
  b.addEventListener("click", action);
  parent.append(b);
  return b;
}

function section(parent: HTMLElement, className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  parent.append(element);
  return element;
}

function drawQr(canvas: HTMLCanvasElement, rows: string[]): void {
  // The quiet zone is four modules on every edge.
  const scale = 5;
  canvas.width = canvas.height = (rows.length + 8) * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === "1") ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    }
  });
}

/** Only installed in an authenticated loopback tab. */
export function addSharingControl(header: HTMLElement, token: string): void {
  const dialog = document.createElement("dialog");
  dialog.className = "sharing-dialog";
  dialog.setAttribute("aria-labelledby", "sharing-title");
  document.body.append(dialog);
  const launch = button(header, "", () => {
    dialog.showModal();
    void update("discover");
  });
  launch.classList.add("network-button");
  launch.title = "Network sharing";
  launch.setAttribute("aria-label", launch.title);
  launch.setAttribute("aria-haspopup", "dialog");
  const glyph = document.createElement("img");
  glyph.alt = "";
  glyph.src = "/network.svg";
  launch.append(glyph);

  const heading = section(dialog, "sharing-heading");
  appendText(heading, "strong", "Network sharing").id = "sharing-title";
  const close = button(heading, "×", () => dialog.close());
  close.setAttribute("aria-label", "Close network sharing");
  const content = section(dialog, "sharing-content");
  const row = section(content, "sharing-row");
  const title = section(row, "sharing-title");
  appendText(title, "strong", "LAN access");
  appendText(title, "span", "Read-only · Ends with this mission");
  const toggle = button(row, "Off", () => void update(enabled ? "disable" : "enable", enabled ? {} : { ip: select.value }));
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-label", "Enable LAN access");
  toggle.setAttribute("aria-checked", "false");
  toggle.disabled = true;

  const select = document.createElement("select");
  select.setAttribute("aria-label", "Network adapter");
  content.append(select);
  const hint = appendText(content, "div", "Checking Windows network profiles…", "sharing-hint");
  const error = appendText(content, "div", "", "sharing-error");
  error.setAttribute("role", "alert");
  const panel = section(content, "sharing-panel");
  panel.hidden = true;
  const inviteBox = section(panel, "invite-box");
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "One-time pairing QR code");
  inviteBox.append(canvas);
  const info = section(inviteBox, "invite-info");
  appendText(info, "strong", "Pair a device");
  appendText(info, "span", "No time limit · Changes after pairing");
  appendText(info, "span", "Scan the QR code or open this address and enter the code.");
  const url = appendText(info, "strong", "", "sharing-url");
  const code = appendText(info, "strong", "", "sharing-code");
  const copy = button(info, "Copy pairing link", async () => {
    if (!active?.invite) return;
    const link = active.invite.link;
    try {
      await navigator.clipboard.writeText(link);
      if (active?.invite?.link !== link) return;
      copy.textContent = "Copied";
      window.setTimeout(() => { copy.textContent = "Copy pairing link"; }, 1800);
    } catch { error.textContent = "Clipboard unavailable. Use the address and code above."; }
  });
  const unavailable = appendText(panel, "span", "");
  const regenerate = button(panel, "Generate new code", () => void update("invite"));
  const security = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Verify the self-signed certificate";
  security.append(summary);
  appendText(security, "span", "Your browser may warn that the connection is not private. Compare the certificate’s SHA-256 fingerprint with this one before pairing. If you cannot verify it, stop. Each new LAN session has a different certificate.");
  const fingerprint = appendText(security, "div", "", "sharing-fingerprint");
  button(security, "Save public certificate", () => {
    if (!active) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([new Uint8Array(active.certificate)], { type: "application/pkix-cert" }));
    link.download = "cTab-Web-Companion.cer";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  panel.append(security);
  const devicesHeading = section(panel, "sharing-row");
  const count = appendText(devicesHeading, "strong", "Paired devices");
  const disconnectAll = button(devicesHeading, "Disconnect all", () => void update("disconnect_all"));
  disconnectAll.classList.add("danger");
  const list = section(panel, "sharing-devices");

  let active: Share | null = null;
  let ready = false;
  let busy = false;
  let pending: (() => void) | null = null;
  let lastDevices = "";
  let poll: number | undefined;
  let enabled = false;

  function renderToggle(): void {
    toggle.setAttribute("aria-checked", String(enabled));
    toggle.textContent = enabled ? "On" : "Off";
    toggle.disabled = busy || (!enabled && (!ready || !select.value || select.selectedOptions[0]?.disabled === true));
    select.disabled = enabled || select.options.length === 0;
    hint.textContent = enabled ? "Allow TCP 8765 on private networks only. Keep the pairing link private."
      : !select.value || select.selectedOptions[0]?.disabled
        ? "No private adapter. Check the Windows network profile on your trusted home network."
        : !ready ? "Join a mission with map access to enable sharing."
          : "Use a trusted private network. Both devices must be on the same subnet.";
  }

  function render(next: Status): void {
    const previousLink = active?.invite?.link;
    active = next.active;
    enabled = active !== null;
    ready = next.ready;
    launch.classList.toggle("sharing-on", enabled);
    launch.title = enabled ? "Network sharing · On" : "Network sharing";
    if (next.adapters) {
      const previous = select.value;
      select.replaceChildren();
      for (const adapter of next.adapters) {
        const option = new Option(adapter.name + " · " + adapter.ip + (adapter.private ? "" : " (not private)"), adapter.ip);
        option.disabled = !adapter.private;
        select.append(option);
      }
      const selected = active?.ip ?? next.adapters.find(a => a.ip === previous && a.private)?.ip
        ?? next.adapters.find(a => a.private)?.ip ?? next.adapters[0]?.ip;
      if (selected) select.value = selected;
    }
    panel.hidden = !active;
    const invite = active?.invite;
    inviteBox.hidden = !invite;
    if (invite?.link !== previousLink) copy.textContent = "Copy pairing link";
    if (invite && active) {
      if (invite.link !== previousLink) drawQr(canvas, invite.qr);
      url.textContent = active.origin;
      code.textContent = invite.code.toUpperCase().match(/.{4}/g)?.join(" ") ?? "";
    } else {
      canvas.width = 0;
      code.textContent = "";
    }
    fingerprint.textContent = active?.fingerprint ?? "";
    const devices = active?.devices ?? [];
    regenerate.disabled = devices.length >= next.limit;
    unavailable.hidden = !!invite;
    unavailable.textContent = regenerate.disabled
      ? "Device limit reached. Disconnect a device to show the next code."
      : "Pairing paused after too many attempts. Generate a new code to resume.";
    count.textContent = "Paired devices · " + devices.length + "/" + next.limit;
    disconnectAll.hidden = devices.length === 0;
    const key = JSON.stringify(devices);
    if (key !== lastDevices) {
      lastDevices = key;
      list.replaceChildren();
      if (!devices.length) appendText(list, "span", "No devices paired yet.");
      for (const device of devices) {
        const entry = section(list, "sharing-row");
        const label = section(entry, "sharing-title");
        appendText(label, "strong", device.name + (device.online ? " · Online" : " · Offline"));
        appendText(label, "span", device.ip);
        const remove = button(entry, "Disconnect", () => void update("disconnect", { id: device.id }));
        remove.classList.add("danger");
        remove.setAttribute("aria-label", "Disconnect " + device.name + " " + device.ip);
      }
    }
  }

  async function update(action: string, args: Record<string, string> = {}): Promise<void> {
    if (busy) {
      // A background refresh must not swallow a click on Disconnect or Off.
      if (action !== "status") pending = () => void update(action, args);
      return;
    }
    window.clearTimeout(poll);
    busy = true;
    if (action !== "status") {
      error.textContent = "";
      toggle.disabled = true;
    }
    try {
      const res = await fetch("/sharing", {
        method: "POST", cache: "no-store", redirect: "error", mode: "same-origin",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action, ...args }), signal: AbortSignal.timeout(6000)
      });
      if (!res.ok) {
        error.textContent = res.status === 404 ? "Network sharing unavailable." : (await res.text()).slice(0, 160);
        return;
      }
      const next = await res.json() as Status;
      if (!dialog.open) next.active = next.active ? { ...next.active, invite: null } : null;
      render(next);
    } catch {
      error.textContent = "Cannot reach the local companion.";
    } finally {
      busy = false;
      renderToggle();
      if (pending) {
        const run = pending;
        pending = null;
        run();
      } else if (dialog.open || enabled) {
        poll = window.setTimeout(() => void update("status"), dialog.open ? 1200 : 5000);
      }
    }
  }
  // Restore the active indicator if a second local tab is opened during sharing.
  void update("status");
  window.addEventListener("focus", () => { if (!dialog.open) void update("status"); });
  dialog.addEventListener("close", () => {
    active = null;
    panel.hidden = true;
    canvas.width = 0;
    code.textContent = "";
    if (!enabled) window.clearTimeout(poll);
  });
}
