import { SyncError, type Transport } from "./types";

/**
 * WebRTC DataChannel transport with manual (QR / text) signaling. No STUN/TURN: only candidates from the local
 * network are used, so nothing is sent to any server. Browser-only; the protocol above is tested without it.
 */

const GATHER_TIMEOUT_MS = 5_000;
/**
 * How long a pairing code stays usable. The timer covers the whole manual exchange (scan, read the reply, type or
 * scan it back), not just the network handshake, so it must be generous. A genuinely unreachable peer fails much
 * sooner through the ICE "failed" state below.
 */
export const PAIRING_WINDOW_MS = 10 * 60_000;
const HIGH_WATER = 1 << 20;

export interface PeerHandle {
  /** Resolves with a transport once the data channel is open. */
  opened: Promise<Transport>;
  close(): void;
}

export function isWebRtcAvailable(): boolean {
  return typeof RTCPeerConnection !== "undefined" && typeof CompressionStream !== "undefined";
}

function newConnection(): RTCPeerConnection {
  return new RTCPeerConnection({ iceServers: [] });
}

async function gather(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, GATHER_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

function wrapChannel(ch: RTCDataChannel, pc: RTCPeerConnection): Transport {
  ch.binaryType = "arraybuffer";
  const queue: Uint8Array[] = [];
  let waiter: ((v: Uint8Array | null) => void) | null = null;
  let closed = false;
  const end = () => {
    closed = true;
    waiter?.(null);
    waiter = null;
  };
  ch.onmessage = (ev) => {
    const f = new Uint8Array(ev.data as ArrayBuffer);
    if (waiter) {
      const w = waiter;
      waiter = null;
      w(f);
    } else queue.push(f);
  };
  ch.onclose = end;
  ch.onerror = end;
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed" || pc.connectionState === "disconnected") end();
  });
  ch.bufferedAmountLowThreshold = HIGH_WATER / 2;
  return {
    async send(frame) {
      if (closed || ch.readyState !== "open") throw new SyncError("closed", "The other device disconnected.");
      if (ch.bufferedAmount > HIGH_WATER) {
        await new Promise<void>((r) => {
          ch.addEventListener("bufferedamountlow", () => r(), { once: true });
        });
      }
      ch.send(frame as unknown as ArrayBuffer);
    },
    recv() {
      if (queue.length) return Promise.resolve(queue.shift()!);
      if (closed) return Promise.resolve(null);
      return new Promise((r) => {
        waiter = r;
      });
    },
    close() {
      try { ch.close(); } catch { /* ignore */ }
      try { pc.close(); } catch { /* ignore */ }
      end();
    },
  };
}

export function openedPromise(pc: RTCPeerConnection, getChannel: () => Promise<RTCDataChannel>, windowMs = PAIRING_WINDOW_MS): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new SyncError("expired", "The pairing code expired. Start again."));
      try { pc.close(); } catch { /* ignore */ }
    }, windowMs);
    void getChannel().then((ch) => {
      const ready = () => {
        clearTimeout(timer);
        resolve(wrapChannel(ch, pc));
      };
      if (ch.readyState === "open") ready();
      else ch.onopen = ready;
    });
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "failed") {
        clearTimeout(timer);
        reject(new SyncError("closed", "Could not connect. Make sure both devices are on the same Wi-Fi and it allows devices to talk to each other."));
      }
    });
  });
}

/** Host: creates the offer SDP. Call `acceptAnswer` once the joiner's reply code is available. */
export async function createHost(): Promise<{ offerSdp: string; acceptAnswer(sdp: string): Promise<void>; peer: PeerHandle }> {
  const pc = newConnection();
  const ch = pc.createDataChannel("fk-sync", { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await gather(pc);
  const offerSdp = pc.localDescription?.sdp;
  if (!offerSdp) throw new SyncError("closed", "Could not prepare a pairing code.");
  const opened = openedPromise(pc, async () => ch);
  opened.catch(() => undefined);
  return {
    offerSdp,
    async acceptAnswer(sdp) {
      await pc.setRemoteDescription({ type: "answer", sdp });
    },
    peer: { opened, close: () => pc.close() },
  };
}

/** Joiner: consumes the host's offer and returns the answer SDP. */
export async function createJoiner(offerSdp: string): Promise<{ answerSdp: string; peer: PeerHandle }> {
  const pc = newConnection();
  const chPromise = new Promise<RTCDataChannel>((resolve) => {
    pc.ondatachannel = (ev) => resolve(ev.channel);
  });
  await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await gather(pc);
  const answerSdp = pc.localDescription?.sdp;
  if (!answerSdp) throw new SyncError("closed", "Could not prepare a reply code.");
  const opened = openedPromise(pc, () => chPromise);
  opened.catch(() => undefined);
  return { answerSdp, peer: { opened, close: () => pc.close() } };
}
