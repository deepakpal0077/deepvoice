/* Deepvoice — Supabase Edge Function `tts`.
 *
 * Renders text to a real MP3 with free Microsoft Edge neural voices
 * (300+ voices: English accents, Hindi, 70+ languages).
 *
 * Deploy from the Supabase Dashboard → Edge Functions → Deploy a new function →
 * name it `tts` → paste this file → Deploy (keep "Verify JWT" ON).
 * Or with the Supabase CLI:  supabase functions deploy tts
 *
 * Request  : POST /functions/v1/tts  { text, voice, ratePct, pitchHz, volumePct }
 * Response : audio/mpeg bytes  (or JSON { error } on failure)
 */

import { createHash, randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import { WebSocket } from "npm:ws@8.18.0";

const EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const EDGE_COPYRIGHT = "Copyright (C) Microsoft Corporation. All rights reserved.";
const EDGE_GEC_VERSION = "2-143.0.3650.96";
const EDGE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const EDGE_HOST = "speech.platform.bing.com";
const EDGE_VOICE_RE = /^[a-z]{2,3}-[A-Za-z]{2,4}(?:-[A-Za-z]+)?-[A-Za-z0-9]+Neural$/;
const OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}

/* ------------------------- Edge GEC token (v2) ---------------------------- */

function rol16(v: number) {
  return ((v << 16) | (v >>> 16)) >>> 0;
}
function swapAndMultiply(value: number, mults: number[]) {
  let v = value >>> 0;
  for (const m of mults) v = Math.imul(rol16(v), m) >>> 0;
  return v;
}
const S1 = { swappedWord: 0xef0569fb, swappedSum: 0x76f50f34, swappedProduct: 0xc3efea97 };
const S2 = { swappedWord: 0xc31713db, swappedSum: 0x1881ce3c, swappedProduct: 0x35bd1ec9 };
const M1 = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83];
const M2 = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69];

function swapTerm(word: number, key: number, mults: typeof S1) {
  const sum = (Math.imul(word, key) + Math.imul(rol16(word), mults.swappedWord)) >>> 0;
  const product = Math.imul(rol16(sum), mults.swappedSum) >>> 0;
  return (Math.imul(rol16(product), mults.swappedProduct) + product) >>> 0;
}

function secMsGec(messageBytes: Uint8Array, digest: Uint8Array): Uint8Array {
  const dv = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const key1 = (dv.getUint32(0, true) | 1) >>> 0;
  const key2 = (dv.getUint32(4, true) | 1) >>> 0;
  const len = Math.ceil(messageBytes.length / 8) * 8;
  const padded = new Uint8Array(len);
  padded.set(messageBytes);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let off = 0; off < len; off += 8) {
    const w1 = words.getUint32(off, true);
    const w2 = words.getUint32(off + 4, true);
    lastSwap = swapTerm(w2, key2, S2);
    swapSum = (swapSum + swapTerm(w1, key1, S1) + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul((mix + w1) >>> 0, key1), M1);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul((mix + w2) >>> 0, key2), M2);
    mixSum = (mixSum + mix) >>> 0;
  }
  const out = new Uint8Array(8);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, (lastSwap ^ mix) >>> 0, true);
  odv.setUint32(4, (swapSum ^ mixSum) >>> 0, true);
  return out;
}

function toHexUpper(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s.toUpperCase();
}

function edgeGecToken(now = Date.now()) {
  const unix = Math.floor(now / 1000);
  const ticks = unix + 11644473600;
  const rounded = ticks - (ticks % 300);
  const message = new TextEncoder().encode(EDGE_COPYRIGHT + String(rounded * 10000000) + EDGE_TOKEN);
  const digest = new Uint8Array(createHash("sha256").update(message).digest());
  const hash = toHexUpper(secMsGec(message, digest));
  return `${hash}-${toHexUpper(digest)}`;
}

function xmlEscape(s: string) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/* --------------------------- Edge TTS protocol ---------------------------- */

type SynthOpts = {
  voice: string;
  text: string;
  ratePct?: number;
  pitchHz?: number;
  volumePct?: number;
  timeoutMs?: number;
};

function edgeSynthesizeOnce({ voice, text, ratePct = 0, pitchHz = 0, volumePct = 0, timeoutMs = 18000 }: SynthOpts): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const connId = randomUUID();
    const token = edgeGecToken();
    const url =
      `wss://${EDGE_HOST}/consumer/speech/synthesize/readaloud/edge/v1` +
      `?TrustedClientToken=${EDGE_TOKEN}&Sec-MS-GEC=${encodeURIComponent(token)}` +
      `&Sec-MS-GEC-Version=${EDGE_GEC_VERSION}&ConnectionId=${connId}`;

    const audioChunks: Uint8Array[] = [];
    let settled = false;
    let ws: WebSocket | null = null;

    const finish = (err: Error | null, audio?: ArrayBuffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws?.terminate(); } catch { /* ignore */ }
      if (err) reject(err);
      else resolve(audio as ArrayBuffer);
    };

    const timer = setTimeout(() => finish(new Error("Neural voice timed out — try again.")), timeoutMs);

    try {
      ws = new WebSocket(url, {
        headers: {
          "User-Agent": EDGE_UA,
          "Origin": EDGE_ORIGIN,
          "Pragma": "no-cache",
          "Cache-Control": "no-cache",
        },
        handshakeTimeout: 8000,
      });
    } catch (e) {
      finish(new Error("Could not open neural voice connection: " + (e instanceof Error ? e.message : String(e))));
      return;
    }

    ws.on("open", () => {
      const ts = new Date().toUTCString();
      const config = {
        context: {
          synthesis: {
            audio: {
              metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
              outputFormat: OUTPUT_FORMAT,
            },
          },
        },
      };
      ws!.send(`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n${JSON.stringify(config)}`);

      const reqId = randomUUID().replace(/-/g, "");
      const lang = voice.split("-").slice(0, 2).join("-");
      const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
      const rate = Math.round(ratePct);
      const pitch = Math.round(pitchHz);
      const volume = Math.round(volumePct);
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'>` +
        `<voice name='${voice}'><prosody pitch='${sign(pitch)}Hz' rate='${sign(rate)}%' volume='${sign(volume)}%'>` +
        `${xmlEscape(text)}</prosody></voice></speak>`;
      ws!.send(`X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toUTCString()}\r\nPath:ssml\r\n\r\n${ssml}`);
    });

    ws.on("message", (data: unknown, isBinary: boolean) => {
      if (settled) return;
      try {
        const buf = Array.isArray(data)
          ? Buffer.concat(data as Buffer[])
          : Buffer.isBuffer(data)
          ? (data as Buffer)
          : Buffer.from(data as ArrayBuffer);
        if (isBinary) {
          if (buf.length < 2) return;
          const hlen = buf.readUInt16BE(0);
          if (buf.length < 2 + hlen) return;
          const header = buf.subarray(2, 2 + hlen).toString("utf8");
          if (header.includes("Path:audio")) {
            const chunk = buf.subarray(2 + hlen);
            if (chunk.length) audioChunks.push(new Uint8Array(chunk));
          }
          return;
        }
        const msg = buf.toString("utf8");
        if (msg.includes("Path:turn.end")) {
          const total = audioChunks.reduce((n, c) => n + c.length, 0);
          if (!total) {
            finish(new Error("Neural voice returned no audio — the voice may be unavailable."));
            return;
          }
          const out = new ArrayBuffer(total);
          const view = new Uint8Array(out);
          let off = 0;
          for (const c of audioChunks) { view.set(c, off); off += c.length; }
          finish(null, out);
        }
      } catch (e) {
        finish(new Error("Neural voice stream error: " + (e instanceof Error ? e.message : String(e))));
      }
    });

    ws.on("unexpected-response", (_req: unknown, res: { statusCode?: number }) => {
      finish(new Error(`Neural voice service rejected the connection (${res?.statusCode || "unknown"}).`));
    });
    ws.on("error", (e: Error) => finish(new Error("Neural voice connection error: " + (e?.message || "network"))));
    ws.on("close", (code: number) => {
      if (!settled) finish(new Error(code === 1006 ? "Neural voice connection closed — check the function's internet access." : `Neural voice closed early (code ${code}).`));
    });
  });
}

async function edgeSynthesize(opts: SynthOpts): Promise<ArrayBuffer> {
  try {
    return await edgeSynthesizeOnce(opts);
  } catch (first) {
    // One quick retry — the free service occasionally drops the first socket.
    await new Promise((r) => setTimeout(r, 350));
    try {
      return await edgeSynthesizeOnce(opts);
    } catch {
      throw first;
    }
  }
}

/* -------------------------------- Handler --------------------------------- */

function clampNum(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST with a JSON body." }, 405);
  if (req.method === "POST" && !req.headers.get("authorization")) {
    return json({ error: "Missing sign-in token — reload the page and try again." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be JSON." }, 400);
  }

  const text = String(body?.text ?? "")
    .replace(/\r\n?/g, "\n")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .trim();
  if (!text) return json({ error: "No script text to synthesize." }, 400);
  if (text.length > 5000) return json({ error: "Script is too long for one cloud request (5,000 characters max)." }, 413);

  const voice = String(body?.voice ?? "").trim();
  if (!EDGE_VOICE_RE.test(voice)) return json({ error: "Unknown neural voice." }, 400);

  const ratePct = clampNum(Math.round(Number(body?.ratePct) || 0), -50, 100);
  const pitchHz = clampNum(Math.round(Number(body?.pitchHz) || 0), -50, 50);
  const volumePct = clampNum(Math.round(Number(body?.volumePct) || 0), -50, 50);

  try {
    const audio = await edgeSynthesize({ voice, text, ratePct, pitchHz, volumePct, timeoutMs: 25000 });
    if (!audio || audio.byteLength < 300) return json({ error: "The neural voice returned empty audio — try again." }, 502);
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.byteLength),
        "Content-Disposition": 'inline; filename="deepvoice.mp3"',
        "Cache-Control": "no-store",
        ...CORS,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Deepvoice tts error:", msg);
    return json({ error: "Neural voice unavailable right now — please try again in a moment." }, 502);
  }
});
