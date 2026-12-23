#!/usr/bin/env node
/* Deepvoice local server — zero dependencies, binds to 127.0.0.1 only. */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import tls from 'node:tls';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.dirname(__filename);
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'state.json');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
const AUDIO_INDEX_FILE = path.join(AUDIO_DIR, 'index.json');
const SAVED_INDEX_FILE = path.join(DATA_DIR, 'saved-audio.json');
const TMP_DIR = path.join(DATA_DIR, 'tmp');
const TTS_SCRIPT = path.join(ROOT, 'scripts', 'tts-winrt.ps1');
const HOME_DIR = os.homedir();
const EXPORT_DIR = process.env.DEEPVOICE_EXPORT_DIR
  ? path.resolve(process.env.DEEPVOICE_EXPORT_DIR)
  : path.join(HOME_DIR, 'Music', 'Deepvoice');
const EXPORT_LABEL = (() => {
  const rel = path.relative(HOME_DIR, EXPORT_DIR);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : EXPORT_DIR;
})();
const APP_ID = 'deepvoice';
const VERSION = '1.2.0';
const HOST = '127.0.0.1';

const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
function argValue(name) {
  const i = argv.indexOf(name);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  const pref = name + '=';
  const hit = argv.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : null;
}
const OPEN_BROWSER = hasFlag('--open');
const START_PORT = Number(argValue('--port') || process.env.DEEPVOICE_PORT || 4180);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const MAX_JSON_BODY = 30 * 1024 * 1024;

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const buf = await readBody(req, MAX_JSON_BODY);
  try { return JSON.parse(buf.toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400 }); }
}

async function ensureDataDirs() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  await fsp.mkdir(AUDIO_DIR, { recursive: true });
}

function validState(s) {
  return !!(
    s && typeof s === 'object' && !Array.isArray(s) &&
    typeof s.version === 'number' &&
    Array.isArray(s.generations) && Array.isArray(s.projects) &&
    s.settings && typeof s.settings === 'object' &&
    s.profile && typeof s.profile === 'object'
  );
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function backupExisting() {
  try {
    await fsp.access(DATA_FILE);
  } catch { return; }
  const target = path.join(BACKUP_DIR, `state-${stamp()}-${Math.random().toString(36).slice(2, 6)}.json`);
  try { await fsp.copyFile(DATA_FILE, target); } catch { /* best effort */ }
  try {
    const files = (await fsp.readdir(BACKUP_DIR)).filter((f) => f.startsWith('state-') && f.endsWith('.json')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 10))) await fsp.rm(path.join(BACKUP_DIR, f), { force: true });
  } catch { /* best effort */ }
}

let saveChain = Promise.resolve();
function saveState(state) {
  const run = async () => {
    await ensureDataDirs();
    await backupExisting();
    const payload = { ...state, savedAt: new Date().toISOString(), app: APP_ID, version: state.version || 1 };
    const tmp = DATA_FILE + '.tmp-' + process.pid + '-' + Date.now();
    await fsp.writeFile(tmp, JSON.stringify(payload, null, 1), 'utf8');
    await fsp.rename(tmp, DATA_FILE);
    return payload.savedAt;
  };
  const next = saveChain.then(run, run);
  saveChain = next.catch(() => {});
  return next;
}

/* -------------------- Online neural voices (Edge protocol) ----------------- */
/* Zero-dependency WebSocket-over-TLS client for Microsoft Edge read-aloud neural voices.
   Used for catalog voices that carry an `edgeVoice` ShortName; falls back to Windows speech. */

const EDGE_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_COPYRIGHT = 'Copyright (C) Microsoft Corporation. All rights reserved.';
const EDGE_GEC_VERSION = '2-143.0.3650.96';
const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
const EDGE_ORIGIN = 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold';
const EDGE_HOST = 'speech.platform.bing.com';
const EDGE_VOICE_RE = /^[a-z]{2,3}-[A-Za-z]{2,4}(?:-[A-Za-z]+)?-[A-Za-z0-9]+Neural$/;

let edgeStatus = { ok: null, checkedAt: 0, error: null };
let edgeDownUntil = 0;

function rol16(v) { return ((v << 16) | (v >>> 16)) >>> 0; }
function swapAndMultiply(value, mults) {
  let v = value >>> 0;
  for (const m of mults) v = Math.imul(rol16(v), m) >>> 0;
  return v;
}
function swapTerm(word, key, mults) {
  const sum = (Math.imul(word, key) + Math.imul(rol16(word), mults.swappedWord)) >>> 0;
  const product = Math.imul(rol16(sum), mults.swappedSum) >>> 0;
  return (Math.imul(rol16(product), mults.swappedProduct) + product) >>> 0;
}
function secMsGec(messageBytes, digest) {
  const dv = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const key1 = (dv.getUint32(0, true) | 1) >>> 0;
  const key2 = (dv.getUint32(4, true) | 1) >>> 0;
  const S1 = { swappedWord: 0xEF0569FB, swappedSum: 0x76F50F34, swappedProduct: 0xC3EFEA97 };
  const S2 = { swappedWord: 0xC31713DB, swappedSum: 0x1881CE3C, swappedProduct: 0x35BD1EC9 };
  const M1 = [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83];
  const M2 = [0xA27416F5, 0xD38396FF, 0x7C932B89, 0xBFA49F69];
  const len = Math.ceil(messageBytes.length / 8) * 8;
  const padded = new Uint8Array(len);
  padded.set(messageBytes);
  const words = new DataView(padded.buffer);
  let swapSum = 0, lastSwap = 0, mix = 0, mixSum = 0;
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
  const out = Buffer.alloc(8);
  out.writeUInt32LE((lastSwap ^ mix) >>> 0, 0);
  out.writeUInt32LE((swapSum ^ mixSum) >>> 0, 4);
  return out;
}
function edgeGecToken(now = Date.now()) {
  const unix = Math.floor(now / 1000);
  const ticks = unix + 11644473600;
  const rounded = ticks - (ticks % 300);
  const message = Buffer.from(EDGE_COPYRIGHT + String(rounded * 10000000) + EDGE_TOKEN, 'utf8');
  const digest = crypto.createHash('sha256').update(message).digest();
  const hash = secMsGec(message, digest).toString('hex').toUpperCase();
  return `${hash}-${digest.toString('hex').toUpperCase()}`;
}

function wsFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(14);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | (opcode & 0x0f);
  const maskAt = header.length - 4;
  const mask = crypto.randomBytes(4);
  mask.copy(header, maskAt);
  const masked = Buffer.from(data);
  for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
  return Buffer.concat([header, masked]);
}

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function edgeSynthesize({ voice, text, ratePct = 0, pitchHz = 0, volumePct = 0, timeoutMs = 20000 }) {
  return new Promise((resolve, reject) => {
    if (!EDGE_VOICE_RE.test(String(voice || ''))) { reject(new Error('Unknown neural voice name.')); return; }
    let settled = false;
    let socket = null;
    let received101 = false;
    let handshakeBuf = Buffer.alloc(0);
    let frameBuf = Buffer.alloc(0);
    let fragOpcode = 0;
    let fragChunks = [];
    const audioChunks = [];

    const finish = (err, buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket && socket.destroy(); } catch {}
      if (err) reject(err);
      else resolve(buf);
    };
    const fail = (msg) => finish(new Error(msg));
    const timer = setTimeout(() => {
      finish(new Error(`Neural voice timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    const sendText = (s) => { try { socket.write(wsFrame(0x1, s)); } catch (e) { fail('WebSocket send failed: ' + e.message); } };

    const deliver = (opcode, payload) => {
      if (opcode === 0x2) {
        if (payload.length < 2) return;
        const hlen = payload.readUInt16BE(0);
        if (payload.length < 2 + hlen) return;
        const hdr = payload.subarray(2, 2 + hlen).toString('utf8');
        if (hdr.includes('Path:audio')) {
          const chunk = payload.subarray(2 + hlen);
          if (chunk.length) audioChunks.push(chunk);
        }
        return;
      }
      if (opcode === 0x1) {
        const msg = payload.toString('utf8');
        if (msg.includes('Path:turn.end')) {
          const out = Buffer.concat(audioChunks);
          if (!out.length) { fail('Neural voice returned no audio — the voice may be unavailable.'); return; }
          finish(null, out);
        }
      }
    };

    const onFrame = (opcode, fin, payload) => {
      if (opcode === 0x9) { try { socket.write(wsFrame(0xA, payload)); } catch {} return; }
      if (opcode === 0xA) return;
      if (opcode === 0x8) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 0;
        fail(`Neural voice connection closed (code ${code})`);
        return;
      }
      if (opcode === 0x0) {
        fragChunks.push(payload);
        if (fin) {
          const whole = Buffer.concat(fragChunks);
          const op = fragOpcode;
          fragChunks = []; fragOpcode = 0;
          deliver(op, whole);
        }
        return;
      }
      if (!fin) { fragOpcode = opcode; fragChunks = [payload]; return; }
      deliver(opcode, payload);
    };

    const parseFrames = () => {
      while (!settled) {
        if (frameBuf.length < 2) return;
        const b0 = frameBuf[0];
        const b1 = frameBuf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const masked = (b1 & 0x80) !== 0;
        let len = b1 & 0x7f;
        let off = 2;
        if (len === 126) {
          if (frameBuf.length < off + 2) return;
          len = frameBuf.readUInt16BE(off); off += 2;
        } else if (len === 127) {
          if (frameBuf.length < off + 8) return;
          len = Number(frameBuf.readBigUInt64BE(off)); off += 8;
          if (!Number.isFinite(len) || len > 64 * 1024 * 1024) { fail('Neural voice frame too large'); return; }
        }
        let mask = null;
        if (masked) {
          if (frameBuf.length < off + 4) return;
          mask = frameBuf.subarray(off, off + 4); off += 4;
        }
        if (frameBuf.length < off + len) return;
        let payload = frameBuf.subarray(off, off + len);
        if (mask) {
          payload = Buffer.from(payload);
          for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
        }
        frameBuf = frameBuf.subarray(off + len);
        onFrame(opcode, fin, payload);
      }
    };

    const sendSynth = () => {
      const ts = new Date().toUTCString();
      const cfg = {
        context: {
          synthesis: {
            audio: {
              metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
              outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
            },
          },
        },
      };
      sendText(`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n${JSON.stringify(cfg)}`);
      const reqId = crypto.randomUUID().replace(/-/g, '');
      const lang = String(voice).split('-').slice(0, 2).join('-');
      const rate = Math.round(Number(ratePct) || 0);
      const pitch = Math.round(Number(pitchHz) || 0);
      const volume = Math.round(Number(volumePct) || 0);
      const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);
      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='${sign(pitch)}Hz' rate='${sign(rate)}%' volume='${sign(volume)}%'>${xmlEscape(text)}</prosody></voice></speak>`;
      sendText(`X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toUTCString()}\r\nPath:ssml\r\n\r\n${ssml}`);
    };

    try {
      socket = tls.connect({ host: EDGE_HOST, port: 443, servername: EDGE_HOST });
      socket.setNoDelay(true);
    } catch (e) { fail('TLS connect failed: ' + e.message); return; }

    socket.on('secureConnect', () => {
      const connId = crypto.randomUUID();
      const token = edgeGecToken();
      const path = `/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${EDGE_TOKEN}&Sec-MS-GEC=${encodeURIComponent(token)}&Sec-MS-GEC-Version=${EDGE_GEC_VERSION}&ConnectionId=${connId}`;
      const key = crypto.randomBytes(16).toString('base64');
      const req = [
        `GET ${path} HTTP/1.1`,
        `Host: ${EDGE_HOST}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        `User-Agent: ${EDGE_UA}`,
        `Origin: ${EDGE_ORIGIN}`,
        'Pragma: no-cache',
        'Cache-Control: no-cache',
        '', '',
      ].join('\r\n');
      try { socket.write(req); } catch (e) { fail('Handshake write failed: ' + e.message); }
    });

    socket.on('data', (chunk) => {
      if (settled) return;
      try {
        if (!received101) {
          handshakeBuf = Buffer.concat([handshakeBuf, chunk]);
          const idx = handshakeBuf.indexOf('\r\n\r\n');
          if (idx < 0) {
            if (handshakeBuf.length > 16384) fail('Invalid handshake response from neural voice service.');
            return;
          }
          const head = handshakeBuf.subarray(0, idx).toString('utf8');
          frameBuf = handshakeBuf.subarray(idx + 4);
          handshakeBuf = Buffer.alloc(0);
          if (!/^HTTP\/1\.1 101\b/.test(head)) {
            fail(`Neural voice handshake failed (${head.split('\r\n')[0] || 'no status'})`);
            return;
          }
          received101 = true;
          sendSynth();
          if (frameBuf.length) parseFrames();
        } else {
          frameBuf = frameBuf.length ? Buffer.concat([frameBuf, chunk]) : chunk;
          parseFrames();
        }
      } catch (e) { fail('Neural voice stream error: ' + e.message); }
    });
    socket.on('error', (e) => fail(`Neural voice connection error: ${e.message}`));
    socket.on('close', () => { if (!settled) fail('Neural voice connection closed unexpectedly.'); });
  });
}

/* --------------------------- Local speech → MP3 -------------------------- */

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function clampNum(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function runProcess(cmd, args, { timeout = 90000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: e.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    let done = false;
    let timedOut = false;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code: timedOut ? -2 : code, stdout, stderr: timedOut ? `Timed out after ${Math.round(timeout / 1000)}s` : stderr });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch {}
      finish(-2);
    }, timeout);
    child.stdout.on('data', (d) => { if (stdout.length < 20000) stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { if (stderr.length < 20000) stderr += d.toString('utf8'); });
    child.on('error', (e) => { stderr = stderr || e.message; finish(-1); });
    child.on('close', (code) => finish(code));
  });
}

let toolsCache = null;
async function locateTools() {
  if (toolsCache) return toolsCache;
  const candidates = [];
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH);
  candidates.push('ffmpeg');
  try {
    const pkgRoot = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
    for (const dir of await fsp.readdir(pkgRoot)) {
      if (!/ffmpeg/i.test(dir)) continue;
      const base = path.join(pkgRoot, dir);
      for (const sub of await fsp.readdir(base)) {
        if (/^ffmpeg/i.test(sub)) candidates.push(path.join(base, sub, 'bin', 'ffmpeg.exe'));
      }
    }
  } catch { /* no WinGet packages */ }
  candidates.push(path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'));
  candidates.push('C:\\ffmpeg\\bin\\ffmpeg.exe');
  for (const cand of candidates) {
    const r = await runProcess(cand, ['-hide_banner', '-version'], { timeout: 8000 });
    if (r.code === 0 && /ffmpeg version/i.test(r.stdout)) {
      let ffprobe = null;
      if (cand === 'ffmpeg') ffprobe = 'ffprobe';
      else {
        const sibling = path.join(path.dirname(cand), 'ffprobe.exe');
        try { await fsp.access(sibling); ffprobe = sibling; } catch { ffprobe = 'ffprobe'; }
      }
      toolsCache = { ffmpeg: cand, ffprobe };
      return toolsCache;
    }
  }
  return { ffmpeg: null, ffprobe: null };
}

async function readJsonFile(file, fallback) {
  try {
    const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch { return fallback; }
}

let audioIndex = null;
let savedIndex = null;
let audioIndexChain = Promise.resolve();
let savedIndexChain = Promise.resolve();

async function loadAudioIndex() {
  if (!audioIndex) audioIndex = await readJsonFile(AUDIO_INDEX_FILE, {});
  return audioIndex;
}
async function loadSavedIndex() {
  if (!savedIndex) savedIndex = await readJsonFile(SAVED_INDEX_FILE, {});
  return savedIndex;
}
function writeJsonQueued(file, data, chainName) {
  const run = async () => {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now().toString(36)}`;
    await fsp.writeFile(tmp, JSON.stringify(data, null, 1), 'utf8');
    await fsp.rename(tmp, file);
  };
  if (chainName === 'saved') {
    const next = savedIndexChain.then(run, run);
    savedIndexChain = next.catch(() => {});
    return next;
  }
  const next = audioIndexChain.then(run, run);
  audioIndexChain = next.catch(() => {});
  return next;
}

function validAudioId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(id);
}
function requireAudioId(id) {
  if (!validAudioId(id)) throw httpError(400, 'Invalid take id.');
  return id;
}

const ENGINE_MAP = {
  aarav: 'Ravi', mira: 'Heera', kabir: 'Ravi', noor: 'Heera', ishaan: 'Ravi',
  tara: 'Heera', dev: 'Ravi', anaya: 'Heera', rohan: 'Ravi', zoya: 'Heera',
};

function normalizeEngineVoice(value) {
  const s = String(value || '').toLowerCase();
  if (!s) return '';
  if (s.includes('heera') || s.includes('zira') || s.includes('female')) return 'Heera';
  if (s.includes('ravi') || s.includes('david') || s.includes('mark') || s.includes('male')) return 'Ravi';
  return '';
}

function pickEngineVoice({ voiceId, voiceName, engineVoice, pitch }) {
  let pick = normalizeEngineVoice(engineVoice);
  if (!pick && ENGINE_MAP[voiceId]) pick = ENGINE_MAP[voiceId];
  if (!pick) pick = normalizeEngineVoice(voiceName);
  if (!pick) pick = (Number(pitch) || 1) < 1.02 ? 'Ravi' : 'Heera';
  return pick;
}

function sanitizeFilename(name, fallback = 'deepvoice-take') {
  let s = String(name || '')
    .replace(/\.mp3$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');
  if (s.length > 72) s = s.slice(0, 72).trim();
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = '_' + s;
  return s || fallback;
}

function uniqueSavedName(base, saved, id) {
  const used = new Set(
    Object.entries(saved)
      .filter(([key]) => key !== id)
      .map(([, val]) => String((val && val.filename) || '').toLowerCase())
  );
  let candidate = `${base}.mp3`;
  let n = 2;
  while (used.has(candidate.toLowerCase()) || fs.existsSync(path.join(EXPORT_DIR, candidate))) {
    candidate = `${base} (${n}).mp3`;
    n += 1;
  }
  return candidate;
}

function contentDisposition(filename, mode = 'inline') {
  const ascii = String(filename).replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `${mode}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function publicAudio(entry) {
  if (!entry) return null;
  return {
    id: entry.id,
    url: `/api/audio/${entry.id}.mp3`,
    duration: entry.duration,
    size: entry.size,
    engineVoice: entry.engineVoice,
    engineName: entry.engineName,
    engineLang: entry.engineLang,
    engineKind: entry.engineKind,
    voiceName: entry.voiceName,
    cached: !!entry.cached,
  };
}

async function statAudio(id) {
  const file = path.join(AUDIO_DIR, id + '.mp3');
  try {
    const st = await fsp.stat(file);
    return st.isFile() && st.size > 0 ? st : null;
  } catch { return null; }
}

const pendingSynth = new Map();

async function synthesize(payload) {
  const id = requireAudioId(payload && payload.id);
  const clean = String(payload.text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .trim();
  if (!clean) throw httpError(400, 'This take has no script text to synthesize.');
  if (clean.length > 5000) throw httpError(413, 'Script is too long for MP3 rendering (5,000 characters max).');

  const pitchVal = Math.round(clampNum(Number(payload.pitch) || 1, 0.5, 1.8) * 1000) / 1000;
  const rateVal = Math.round(clampNum(Number(payload.rate) || 1, 0.4, 2.0) * 1000) / 1000;
  const voiceId = typeof payload.voiceId === 'string' ? payload.voiceId.slice(0, 80) : null;
  const voiceName = typeof payload.voiceName === 'string' && payload.voiceName.trim() ? payload.voiceName.trim().slice(0, 80) : 'Deepvoice';
  const edgeVoice = typeof payload.edgeVoice === 'string' && EDGE_VOICE_RE.test(payload.edgeVoice) ? payload.edgeVoice : null;
  const engine = pickEngineVoice({ voiceId, voiceName, engineVoice: payload.engineVoice, pitch: pitchVal });
  const title = String(payload.title || 'Deepvoice take').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || 'Deepvoice take';
  const fingerprint = edgeVoice
    ? crypto.createHash('sha1').update([clean, 'edge:' + edgeVoice, pitchVal.toFixed(3), rateVal.toFixed(3), payload.speakerBoost ? 'boost' : ''].join('|')).digest('hex')
    : crypto.createHash('sha1').update([clean, engine, pitchVal.toFixed(3), rateVal.toFixed(3), voiceId || ''].join('|')).digest('hex');

  await ensureDataDirs();
  const idx = await loadAudioIndex();
  const outFile = path.join(AUDIO_DIR, id + '.mp3');
  const prev = idx[id];
  if (!payload.force && prev && prev.fingerprint === fingerprint) {
    const st = await statAudio(id);
    if (st) return { ...prev, cached: true };
  }
  if (pendingSynth.has(id)) return pendingSynth.get(id);

  const tools = await locateTools();
  const job = (async () => {
    /* 1 — Online neural voice (catalog voices). Falls back to Windows speech when offline or blocked. */
    if (edgeVoice && Date.now() >= edgeDownUntil) {
      try {
        const ratePct = Math.round(clampNum((rateVal - 1) * 100, -50, 100));
        const pitchHz = Math.round(clampNum((pitchVal - 1) * 100, -50, 50));
        const volumePct = payload.speakerBoost ? 6 : 0;
        const buf = await edgeSynthesize({ voice: edgeVoice, text: clean, ratePct, pitchHz, volumePct, timeoutMs: 20000 });
        if (!buf || buf.length < 300) throw new Error('Neural voice returned empty audio.');
        const rawTmp = path.join(AUDIO_DIR, `${id}.${Date.now().toString(36)}.edge.mp3.part`);
        await fsp.writeFile(rawTmp, buf);
        try {
          await fsp.rename(rawTmp, outFile);
        } catch {
          await fsp.rm(outFile, { force: true });
          await fsp.rename(rawTmp, outFile);
        }
        let duration = 0;
        if (tools.ffprobe) {
          const pr = await runProcess(tools.ffprobe, [
            '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', outFile,
          ], { timeout: 15000 });
          duration = parseFloat(String(pr.stdout || '').trim());
        }
        if (!Number.isFinite(duration) || duration <= 0) duration = buf.length * 8 / 48000;
        duration = Math.round(duration * 100) / 100;
        edgeStatus = { ok: true, checkedAt: Date.now(), error: null };
        edgeDownUntil = 0;
        const entry = {
          id,
          title,
          voiceId,
          voiceName,
          engineVoice: edgeVoice,
          engineName: 'Neural voice',
          engineLang: edgeVoice.split('-').slice(0, 2).join('-'),
          engineKind: 'edge',
          pitch: pitchVal,
          rate: rateVal,
          duration,
          size: buf.length,
          fingerprint,
          createdAt: new Date().toISOString(),
        };
        idx[id] = entry;
        await writeJsonQueued(AUDIO_INDEX_FILE, idx, 'audio');
        return { ...entry, cached: false };
      } catch (err) {
        const msg = err && err.message ? err.message : 'Neural voice unavailable';
        console.warn('Deepvoice: neural voice unavailable — falling back to Windows speech:', msg);
        edgeStatus = { ok: false, checkedAt: Date.now(), error: msg };
        edgeDownUntil = Date.now() + 45000;
      }
    }

    /* 2 — Local Windows speech → ffmpeg MP3 (curated voices, or offline fallback for catalog voices). */
    if (!fs.existsSync(TTS_SCRIPT)) {
      throw httpError(503, 'The local speech helper is missing (scripts\\tts-winrt.ps1).');
    }
    if (!tools.ffmpeg) {
      throw httpError(503, 'ffmpeg was not found on this PC, so MP3 encoding is unavailable. Install ffmpeg (winget install Gyan.FFmpeg) and try again.');
    }
    await fsp.mkdir(TMP_DIR, { recursive: true });
    await fsp.mkdir(AUDIO_DIR, { recursive: true });
    const stem = `tts-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const txtFile = path.join(TMP_DIR, stem + '.txt');
    const wavFile = path.join(TMP_DIR, stem + '.wav');
    const mp3Tmp = path.join(AUDIO_DIR, `${id}.${stem}.mp3.part`);
    await fsp.writeFile(txtFile, clean, 'utf8');
    try {
      const ps = await runProcess('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', TTS_SCRIPT,
        '-TextFile', txtFile,
        '-OutFile', wavFile,
        '-Voice', engine,
        '-Rate', rateVal.toFixed(2),
        '-Pitch', pitchVal.toFixed(2),
      ], { timeout: 120000 });
      if (ps.code !== 0) {
        const detail = (ps.stderr || ps.stdout || 'unknown error').replace(/\s+/g, ' ').trim().slice(0, 220);
        throw httpError(500, `Windows speech engine could not render this take: ${detail}`);
      }
      const okLine = (ps.stdout || '').split(/\r?\n/).find((line) => line.startsWith('OK|'));
      const parts = okLine ? okLine.split('|') : [];
      const engineName = (parts[1] || engine).trim();
      const engineLang = (parts[2] || 'en-IN').trim();
      const engineKind = (parts[3] || 'winrt').trim();

      const wavStat = await fsp.stat(wavFile).catch(() => null);
      if (!wavStat || wavStat.size < 1000) throw httpError(500, 'The speech engine returned an empty audio file.');

      const ff = await runProcess(tools.ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', wavFile,
        '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-codec:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '1',
        '-id3v2_version', '3',
        '-metadata', `title=${title}`,
        '-metadata', `artist=${voiceName}`,
        '-metadata', 'album=Deepvoice Studio',
        '-metadata', 'comment=Rendered locally with Deepvoice on this PC',
        '-metadata', `date=${new Date().getFullYear()}`,
        '-f', 'mp3', mp3Tmp,
      ], { timeout: 120000 });
      if (ff.code !== 0) {
        const detail = (ff.stderr || 'unknown error').replace(/\s+/g, ' ').trim().slice(0, 220);
        throw httpError(500, `MP3 encoding failed: ${detail}`);
      }
      const mp3Stat = await fsp.stat(mp3Tmp).catch(() => null);
      if (!mp3Stat || mp3Stat.size < 500) throw httpError(500, 'MP3 encoding produced an empty file.');

      let duration = 0;
      if (tools.ffprobe) {
        const pr = await runProcess(tools.ffprobe, [
          '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', mp3Tmp,
        ], { timeout: 15000 });
        duration = parseFloat(String(pr.stdout || '').trim());
      }
      if (!Number.isFinite(duration) || duration <= 0) duration = Math.max(0.1, (wavStat.size - 44) / 32000);
      duration = Math.round(duration * 100) / 100;

      try {
        await fsp.rename(mp3Tmp, outFile);
      } catch {
        await fsp.rm(outFile, { force: true });
        await fsp.rename(mp3Tmp, outFile);
      }

      const entry = {
        id,
        title,
        voiceId,
        voiceName,
        engineVoice: engine,
        engineName,
        engineLang,
        engineKind,
        pitch: pitchVal,
        rate: rateVal,
        duration,
        size: mp3Stat.size,
        fingerprint,
        createdAt: new Date().toISOString(),
      };
      idx[id] = entry;
      await writeJsonQueued(AUDIO_INDEX_FILE, idx, 'audio');
      return { ...entry, cached: false };
    } finally {
      for (const file of [txtFile, wavFile, mp3Tmp]) {
        try { await fsp.rm(file, { force: true }); } catch {}
      }
    }
  })();

  pendingSynth.set(id, job);
  try {
    return await job;
  } finally {
    pendingSynth.delete(id);
  }
}

async function saveAudioToFolder(payload) {
  const id = requireAudioId(payload && payload.id);
  let st = await statAudio(id);
  let entry = null;
  if (!st) {
    if (!payload.text) throw httpError(404, 'This take has not been rendered to MP3 yet.');
    const fresh = await synthesize({ ...payload, id });
    entry = fresh;
    st = await statAudio(id);
    if (!st) throw httpError(500, 'MP3 file could not be written.');
  } else {
    const idx = await loadAudioIndex();
    entry = idx[id] || null;
  }
  const audioPath = path.join(AUDIO_DIR, id + '.mp3');
  const title = payload.filename || payload.title || (entry && entry.title) || id;
  const saved = await loadSavedIndex();
  const prevSaved = saved[id];
  let filename;
  if (prevSaved && typeof prevSaved.filename === 'string' && prevSaved.filename.toLowerCase().endsWith('.mp3')) {
    filename = path.basename(prevSaved.filename);
  } else {
    filename = uniqueSavedName(sanitizeFilename(title), saved, id);
  }
  await fsp.mkdir(EXPORT_DIR, { recursive: true });
  const targetPath = path.join(EXPORT_DIR, filename);
  if (path.resolve(path.dirname(targetPath)) !== path.resolve(EXPORT_DIR)) {
    throw httpError(400, 'Invalid file name.');
  }
  await fsp.copyFile(audioPath, targetPath);
  const targetStat = await fsp.stat(targetPath);
  saved[id] = {
    filename,
    savedAt: new Date().toISOString(),
    size: targetStat.size,
    duration: entry ? entry.duration : null,
  };
  await writeJsonQueued(SAVED_INDEX_FILE, saved, 'saved');
  return {
    id,
    path: targetPath,
    filename,
    folder: EXPORT_DIR,
    folderLabel: EXPORT_LABEL,
    size: targetStat.size,
    duration: entry ? entry.duration : null,
    audio: publicAudio(entry),
  };
}

function revealPath(targetPath) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ ok: false, error: 'Reveal in File Explorer is only available on Windows.' });
      return;
    }
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    try {
      const child = spawn('explorer.exe', ['/select,', targetPath], { detached: true, stdio: 'ignore' });
      child.once('error', (e) => done({ ok: false, error: e.message }));
      child.once('spawn', () => {
        try { child.unref(); } catch {}
        setTimeout(() => done({ ok: true }), 80);
      });
      setTimeout(() => done({ ok: true }), 500);
    } catch (e) { done({ ok: false, error: e.message }); }
  });
}

function openFolder(targetDir) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({ ok: false, error: 'Opening File Explorer is only available on Windows.' });
      return;
    }
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    try {
      const child = spawn('explorer.exe', [targetDir], { detached: true, stdio: 'ignore' });
      child.once('error', (e) => done({ ok: false, error: e.message }));
      child.once('spawn', () => {
        try { child.unref(); } catch {}
        setTimeout(() => done({ ok: true }), 80);
      });
      setTimeout(() => done({ ok: true }), 500);
    } catch (e) { done({ ok: false, error: e.message }); }
  });
}

async function serveAudio(req, res, url, id) {
  const st = validAudioId(id) ? await statAudio(id) : null;
  if (!st) return json(res, 404, { ok: false, error: 'No MP3 has been rendered for this take yet.' });
  const filePath = path.join(AUDIO_DIR, id + '.mp3');
  const idx = await loadAudioIndex();
  const entry = idx[id];
  const download = url.searchParams.has('download');
  const nameParam = url.searchParams.get('name');
  const wantName = sanitizeFilename(nameParam || (entry && entry.title) || ('deepvoice-' + id), 'deepvoice-take') + '.mp3';
  const headers = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Cache-Control': download ? 'no-store' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': contentDisposition(wantName, download ? 'attachment' : 'inline'),
  };
  let start = 0;
  let end = st.size - 1;
  let partial = false;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (m && (m[1] || m[2])) {
      if (m[1]) {
        start = parseInt(m[1], 10);
        end = m[2] ? Math.min(st.size - 1, parseInt(m[2], 10)) : st.size - 1;
      } else {
        const suffix = parseInt(m[2], 10);
        start = Math.max(0, st.size - suffix);
        end = st.size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      partial = true;
    }
  }
  if (partial) {
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
  }
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath, { start, end });
  stream.on('error', () => { try { res.destroy(); } catch {} });
  stream.pipe(res);
}

/* -------------------------------- API ---------------------------------- */

async function handleApi(req, res, url) {
  const { pathname } = url;
  if (pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, { ok: true, app: APP_ID, version: VERSION, time: new Date().toISOString() });
  }
  if (pathname === '/api/state' && req.method === 'GET') {
    try {
      const text = await fsp.readFile(DATA_FILE, 'utf8');
      const state = JSON.parse(text);
      return json(res, 200, { ok: true, state });
    } catch (e) {
      if (e.code === 'ENOENT') return json(res, 200, { ok: true, state: null });
      console.error('Failed to read state:', e.message);
      return json(res, 500, { ok: false, error: 'Could not read saved studio state' });
    }
  }
  if (pathname === '/api/state' && req.method === 'PUT') {
    const state = await readJsonBody(req);
    if (!validState(state)) return json(res, 400, { ok: false, error: 'Invalid studio payload' });
    const savedAt = await saveState(state);
    return json(res, 200, { ok: true, savedAt });
  }

  /* --------------------------- Speech → MP3 API -------------------------- */

  if (pathname === '/api/tts' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object') throw httpError(400, 'Invalid request body.');
    const entry = await synthesize(body);
    return json(res, 200, { ok: true, audio: publicAudio(entry) });
  }

  if (pathname === '/api/audio/save' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object') throw httpError(400, 'Invalid request body.');
    const saved = await saveAudioToFolder(body);
    return json(res, 200, { ok: true, ...saved });
  }

  if (pathname === '/api/audio/reveal' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object') throw httpError(400, 'Invalid request body.');
    const saved = await saveAudioToFolder(body);
    const rev = await revealPath(saved.path);
    return json(res, 200, { ok: true, ...saved, revealed: !!rev.ok, revealError: rev.error || null });
  }

  if (pathname === '/api/audio/open-folder' && req.method === 'POST') {
    await fsp.mkdir(EXPORT_DIR, { recursive: true });
    const opened = await openFolder(EXPORT_DIR);
    return json(res, 200, { ok: true, folder: EXPORT_DIR, folderLabel: EXPORT_LABEL, opened: !!opened.ok, error: opened.error || null });
  }

  if (pathname === '/api/audio/info' && req.method === 'GET') {
    const tools = await locateTools();
    return json(res, 200, {
      ok: true,
      folder: EXPORT_DIR,
      folderLabel: EXPORT_LABEL,
      engine: {
        ffmpeg: !!tools.ffmpeg,
        ttsHelper: fs.existsSync(TTS_SCRIPT),
        platform: process.platform,
      },
      edge: {
        supported: true,
        ok: edgeStatus.ok,
        checkedAt: edgeStatus.checkedAt || null,
        error: edgeStatus.error || null,
      },
    });
  }

  const audioMatch = pathname.match(/^\/api\/audio\/([A-Za-z0-9_-]{1,96})\.mp3$/);
  if (audioMatch && (req.method === 'GET' || req.method === 'HEAD')) {
    return serveAudio(req, res, url, audioMatch[1]);
  }

  return json(res, 404, { ok: false, error: 'Not found' });
}

/* ------------------------------ Static --------------------------------- */

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end('Method not allowed');
  }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end('Bad request'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) { res.writeHead(403); return res.end('Forbidden'); }
  let stat;
  try { stat = await fsp.stat(filePath); } catch { stat = null; }
  if (!stat || !stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end('Not found');
  }
  // Local desktop mode stays local-first: ignore Supabase keys meant for the hosted site.
  // (Set DEEPVOICE_CLOUD_CONFIG=1 only if you want to preview cloud mode through this server.)
  if (filePath === path.join(PUBLIC_DIR, 'config.js') && process.env.DEEPVOICE_CLOUD_CONFIG !== '1') {
    const body = '/* Served by local Deepvoice server — local desktop mode. */\nwindow.DEEPVOICE_CONFIG = { supabaseUrl: "", supabaseAnonKey: "", ttsFunction: "tts" };\n';
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    return res.end(body);
  }
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, `http://${HOST}`); } catch { res.writeHead(400); return res.end('Bad request'); }
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else await serveStatic(req, res, url);
  } catch (e) {
    if (res.headersSent) { try { res.end(); } catch {} return; }
    const status = e && e.status ? e.status : 500;
    if (status >= 500) console.error('Request error:', e);
    json(res, status, { ok: false, error: e && e.message ? e.message : 'Server error' });
  }
});

/* ------------------------------- Startup ------------------------------- */

function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch { /* ignore */ }
}

async function probeDeepvoice(port) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 800);
    const r = await fetch(`http://${HOST}:${port}/api/health`, { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return false;
    const j = await r.json();
    return !!(j && j.app === APP_ID);
  } catch { return false; }
}

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => { server.off('listening', onListening); reject(err); };
    const onListening = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

async function main() {
  await ensureDataDirs();
  let port = START_PORT;
  for (let attempt = 0; attempt < 25; attempt++, port++) {
    try {
      await listen(port);
      const url = `http://${HOST}:${port}/`;
      const tools = await locateTools();
      console.log('');
      console.log('  ◈ DEEPVOICE — monochrome voice studio');
      console.log('  ─────────────────────────────────────────────');
      console.log(`  Open in browser : ${url}`);
      console.log(`  Studio data     : ${DATA_FILE}`);
      console.log(`  MP3 voice folder: ${EXPORT_DIR}`);
      console.log(`  MP3 engine      : ${tools.ffmpeg ? 'Windows speech + ffmpeg ready' : 'ffmpeg not found — MP3 rendering unavailable'}`);
      console.log('  Neural voices   : 306 online catalog voices (Windows voice fallback when offline)');
      console.log('  Keep this window open while you use Deepvoice.');
      console.log('  Close this window (or press Ctrl+C) to stop the server.');
      console.log('');
      if (OPEN_BROWSER) openBrowser(url);
      return;
    } catch (e) {
      if (e && e.code === 'EADDRINUSE') {
        if (await probeDeepvoice(port)) {
          const url = `http://${HOST}:${port}/`;
          console.log(`Deepvoice is already running at ${url}`);
          if (OPEN_BROWSER) openBrowser(url);
          process.exit(0);
        }
        continue;
      }
      console.error('Could not start Deepvoice server:', e.message);
      process.exit(1);
    }
  }
  console.error(`Could not find a free port between ${START_PORT} and ${port - 1}.`);
  process.exit(1);
}

function shutdown() {
  console.log('\nStopping Deepvoice…');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('error', (e) => { if (e.code !== 'EADDRINUSE') console.error('Server error:', e.message); });

main();
