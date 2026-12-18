import { appendText } from "./dom";

type StatusHandler = (message: string, kind: "waiting" | "connected" | "error") => void;

export function normalizePairingCode(raw: string): string | null {
  const clean = raw.replace(/[ -]/g, "").toLowerCase();
  return /^[a-f0-9]{12}$/.test(clean) ? clean : null;
}

async function request(code?: string): Promise<number> {
  const options: RequestInit = {
    mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(6000)
  };
  if (code !== undefined) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify({ code });
  }
  try {
    return (await fetch(code === undefined ? "/session" : "/pair", options)).status;
  } catch { return 0; }
}

/** LAN tabs never handle a local browser token. The HTTPS server authenticates
 *  requests with its host-only cookie, including the WebSocket upgrade. */
export function openViewer(shell: HTMLElement, start: (status: StatusHandler) => () => void): void {
  const ticket = new URLSearchParams(location.hash.slice(1)).get("pair");
  if (location.hash) history.replaceState(null, "", "/");
  shell.hidden = true;
  const gate = document.createElement("section");
  gate.className = "viewer-gate";
  const card = document.createElement("form");
  const logo = document.createElement("img");
  logo.src = "/grp9-logo.png";
  logo.alt = "";
  card.append(logo);
  appendText(card, "strong", "cTab Web Companion");
  const message = appendText(card, "span", "Connecting to the game PC…");
  message.setAttribute("role", "status");
  const input = document.createElement("input");
  input.setAttribute("aria-label", "Pairing code");
  input.placeholder = "XXXX XXXX XXXX";
  input.spellcheck = false;
  input.autocomplete = "one-time-code";
  input.maxLength = 16;
  const submit = document.createElement("button");
  submit.className = "action-button";
  submit.textContent = "Pair device";
  input.hidden = submit.hidden = true;
  card.append(input, submit);
  gate.append(card);
  shell.after(gate);

  let stop: (() => void) | null = null;
  let ended = false;
  const prompt = (text: string): void => {
    shell.hidden = true;
    gate.hidden = false;
    message.textContent = text;
    input.hidden = submit.hidden = false;
    submit.disabled = false;
  };
  const disconnect = (): void => {
    ended = true;
    stop?.();
    shell.remove();
    prompt("Sharing ended. Use a new code from the game PC to reconnect.");
  };
  const status: StatusHandler = (_, kind) => {
    if (ended) return;
    if (kind === "error") { disconnect(); return; }
    gate.hidden = kind === "connected";
    shell.hidden = !gate.hidden;
    if (!gate.hidden) {
      message.textContent = "Waiting for the game PC. Reconnecting…";
      void request().then(result => {
        if (result === 401 && !gate.hidden && !ended) disconnect();
      });
    } else {
      window.dispatchEvent(new Event("resize"));
    }
  };

  const join = async (code?: string): Promise<void> => {
    submit.disabled = true;
    const result = await request(code);
    if (result !== 204) {
      prompt(result === 0 ? "Cannot reach the game PC. Check the network and sharing settings."
        : code === undefined ? "Enter the one-time code from Network sharing on the game PC."
          : "Pairing failed. Check the current code under Network sharing on the game PC.");
      return;
    }
    if (ended) { location.reload(); return; }
    input.hidden = submit.hidden = true;
    input.value = "";
    message.textContent = "Loading tactical display…";
    stop = start(status);
  };
  card.addEventListener("submit", event => {
    event.preventDefault();
    if (submit.disabled || submit.hidden) return;
    const code = normalizePairingCode(input.value);
    if (code) void join(code);
    else prompt("Enter all 12 characters shown on the game PC.");
  });
  void join(ticket && /^[a-f0-9]{64}$/.test(ticket) ? ticket : undefined);
}
