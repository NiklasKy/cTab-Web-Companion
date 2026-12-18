import { describe, expect, it, vi } from "vitest";
import { normalizePairingCode, openViewer } from "./viewer";

describe("LAN viewer", () => {
  it("accepts only a complete manual code", () => {
    expect(normalizePairingCode("A912 7B8F-EC33")).toBe("a9127b8fec33");
    for (const bad of ["a9127b8fec3", "a9127b8fec333", "g9127b8fec33", "<img src=x>", "0".repeat(64)]) {
      expect(normalizePairingCode(bad)).toBeNull();
    }
  });

  it("consumes the fragment before requests and clears the display on revocation", async () => {
    const shell = document.createElement("main");
    document.body.replaceChildren(shell);
    const ticket = "b".repeat(64);
    history.replaceState(null, "", "/#pair=" + ticket);
    const fetcher = vi.fn(async () => ({ status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    try {
      const stop = vi.fn();
      const start = vi.fn((_status: (msg: string, kind: "connected" | "error") => void) => stop);
      openViewer(shell, start);
      expect(location.hash).toBe("");
      expect(shell.hidden).toBe(true);
      await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
      expect(fetcher).toHaveBeenCalledWith("/pair", expect.objectContaining({
        method: "POST", body: JSON.stringify({ code: ticket }), credentials: "same-origin"
      }));
      const status = start.mock.calls[0]![0];
      status("Connected", "connected");
      expect(shell.hidden).toBe(false);
      status("Expired", "error");
      expect(stop).toHaveBeenCalledOnce();
      expect(shell.isConnected).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      document.body.replaceChildren();
    }
  });
});
