import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openedPromise, PAIRING_WINDOW_MS } from "@/lib/sync/webrtc";

class FakePc extends EventTarget {
  connectionState = "new";
  closed = false;
  close() {
    this.closed = true;
  }
}
class FakeChannel {
  readyState = "connecting";
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  binaryType = "";
  close() {}
  send() {}
}

describe("pairing window", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is long enough for a manual scan/reply round trip", () => {
    expect(PAIRING_WINDOW_MS).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it("does not give up after the old 30 s, and expires with its own error code at the end of the window", async () => {
    const pc = new FakePc();
    const ch = new FakeChannel();
    let outcome: unknown = "pending";
    openedPromise(pc as unknown as RTCPeerConnection, async () => ch as unknown as RTCDataChannel).then(
      (v) => (outcome = v),
      (e) => (outcome = e)
    );
    await vi.advanceTimersByTimeAsync(31_000);
    expect(outcome).toBe("pending");
    await vi.advanceTimersByTimeAsync(PAIRING_WINDOW_MS - 31_000 - 1);
    expect(outcome).toBe("pending");
    await vi.advanceTimersByTimeAsync(2);
    expect(outcome).toMatchObject({ name: "SyncError", code: "expired" });
    expect(pc.closed).toBe(true);
  });

  it("still fails fast, as a connection error, when ICE gives up", async () => {
    const pc = new FakePc();
    let outcome: unknown = "pending";
    openedPromise(pc as unknown as RTCPeerConnection, async () => new FakeChannel() as unknown as RTCDataChannel).then(
      (v) => (outcome = v),
      (e) => (outcome = e)
    );
    await vi.advanceTimersByTimeAsync(1_000);
    pc.connectionState = "failed";
    pc.dispatchEvent(new Event("connectionstatechange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome).toMatchObject({ code: "closed" });
  });

  it("resolves once the channel opens inside the window", async () => {
    const pc = new FakePc();
    const ch = new FakeChannel();
    let outcome: unknown = "pending";
    openedPromise(pc as unknown as RTCPeerConnection, async () => ch as unknown as RTCDataChannel).then((v) => (outcome = v));
    await vi.advanceTimersByTimeAsync(120_000);
    ch.onopen?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcome).toHaveProperty("send");
  });
});
