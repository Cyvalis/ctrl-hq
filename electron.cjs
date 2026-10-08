const { app, BrowserWindow, shell, ipcMain, safeStorage, dialog, desktopCapturer, session, screen } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const SockJS = require('sockjs-client');
const { autoUpdater } = require('electron-updater');
const { spawn } = require('child_process');
const ffmpegStatic = require('ffmpeg-static');
const {createEditorIntelligence}=require('./editor-intelligence.cjs');
const {buildResolveExport}=require('./resolve-export.cjs');
const {createLocalAI}=require('./local-ai.cjs');
const {createWhisperLocal}=require('./local-whisper.cjs');

// Keep the legacy CTRL HQ user-data directory during the visible MATHAN HQ rebrand.
// This preserves workspace state, secure tokens, logs and media references across v0.7.
// v0.6.x used Electron's default profile path derived from package name "ctrl-hq".
 // Keep that exact directory after the visible MATHAN HQ rebrand so Chromium
 // localStorage and ctrl-hq-secure.json continue to load in-place.
try { app.setPath('userData', path.join(app.getPath('appData'), 'ctrl-hq')); } catch {}

let secureCache = null;
let mainWindow = null;
let selectedCaptureSourceId = '';
let appQuitting = false;

function logFile() {
  return path.join(app.getPath('userData'), 'logs', 'ctrl-hq.log');
}

function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function appendLog(level, message, meta) {
  try {
    const dir = path.dirname(logFile());
    fs.mkdirSync(dir, { recursive: true });
    let extra = '';
    if (meta !== undefined) {
      try { extra = ` ${JSON.stringify(meta)}`; } catch { extra = ` ${String(meta)}`; }
    }
    const line = `[${new Date().toISOString()}] [${String(level || 'info').toUpperCase()}] ${String(message || '')}${extra}\n`;
    fs.appendFileSync(logFile(), line, 'utf8');
    const stat = fs.statSync(logFile());
    if (stat.size > 2 * 1024 * 1024) {
      const data = fs.readFileSync(logFile(), 'utf8');
      fs.writeFileSync(logFile(), data.slice(-1024 * 1024), 'utf8');
    }
  } catch {}
}

function readWindowState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch { return null; }
}

function usableWindowState(saved) {
  if (!saved || !Number.isFinite(saved.width) || !Number.isFinite(saved.height)) return null;
  try {
    const displays = screen.getAllDisplays();
    const test = { x: Number(saved.x), y: Number(saved.y), width: Number(saved.width), height: Number(saved.height) };
    const visible = displays.some(({ workArea }) => {
      const xOverlap = Math.max(0, Math.min(test.x + test.width, workArea.x + workArea.width) - Math.max(test.x, workArea.x));
      const yOverlap = Math.max(0, Math.min(test.y + test.height, workArea.y + workArea.height) - Math.max(test.y, workArea.y));
      return xOverlap >= 100 && yOverlap >= 80;
    });
    return visible ? saved : { width: saved.width, height: saved.height, maximized: saved.maximized };
  } catch { return saved; }
}

function writeWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const bounds = win.getNormalBounds();
    const state = { ...bounds, maximized: win.isMaximized() };
    fs.mkdirSync(path.dirname(windowStateFile()), { recursive: true });
    fs.writeFileSync(windowStateFile(), JSON.stringify(state, null, 2), 'utf8');
  } catch {}
}

process.on('uncaughtException', (error) => {
  appendLog('fatal', 'Uncaught main-process exception', { message: error?.message, stack: error?.stack });
});
process.on('unhandledRejection', (reason) => {
  appendLog('error', 'Unhandled main-process rejection', { reason: reason?.stack || reason?.message || String(reason) });
});


function secureFile() {
  return path.join(app.getPath('userData'), 'ctrl-hq-secure.json');
}

function readSecureStore() {
  if (secureCache) return secureCache;
  try {
    secureCache = JSON.parse(fs.readFileSync(secureFile(), 'utf8'));
  } catch {
    secureCache = {};
  }
  return secureCache;
}

function writeSecureStore(store) {
  secureCache = store;
  fs.mkdirSync(path.dirname(secureFile()), { recursive: true });
  fs.writeFileSync(secureFile(), JSON.stringify(store, null, 2), 'utf8');
}

function encrypt(value) {
  if (!value) return '';
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows secure storage is not available on this computer.');
  }
  return safeStorage.encryptString(value).toString('base64');
}

function decrypt(value) {
  if (!value) return '';
  if (!safeStorage.isEncryptionAvailable()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(value, 'base64'));
  } catch {
    return '';
  }
}

function getTwitchSecrets() {
  const store = readSecureStore();
  return {
    accessToken: decrypt(store.twitchAccessToken),
    refreshToken: decrypt(store.twitchRefreshToken),
    scopes: Array.isArray(store.twitchScopes) ? store.twitchScopes : [],
    expiresAt: Number(store.twitchExpiresAt || 0)
  };
}

function setTwitchSecrets(data) {
  const store = readSecureStore();
  store.twitchAccessToken = encrypt(data.accessToken || '');
  store.twitchRefreshToken = encrypt(data.refreshToken || '');
  store.twitchScopes = Array.isArray(data.scopes) ? data.scopes : [];
  store.twitchExpiresAt = Number(data.expiresAt || 0);
  writeSecureStore(store);
}

function clearTwitchSecrets() {
  const store = readSecureStore();
  delete store.twitchAccessToken;
  delete store.twitchRefreshToken;
  delete store.twitchScopes;
  delete store.twitchExpiresAt;
  writeSecureStore(store);
}

const SPOTIFY_REDIRECT_URI = 'http://127.0.0.1:43821/callback';
const SPOTIFY_AUTH_PORT = 43821;

function getSpotifySecrets() {
  const store = readSecureStore();
  return {
    accessToken: decrypt(store.spotifyAccessToken),
    refreshToken: decrypt(store.spotifyRefreshToken),
    scopes: Array.isArray(store.spotifyScopes) ? store.spotifyScopes : [],
    expiresAt: Number(store.spotifyExpiresAt || 0)
  };
}

function setSpotifySecrets(data) {
  const store = readSecureStore();
  store.spotifyAccessToken = encrypt(data.accessToken || '');
  store.spotifyRefreshToken = encrypt(data.refreshToken || '');
  store.spotifyScopes = Array.isArray(data.scopes) ? data.scopes : String(data.scopes || '').split(/\s+/).filter(Boolean);
  store.spotifyExpiresAt = Number(data.expiresAt || 0);
  writeSecureStore(store);
}

function clearSpotifySecrets() {
  const store = readSecureStore();
  delete store.spotifyAccessToken;
  delete store.spotifyRefreshToken;
  delete store.spotifyScopes;
  delete store.spotifyExpiresAt;
  writeSecureStore(store);
}

function base64Url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function refreshSpotifyToken(clientId) {
  const secrets = getSpotifySecrets();
  if (!secrets.refreshToken) throw new Error('Spotify needs to be connected again.');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: secrets.refreshToken,
    client_id: String(clientId || '')
  });
  const result = await jsonFetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!result.ok || !result.data.access_token) {
    clearSpotifySecrets();
    throw new Error(result.data?.error_description || result.data?.error || 'Spotify session expired. Connect Spotify again.');
  }
  setSpotifySecrets({
    accessToken: result.data.access_token,
    refreshToken: result.data.refresh_token || secrets.refreshToken,
    scopes: result.data.scope ? String(result.data.scope).split(/\s+/).filter(Boolean) : secrets.scopes,
    expiresAt: Date.now() + Math.max(60, Number(result.data.expires_in || 3600)) * 1000
  });
  return getSpotifySecrets();
}

async function validSpotifyToken(clientId) {
  let secrets = getSpotifySecrets();
  if (!secrets.accessToken) throw new Error('Spotify is not connected.');
  if (secrets.expiresAt && Date.now() > secrets.expiresAt - 120000 && secrets.refreshToken) {
    secrets = await refreshSpotifyToken(clientId);
  }
  return secrets;
}

async function spotifyApiRequest(clientId, endpoint, options = {}) {
  if (!clientId) throw new Error('Spotify Client ID is missing.');
  const run = async (token) => {
    const url = new URL(`https://api.spotify.com/v1${endpoint}`);
    for (const [key, value] of Object.entries(options.query || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
    const request = {
      method: options.method || 'GET',
      headers: { Authorization: `Bearer ${token}` }
    };
    if (options.body !== undefined) {
      request.headers['Content-Type'] = 'application/json';
      request.body = JSON.stringify(options.body);
    }
    return jsonFetch(url.toString(), request);
  };
  let secrets = await validSpotifyToken(clientId);
  let result = await run(secrets.accessToken);
  if (result.status === 401 && secrets.refreshToken) {
    secrets = await refreshSpotifyToken(clientId);
    result = await run(secrets.accessToken);
  }
  if (!result.ok) {
    const message = result.data?.error?.message || result.data?.error_description || result.data?.error || `Spotify returned ${result.status}`;
    throw new Error(typeof message === 'string' ? message : `Spotify returned ${result.status}`);
  }
  return { status: result.status, data: result.data || {} };
}

async function startSpotifyAuth(clientId, scopes = []) {
  clientId = String(clientId || '').trim();
  if (!clientId) throw new Error('Enter your Spotify Client ID first.');
  const scopeList = Array.isArray(scopes) ? scopes : String(scopes || '').split(/\s+/).filter(Boolean);
  const verifier = base64Url(crypto.randomBytes(64));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64Url(crypto.randomBytes(24));
  const authorize = new URL('https://accounts.spotify.com/authorize');
  authorize.searchParams.set('client_id', clientId);
  authorize.searchParams.set('response_type', 'code');
  authorize.searchParams.set('redirect_uri', SPOTIFY_REDIRECT_URI);
  authorize.searchParams.set('code_challenge_method', 'S256');
  authorize.searchParams.set('code_challenge', challenge);
  authorize.searchParams.set('state', state);
  if (scopeList.length) authorize.searchParams.set('scope', scopeList.join(' '));

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try { server.close(); } catch {}
      if (error) reject(error); else resolve(value);
    };
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', `http://127.0.0.1:${SPOTIFY_AUTH_PORT}`);
        if (url.pathname !== '/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        const error = url.searchParams.get('error');
        const returnedState = url.searchParams.get('state');
        const code = url.searchParams.get('code');
        if (returnedState !== state) throw new Error('Spotify authorization state did not match. Please try again.');
        if (error) throw new Error(`Spotify authorization was not completed: ${error}`);
        if (!code) throw new Error('Spotify did not return an authorization code.');
        const body = new URLSearchParams({
          client_id: clientId,
          grant_type: 'authorization_code',
          code,
          redirect_uri: SPOTIFY_REDIRECT_URI,
          code_verifier: verifier
        });
        const tokenResult = await jsonFetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body
        });
        if (!tokenResult.ok || !tokenResult.data.access_token) {
          throw new Error(tokenResult.data?.error_description || tokenResult.data?.error || 'Spotify token exchange failed.');
        }
        setSpotifySecrets({
          accessToken: tokenResult.data.access_token,
          refreshToken: tokenResult.data.refresh_token || '',
          scopes: tokenResult.data.scope ? String(tokenResult.data.scope).split(/\s+/).filter(Boolean) : scopeList,
          expiresAt: Date.now() + Math.max(60, Number(tokenResult.data.expires_in || 3600)) * 1000
        });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><title>CTRL HQ · Spotify connected</title><body style="background:#171025;color:#f6eefb;font:16px Segoe UI,sans-serif;padding:40px"><h2>Spotify connected to CTRL HQ.</h2><p>You can close this browser tab and return to CTRL HQ.</p></body>');
        appendLog('info', 'Spotify authorization completed');
        finish(null, { connected: true, scopes: getSpotifySecrets().scopes, redirectUri: SPOTIFY_REDIRECT_URI });
      } catch (error) {
        try {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<h2>Spotify connection failed.</h2><p>${String(error.message || error)}</p>`);
        } catch {}
        appendLog('warn', 'Spotify authorization failed', { message: error.message });
        finish(error);
      }
    });
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') finish(new Error(`Spotify sign-in port ${SPOTIFY_AUTH_PORT} is already in use. Close the other sign-in window or app and try again.`));
      else finish(error);
    });
    server.listen(SPOTIFY_AUTH_PORT, '127.0.0.1', async () => {
      try { await shell.openExternal(authorize.toString()); }
      catch (error) { finish(error); }
    });
    timer = setTimeout(() => finish(new Error('Spotify sign-in timed out. Try Connect Spotify again.')), 5 * 60 * 1000);
  });
}



function getSecureSecret(key) {
  const store = readSecureStore();
  return decrypt(store[key]);
}

function setSecureSecret(key, value) {
  const store = readSecureStore();
  if (value) store[key] = encrypt(value);
  else delete store[key];
  writeSecureStore(store);
}


const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';
const OPENAI_TRANSCRIPTIONS_URL = 'https://api.openai.com/v1/audio/transcriptions';

function ffmpegBinary() {
  const raw = String(ffmpegStatic || '');
  return raw.includes('app.asar') ? raw.replace('app.asar', 'app.asar.unpacked') : raw;
}

function safeAnalysisId(value) {
  return String(value || 'asset').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
}

function analysisFolder(assetId) {
  return path.join(app.getPath('userData'), 'analysis', safeAnalysisId(assetId));
}

function sendAiEvent(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('ai:event', payload);
  } catch {}
}

function runProcess(command, args, { timeoutMs = 10 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = '', settled = false;
    const child = spawn(command, args, { windowsHide: true });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      reject(new Error('Media analysis timed out.'));
    }, timeoutMs);
    child.stdout?.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr?.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', error => {
      if (settled) return;
      settled = true; clearTimeout(timer); reject(error);
    });
    child.on('close', code => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error((stderr || stdout || `Process exited with code ${code}`).slice(-5000)));
    });
  });
}

async function probeMediaFile(filePath) {
  const value = String(filePath || '');
  if (!value || !fs.existsSync(value)) throw new Error('Footage file could not be found.');
  const ffmpeg = ffmpegBinary();
  if (!ffmpeg || !fs.existsSync(ffmpeg)) throw new Error('Bundled FFmpeg is unavailable.');
  let stderr = '';
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-i', value], { windowsHide: true });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', () => resolve());
  });
  const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  const durationSeconds = match ? (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) : 0;
  const hasAudio = /Audio:/i.test(stderr);
  const hasVideo = /Video:/i.test(stderr);
  return { durationSeconds, hasAudio, hasVideo };
}

function aiPreferences(){
  const raw=readSecureStore().localAI||{};
  return{provider:raw.provider==='openai'?'openai':'ollama',
    textModel:String(raw.textModel||''),visionModel:String(raw.visionModel||''),
    whisperCli:String(raw.whisperCli||''),whisperModel:String(raw.whisperModel||'')};
}
function updateAiPreferences(patch){
  const allowed=['provider','textModel','visionModel','whisperCli','whisperModel'];
  const current=aiPreferences();
  for(const key of allowed)if(Object.prototype.hasOwnProperty.call(patch,key)){
    const value=String(patch[key]||'').trim().slice(0,key.toLowerCase().includes('whisper')?1000:130);
    if(key==='provider'&&!['ollama','openai'].includes(value))throw new Error('Choose Ollama or OpenAI.');
    current[key]=value;
  }
  const store=readSecureStore();store.localAI=current;writeSecureStore(store);
  return current;
}
const localAI=createLocalAI({getConfig:aiPreferences});
const whisperLocal=createWhisperLocal({ffmpegBinary,runProcess,analysisFolder,sendAiEvent,settings:aiPreferences});
async function modelJson(prompt,images=[]){
  const cfg=aiPreferences();
  if(cfg.provider==='ollama')return localAI.chatJson(prompt,images,images.length?'vision':'text');
  const content=[{type:'input_text',text:String(prompt||'')}];
  for(const image of images)content.push({type:'input_image',image_url:'data:image/jpeg;base64,'+String(image),detail:'low'});
  const data=await openAIJson(OPENAI_RESPONSES_URL,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model:'gpt-4.1-mini',input:images.length?[{role:'user',content}]:String(prompt||''),
      max_output_tokens:3500,text:{format:{type:'json_object'}}})});
  const parsed=parseModelJson(responseOutputText(data),null);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('The AI did not return a valid JSON object.');
  return parsed;
}

function requireOpenAIKey() {
  const key = getSecureSecret('openaiApiKey');
  if (!key) throw new Error('OpenAI API key is not configured in MATHAN HQ Settings.');
  return key;
}

async function openAIJson(url, options = {}) {
  const key = requireOpenAIKey();
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!response.ok) throw new Error(data?.error?.message || `OpenAI returned HTTP ${response.status}`);
  return data;
}

function responseOutputText(data) {
  if (typeof data?.output_text === 'string') return data.output_text;
  for (const item of (data?.output || [])) {
    for (const part of (item?.content || [])) {
      if (part?.type === 'output_text' && typeof part.text === 'string') return part.text;
    }
  }
  return '';
}

function parseModelJson(text, fallback = {}) {
  let raw = String(text || '').trim().replace(/^\`\`\`json\s*/i, '').replace(/\`\`\`$/i, '').trim();
  try { return JSON.parse(raw); } catch { return fallback; }
}

async function extractAudioChunks(filePath, assetId) {
  const dir = path.join(analysisFolder(assetId), 'audio');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(dir)) {
    if (/^chunk-\d+\.mp3$/i.test(name)) try { fs.unlinkSync(path.join(dir, name)); } catch {}
  }
  const pattern = path.join(dir, 'chunk-%03d.mp3');
  await runProcess(ffmpegBinary(), [
    '-y', '-hide_banner', '-loglevel', 'error', '-i', filePath,
    '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k',
    '-f', 'segment', '-segment_time', '480', '-reset_timestamps', '1', pattern
  ], { timeoutMs: 30 * 60 * 1000 });
  return fs.readdirSync(dir).filter(x => /^chunk-\d+\.mp3$/i.test(x)).sort().map(x => path.join(dir, x));
}

async function transcribeChunk(filePath, baseOffsetSeconds) {
  const buffer = await fs.promises.readFile(filePath);
  if (buffer.length > 25 * 1024 * 1024) throw new Error('Extracted audio chunk exceeded the transcription file limit.');
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: 'audio/mpeg' }), path.basename(filePath));
  form.append('model', 'gpt-4o-transcribe-diarize');
  form.append('response_format', 'diarized_json');
  form.append('chunking_strategy', 'auto');
  const data = await openAIJson(OPENAI_TRANSCRIPTIONS_URL, { method: 'POST', body: form });
  return (Array.isArray(data?.segments) ? data.segments : []).map((segment, index) => ({
    id: `seg-${Math.round(baseOffsetSeconds)}-${index}`,
    speaker: String(segment?.speaker || 'speaker'),
    text: String(segment?.text || '').trim(),
    start: baseOffsetSeconds + Math.max(0, Number(segment?.start || 0)),
    end: baseOffsetSeconds + Math.max(0, Number(segment?.end || segment?.start || 0))
  })).filter(segment => segment.text);
}

async function extractSampleFrames(filePath, assetId, durationSeconds, maxFrames = 10) {
  const dir = path.join(analysisFolder(assetId), 'frames');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(dir)) {
    if (/^frame-\d+\.jpg$/i.test(name)) try { fs.unlinkSync(path.join(dir, name)); } catch {}
  }
  const duration = Math.max(1, Number(durationSeconds || 0));
  const count = Math.max(3, Math.min(maxFrames, duration < 180 ? 5 : maxFrames));
  const points = Array.from({ length: count }, (_, i) => Math.max(0, duration * ((i + 0.5) / count)));
  const frames = [];
  for (let i = 0; i < points.length; i++) {
    const file = path.join(dir, `frame-${String(i).padStart(3, '0')}.jpg`);
    await runProcess(ffmpegBinary(), [
      '-y', '-hide_banner', '-loglevel', 'error', '-ss', String(points[i]), '-i', filePath,
      '-frames:v', '1', '-vf', 'scale=640:-2', '-q:v', '5', file
    ], { timeoutMs: 2 * 60 * 1000 });
    if (fs.existsSync(file)) frames.push({ file, second: points[i], index: i });
  }
  return frames;
}

function storyContextText(context = {}) {
  return [
    context.journeyTitle ? `Journey: ${context.journeyTitle}` : '',
    context.premise ? `Story premise: ${context.premise}` : '',
    context.chapter ? `Current chapter: ${context.chapter}` : '',
    Array.isArray(context.openThreads) && context.openThreads.length ? `Open threads: ${context.openThreads.join(' | ')}` : '',
    context.nextRecordingGoal ? `Next recording goal: ${context.nextRecordingGoal}` : '',
    Array.isArray(context.storyBeats) && context.storyBeats.length ? `Existing story beats: ${context.storyBeats.join(' | ')}` : ''
  ].filter(Boolean).join('\n');
}

async function suggestTranscriptCandidates(segments, context = {}) {
  if (!segments.length) return { suggestions: [], voNeeds: [] };
  const compact = segments.slice(0, 1800).map(s => `[${s.id}] ${s.start.toFixed(1)}-${s.end.toFixed(1)} ${s.speaker}: ${s.text}`).join('\n');
  const prompt = `You are a conservative assistant helping a video creator skim their own footage.
Use ONLY the transcript evidence below. Never invent gameplay events or claims.
Find concise candidates that could be useful as A-roll, a strong spoken line, a reaction, setup, failure, progress, payoff, or context.
Also identify voiceover/context gaps that would help connect the existing story. VO suggestions must be framed as topics or draft wording, never as evidence that an event happened.
Return JSON only with:
{"suggestions":[{"segmentId":"...","kind":"A-roll|Spoken line|Reaction|Story beat","role":"Hook|Setup|Failure|Progress|Turning point|Payoff|Conclusion","title":"...","reason":"...","quote":"..."}],"voNeeds":[{"afterRole":"...","topic":"...","draft":"...","reason":"..."}]}
Maximum 14 suggestions and 6 VO needs.

${storyContextText(context)}

TRANSCRIPT:
${compact}`;
  return modelJson(prompt);
}

async function analyzeVisualFrames(frames, context = {}) {
  if (!frames.length) return { summary: '', shots: [] };
  const content = [{
    type: 'input_text',
    text: `You are conservatively skimming sparse sampled frames from creator footage. These frames are NOT continuous video.
Label visually useful A-roll/B-roll possibilities without claiming events that cannot be seen.
Prefer descriptions like establishing gameplay, traversal, inventory/menu, combat-looking frame, environment, facecam/reaction, preparation, UI-heavy, clean B-roll.
Return JSON only:
{"summary":"...","shots":[{"frameIndex":0,"role":"A-roll|B-roll","label":"...","reason":"...","confidence":"low|medium|high"}]}
Maximum 10 shots.

${storyContextText(context)}`
  }];
  for (const frame of frames) {
    const base64 = (await fs.promises.readFile(frame.file)).toString('base64');
    content.push({ type: 'input_image', image_url: `data:image/jpeg;base64,${base64}`, detail: 'low' });
  }
  const parsed = await modelJson(content[0].text,content.slice(1).map(x=>x.image_url.replace(/^data:image\/jpeg;base64,/,'')));
  parsed.shots = (Array.isArray(parsed.shots) ? parsed.shots : []).map(shot => {
    const frame = frames[Math.max(0, Math.min(frames.length - 1, Number(shot.frameIndex || 0)))];
    return { ...shot, second: frame?.second ?? 0 };
  });
  return parsed;
}

async function analyzeFootage(payload = {}) {
  const assetId = safeAnalysisId(payload.assetId);
  const filePath = String(payload.filePath || '');
  if (!filePath || !fs.existsSync(filePath)) throw new Error('Footage file could not be found.');
  if(aiPreferences().provider==='openai')requireOpenAIKey();
  else {const status=await localAI.status();if(!status.ready)throw new Error(status.error||'Connect Ollama and install a text model in AI settings.');}
  const meta = await probeMediaFile(filePath);
  const context = payload.context || {};
  const folder = analysisFolder(assetId);
  fs.mkdirSync(folder, { recursive: true });
  sendAiEvent({ assetId, phase: 'prepare', progress: 5, message: 'Preparing footage skim…' });

  let segments = [];
  const warnings=[];
  if(meta.hasAudio){
    if(aiPreferences().provider==='ollama'){
      if(whisperLocal.check().ready)segments=await whisperLocal.transcribe(filePath,assetId);
      else warnings.push('Audio transcription skipped. Configure whisper.cpp executable and model in Settings for offline speech search.');
    }else{
      sendAiEvent({assetId,phase:'audio',progress:10,message:'Extracting audio for cloud transcription…'});
      const chunks=await extractAudioChunks(filePath,assetId);
      for(let i=0;i<chunks.length;i++){
        sendAiEvent({assetId,phase:'transcribe',progress:15+Math.round((i/Math.max(1,chunks.length))*45),
          message:`Transcribing audio ${i+1}/${chunks.length}…`});
        segments.push(...await transcribeChunk(chunks[i],i*480));
      }
    }
    if(segments.length)await fs.promises.writeFile(path.join(folder,'transcript.json'),JSON.stringify({assetId,segments},null,2),'utf8');
  }

  sendAiEvent({ assetId, phase: 'story', progress: 64, message: 'Finding useful spoken moments…' });
  const transcriptIdeas = segments.length ? await suggestTranscriptCandidates(segments, context) : { suggestions: [], voNeeds: [] };

  let visual = { summary: '', shots: [] };
  if (meta.hasVideo) {
    sendAiEvent({ assetId, phase: 'frames', progress: 72, message: 'Sampling a small set of frames…' });
    const frames = await extractSampleFrames(filePath, assetId, meta.durationSeconds, 10);
    sendAiEvent({ assetId, phase: 'vision', progress: 84, message: 'Looking for useful A-roll and B-roll…' });
    visual = await analyzeVisualFrames(frames, context);
  }

  const byId = new Map(segments.map(s => [s.id, s]));
  const speechSuggestions = (Array.isArray(transcriptIdeas.suggestions) ? transcriptIdeas.suggestions : []).map(s => {
    const source = byId.get(s.segmentId);
    return {
      id: `ai-speech-${crypto.randomUUID()}`,
      source: 'AI transcript skim',
      kind: String(s.kind || 'Spoken line'),
      role: String(s.role || 'Progress'),
      title: String(s.title || source?.text || 'Transcript candidate'),
      reason: String(s.reason || ''),
      quote: String(s.quote || source?.text || ''),
      start: source?.start ?? null,
      end: source?.end ?? null,
      confidence: 'candidate'
    };
  });
  const visualSuggestions = (Array.isArray(visual.shots) ? visual.shots : []).map(s => ({
    id: `ai-visual-${crypto.randomUUID()}`,
    source: 'AI visual skim',
    kind: String(s.role || 'B-roll'),
    role: String(s.role || 'B-roll'),
    title: String(s.label || 'Visual candidate'),
    reason: String(s.reason || ''),
    quote: '',
    start: Number(s.second || 0),
    end: Number(s.second || 0) + 8,
    confidence: String(s.confidence || 'low')
  }));
  const result = {
    version: 1,
    analyzedAt: new Date().toISOString(),
    durationSeconds: meta.durationSeconds,
    transcriptSegmentCount: segments.length,
    transcriptRef: path.join('analysis', assetId, 'transcript.json'),
    summary: String(visual.summary || ''),
    warnings,
    suggestions: [...speechSuggestions, ...visualSuggestions],
    voNeeds: Array.isArray(transcriptIdeas.voNeeds) ? transcriptIdeas.voNeeds : [],
    models: { transcription: aiPreferences().provider==='ollama'?(whisperLocal.check().ready?'whisper.cpp':'disabled'):'gpt-4o-transcribe-diarize',
      story: aiPreferences().provider==='ollama'?('Ollama: '+aiPreferences().textModel):'gpt-4.1-mini',
      vision: aiPreferences().provider==='ollama'?('Ollama: '+aiPreferences().visionModel):'gpt-4.1-mini' }
  };
  await fs.promises.writeFile(path.join(folder, 'analysis.json'), JSON.stringify(result, null, 2), 'utf8');
  sendAiEvent({ assetId, phase: 'done', progress: 100, message: 'Footage skim complete.' });
  return result;
}

async function ensureVisionProvider(){
  if(aiPreferences().provider==='openai'){requireOpenAIKey();return{provider:'openai'};}
  const status=await localAI.status();
  if(!status.connected)throw new Error(status.error||'Ollama is offline. Start Ollama before visual skimming.');
  if(!status.visionReady)throw new Error('No compatible Ollama vision model found. In Settings → AI provider, install and select gemma3:4b or qwen3-vl:8b, then Refresh models.');
  return{provider:'ollama',model:status.visionModel};
}
const editorAI=createEditorIntelligence({openAIJson,responseOutputText,parseModelJson,runProcess,ffmpegBinary,probeMediaFile,analysisFolder,requireOpenAIKey,sendAiEvent,modelJson,aiPreferences,ensureVisionProvider});
const UPDATE_REPO = 'Cyvalis/ctrl-hq';

function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map(x => Number.parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map(x => Number.parseInt(x, 10) || 0);
  const length = Math.max(pa.length, pb.length);
  for (let i = 0; i < length; i++) {
    const av = pa[i] || 0, bv = pb[i] || 0;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }
  return 0;
}

function sendUpdateEvent(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updates:event', payload);
  } catch {}
}

function configureNativeUpdater() {
  const token = getSecureSecret('githubUpdateToken');
  if (!token) throw new Error('GitHub update access is not configured.');
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: 'Cyvalis',
    repo: 'ctrl-hq',
    private: true,
    token
  });
  return autoUpdater;
}

async function checkCtrlHqUpdate() {
  const currentVersion = app.getVersion();
  const configured = !!getSecureSecret('githubUpdateToken');
  if (!configured) return { configured: false, currentVersion, available: false };
  if (!app.isPackaged) return { configured: true, currentVersion, latestVersion: currentVersion, available: false, development: true };

  const updater = configureNativeUpdater();
  const result = await updater.checkForUpdates();
  const latestVersion = String(result?.updateInfo?.version || currentVersion).replace(/^v/i, '');
  return {
    configured: true,
    currentVersion,
    latestVersion,
    available: compareVersions(latestVersion, currentVersion) > 0,
    publishedAt: result?.updateInfo?.releaseDate || '',
    releaseName: result?.updateInfo?.releaseName || ''
  };
}

async function configureCtrlHqUpdates(token) {
  const value = String(token || '').trim();
  if (!value) {
    setSecureSecret('githubUpdateToken', '');
    return { configured: false, currentVersion: app.getVersion(), available: false };
  }
  const response = await fetch(`https://api.github.com/repos/${UPDATE_REPO}`, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'Authorization': `Bearer ${value}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': `MATHAN-HQ/${app.getVersion()}`
    }
  });
  if (!response.ok) throw new Error('GitHub token could not read the private MATHAN HQ repository. Give it read-only Contents access to Cyvalis/ctrl-hq.');
  setSecureSecret('githubUpdateToken', value);
  appendLog('info', 'Private GitHub update access configured');
  return { configured: true, currentVersion: app.getVersion(), available: false };
}

async function installCtrlHqUpdate(version) {
  if (process.platform !== 'win32') throw new Error('Automatic installation is currently supported on Windows only.');
  if (!app.isPackaged) throw new Error('Automatic updates are only available in the installed Windows build.');

  const updater = configureNativeUpdater();
  const check = await updater.checkForUpdates();
  const latestVersion = String(check?.updateInfo?.version || '').replace(/^v/i, '');
  if (!latestVersion || compareVersions(latestVersion, app.getVersion()) <= 0) {
    throw new Error('No newer MATHAN HQ release is available.');
  }
  if (version && compareVersions(latestVersion, version) !== 0) {
    throw new Error(`The available release changed from v${version} to v${latestVersion}. Check for updates again.`);
  }

  appendLog('info', 'MATHAN HQ update download started', { version: latestVersion });
  sendUpdateEvent({ type: 'download-started', version: latestVersion });
  await updater.downloadUpdate();
  appendLog('info', 'MATHAN HQ update downloaded and ready to install', { version: latestVersion });
  sendUpdateEvent({ type: 'downloaded', version: latestVersion });

  // Give the renderer time to paint the final state before electron-updater owns
  // the shutdown/install/relaunch sequence. runAfter=true asks NSIS to reopen the app.
  setTimeout(() => {
    try {
      appendLog('info', 'MATHAN HQ update handoff to NSIS', { version: latestVersion });
      updater.quitAndInstall(false, true);
    } catch (error) {
      appendLog('error', 'MATHAN HQ update handoff failed', { message: error?.message });
      sendUpdateEvent({ type: 'error', message: error?.message || 'Update installation failed.' });
    }
  }, 900);
  return { ready: true, version: latestVersion };
}

autoUpdater.on('download-progress', progress => {
  sendUpdateEvent({
    type: 'progress',
    percent: Math.max(0, Math.min(100, Number(progress?.percent || 0))),
    transferred: Number(progress?.transferred || 0),
    total: Number(progress?.total || 0)
  });
});
autoUpdater.on('error', error => {
  appendLog('error', 'MATHAN HQ updater error', { message: error?.message, stack: error?.stack });
  sendUpdateEvent({ type: 'error', message: error?.message || 'Update failed.' });
});

class StreamlabsBridge {
  constructor() {
    this.socket = null;
    this.pending = new Map();
    this.deferred = new Map();
    this.nextId = 1;
    this.connected = false;
    this.host = '127.0.0.1';
    this.port = 59650;
  }

  close(reason = 'Disconnected') {
    const sock = this.socket;
    this.socket = null;
    this.connected = false;
    if (sock) {
      sock.onopen = null;
      sock.onmessage = null;
      sock.onclose = null;
      try { sock.close(); } catch {}
    }
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error(reason));
    }
    this.pending.clear();
    for (const item of this.deferred.values()) {
      clearTimeout(item.timer);
      item.reject(new Error(reason));
    }
    this.deferred.clear();
  }

  async connect(host, port, token) {
    this.close();
    this.host = host || '127.0.0.1';
    this.port = Number(port || 59650);
    if (!token) throw new Error('Streamlabs Remote Control token is missing.');
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.close(error.message || 'Streamlabs connection failed');
        reject(error);
      };
      const ok = async () => {
        if (settled) return;
        try {
          const status = await this.refresh();
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolve(status);
        } catch (error) { fail(error); }
      };
      const timeout = setTimeout(() => fail(new Error('Streamlabs connection timed out. Check Settings → Remote Control.')), 7000);
      let socket;
      try { socket = new SockJS(`http://${this.host}:${this.port}/api`); }
      catch (error) { fail(error); return; }
      this.socket = socket;
      socket.onopen = async () => {
        try {
          const authenticated = await this.request('TcpServerService', 'auth', token);
          if (!authenticated) throw new Error('Streamlabs rejected the Remote Control token.');
          this.connected = true;
          await ok();
        } catch (error) { fail(error); }
      };
      socket.onmessage = (event) => this.handleMessage(event.data);
      socket.onclose = (event) => {
        const wasConnected = this.connected;
        this.connected = false;
        this.socket = null;
        if (!settled) fail(new Error(event?.reason || 'Could not connect to Streamlabs Desktop.'));
        else if (wasConnected) this.rejectPending('Streamlabs Desktop disconnected.');
      };
    });
  }

  rejectPending(reason) {
    for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(new Error(reason)); }
    this.pending.clear();
    for (const item of this.deferred.values()) { clearTimeout(item.timer); item.reject(new Error(reason)); }
    this.deferred.clear();
  }

  request(resource, method, ...args) {
    if (!this.socket) return Promise.reject(new Error('Streamlabs Desktop is not connected.'));
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params: { resource, args } };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${resource}.${method} timed out.`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer, label: `${resource}.${method}` });
      try { this.socket.send(JSON.stringify(payload)); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }

  handleMessage(raw) {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (typeof message.id === 'number' && this.pending.has(message.id)) {
      const item = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) {
        item.reject(new Error(message.error.message || `${item.label} failed.`));
        return;
      }
      const result = message.result;
      if (result && result._type === 'SUBSCRIPTION' && result.emitter === 'PROMISE' && result.resourceId) {
        item.timer = setTimeout(() => {
          this.deferred.delete(result.resourceId);
          item.reject(new Error(`${item.label} timed out waiting for Streamlabs.`));
        }, 60000);
        this.deferred.set(result.resourceId, item);
        return;
      }
      item.resolve(result);
      return;
    }
    const result = message.result;
    if (result && result._type === 'EVENT' && result.emitter === 'PROMISE' && result.resourceId) {
      const item = this.deferred.get(result.resourceId);
      if (!item) return;
      this.deferred.delete(result.resourceId);
      clearTimeout(item.timer);
      if (result.isRejected) item.reject(new Error(typeof result.data === 'string' ? result.data : `${item.label} was rejected.`));
      else item.resolve(result.data);
    }
  }

  async refresh() {
    if (!this.connected) return { connected: false };
    const [scenes, activeSceneId, model, transitions] = await Promise.all([
      this.request('ScenesService', 'getScenes'),
      this.request('ScenesService', 'activeSceneId'),
      this.request('StreamingService', 'getModel'),
      this.request('TransitionsService', 'getModel').catch(() => ({ studioMode: false }))
    ]);
    const sceneList = Array.isArray(scenes) ? scenes.map((scene) => ({ id: scene.id, name: scene.name })).filter((scene) => scene.id && scene.name) : [];
    const active = sceneList.find((scene) => scene.id === activeSceneId);
    const streamingStatus = model?.streamingStatus || 'offline';
    const recordingStatus = model?.recordingStatus || 'offline';
    const replayBufferStatus = model?.replayBufferStatus || 'offline';
    return {
      connected: true,
      scenes: sceneList,
      currentSceneId: activeSceneId || '',
      currentScene: active?.name || '',
      streamingStatus,
      recordingStatus,
      replayBufferStatus,
      streaming: streamingStatus !== 'offline',
      recording: recordingStatus !== 'offline',
      replay: replayBufferStatus !== 'offline',
      studioMode: !!transitions?.studioMode
    };
  }

  async setStudioMode(enabled) {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    await this.request('TransitionsService', enabled ? 'enableStudioMode' : 'disableStudioMode');
    return this.refresh();
  }

  async takeStudioTransition() {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    const model = await this.request('TransitionsService', 'getModel');
    if (!model?.studioMode) throw new Error('Enable Streamlabs Studio Mode first.');
    await this.request('TransitionsService', 'executeStudioModeTransition');
    await new Promise(resolve => setTimeout(resolve, 120));
    return this.refresh();
  }

  async setScene(sceneId) {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    await this.request('ScenesService', 'makeSceneActive', sceneId);
    return this.refresh();
  }

  async listSources() {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    const activeScene = await this.request('ScenesService', 'activeScene').catch(() => null);
    if (!activeScene) return { activeScene: '', activeSceneId: '', sources: [] };

    // A Source is global in Streamlabs; a SceneItem is the instance that actually belongs
    // to a scene. Control Room should only show SceneItems from the current active scene.
    let sceneItems = [];
    if (activeScene.resourceId) {
      try { sceneItems = await this.request(activeScene.resourceId, 'getItems') || []; } catch {}
    }
    if (!sceneItems.length && Array.isArray(activeScene.items)) sceneItems = activeScene.items;

    const sources = await this.request('SourcesService', 'getSources');
    const sourceById = new Map();
    for (const source of Array.isArray(sources) ? sources : []) {
      const sourceId = source.sourceId || source.id || String(source.resourceId || '').match(/Source\[\"(.+?)\"\]/)?.[1] || '';
      if (sourceId) sourceById.set(sourceId, source);
    }

    const result = [];
    for (const item of Array.isArray(sceneItems) ? sceneItems : []) {
      const sourceId = item?.sourceId || '';
      if (!sourceId) continue;
      let source = sourceById.get(sourceId) || { sourceId, id: sourceId, resourceId: `Source["${sourceId}"]` };
      const resourceId = source.resourceId || `Source["${sourceId}"]`;
      let model = source;
      let settings = {};
      let properties = [];
      try { model = { ...source, ...(await this.request(resourceId, 'getModel')) }; } catch {}
      try { settings = await this.request(resourceId, 'getSettings') || {}; } catch {}
      try { properties = await this.request(resourceId, 'getPropertiesFormData') || []; } catch {}
      result.push({
        id: sourceId,
        rowId: item.sceneItemId || sourceId,
        sourceId,
        resourceId,
        name: model.name || source.name || sourceId,
        type: model.type || source.type || '',
        audio: !!model.audio,
        video: !!model.video,
        muted: !!model.muted,
        configurable: model.configurable !== false,
        inActiveScene: true,
        sceneItemId: item.sceneItemId || '',
        sceneItemResourceId: item.resourceId || '',
        visible: item.visible !== false,
        settings,
        properties: Array.isArray(properties) ? properties : []
      });
    }
    return { activeScene: activeScene?.name || '', activeSceneId: activeScene?.id || '', sources: result };
  }

  async updateSource(sourceId, patch = {}) {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    if (!sourceId) throw new Error('Choose a Streamlabs source first.');
    const resource = `Source["${sourceId}"]`;
    await this.request(resource, 'updateSettings', patch || {});
    return this.listSources();
  }

  async updateSourceProperties(sourceId, properties = []) {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    if (!sourceId) throw new Error('Choose a Streamlabs source first.');
    const resource = `Source["${sourceId}"]`;
    await this.request(resource, 'setPropertiesFormData', Array.isArray(properties) ? properties : []);
    return this.listSources();
  }

  async openSourceProperties(sourceId) {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    if (!sourceId) throw new Error('Choose a Streamlabs source first.');
    await this.request('SourcesService', 'showSourceProperties', sourceId);
    return true;
  }

  async setSourceVisibility(sourceId, visible, sceneItemId = '') {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    const activeScene = await this.request('ScenesService', 'activeScene');
    let items = [];
    if (activeScene?.resourceId) {
      try { items = await this.request(activeScene.resourceId, 'getItems') || []; } catch {}
    }
    if (!items.length && Array.isArray(activeScene?.items)) items = activeScene.items;
    const item = items.find((entry) => sceneItemId ? entry.sceneItemId === sceneItemId : entry.sourceId === sourceId);
    if (!item) throw new Error('That source item is not in the active Streamlabs scene.');
    let resourceId = item.resourceId;
    if (!resourceId && activeScene?.resourceId && item.sceneItemId) {
      const helper = await this.request(activeScene.resourceId, 'getItem', item.sceneItemId);
      resourceId = helper?.resourceId;
    }
    if (!resourceId) throw new Error('Streamlabs did not expose the scene item for this source.');
    await this.request(resourceId, 'setVisibility', !!visible);
    return this.listSources();
  }

  async saveReplay() {
    if (!this.connected) throw new Error('Streamlabs Desktop is not connected.');
    const model = await this.request('StreamingService', 'getModel');
    if (!model || model.replayBufferStatus === 'offline') throw new Error('Start Replay Buffer in Streamlabs Desktop first.');
    await this.request('StreamingService', 'saveReplay');
    return this.refresh();
  }
}

const streamlabs = new StreamlabsBridge();

class TwitchChatBridge {
  constructor() {
    this.ws = null;
    this.running = false;
    this.clientId = '';
    this.userId = '';
    this.webContents = null;
    this.generation = 0;
  }

  emit(type, payload = {}) {
    if (this.webContents && !this.webContents.isDestroyed()) {
      this.webContents.send('twitch:chat:event', { type, ...payload });
    }
  }

  stop() {
    this.running = false;
    this.generation += 1;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try { ws.close(); } catch {}
    }
  }

  async start(clientId, userId, webContents) {
    this.stop();
    if (!clientId || !userId) throw new Error('Twitch account information is missing.');
    const { validation } = await validTwitchToken(clientId);
    const scopes = new Set(validation.scopes || []);
    if (!scopes.has('user:read:chat')) {
      throw new Error('Reconnect Twitch and approve the Control Room permissions first.');
    }
    this.scopes = scopes;
    this.running = true;
    this.clientId = clientId;
    this.userId = userId;
    this.webContents = webContents;
    const generation = ++this.generation;
    await this.connect('wss://eventsub.wss.twitch.tv/ws', false, generation);
    return { connected: true };
  }

  async connect(url, isReconnect, generation) {
    if (!this.running || generation !== this.generation) return;
    const { secrets } = await validTwitchToken(this.clientId);
    const ws = new WebSocket(url);
    this.ws = ws;
    let welcomed = false;

    ws.onopen = () => this.emit('status', { connected: false, message: 'Connecting to Twitch chat…' });
    ws.onmessage = async event => {
      if (!this.running || generation !== this.generation || ws !== this.ws) return;
      let msg;
      try { msg = JSON.parse(String(event.data || '')); } catch { return; }
      const type = msg?.metadata?.message_type;
      if (type === 'session_welcome') {
        welcomed = true;
        this.emit('status', { connected: true, message: 'Chat connected' });
        if (!isReconnect) {
          const sessionId = msg?.payload?.session?.id;
          if (!sessionId) return;
          const subscriptions = [
            { type: 'channel.chat.message', version: '1', scope: 'user:read:chat', condition: { broadcaster_user_id: this.userId, user_id: this.userId } },
            { type: 'channel.follow', version: '2', scope: 'moderator:read:followers', condition: { broadcaster_user_id: this.userId, moderator_user_id: this.userId } },
            { type: 'channel.channel_points_custom_reward_redemption.add', version: '1', scope: 'channel:read:redemptions', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.channel_points_automatic_reward_redemption.add', version: '2', scope: 'channel:read:redemptions', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.subscribe', version: '1', scope: 'channel:read:subscriptions', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.subscription.message', version: '1', scope: 'channel:read:subscriptions', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.subscription.gift', version: '1', scope: 'channel:read:subscriptions', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.cheer', version: '1', scope: 'bits:read', condition: { broadcaster_user_id: this.userId } },
            { type: 'channel.raid', version: '1', scope: '', condition: { to_broadcaster_user_id: this.userId } },
            { type: 'channel.ad_break.begin', version: '1', scope: 'channel:read:ads', condition: { broadcaster_user_id: this.userId } }
          ];
          for (const sub of subscriptions) {
            if (sub.scope && !this.scopes?.has(sub.scope)) continue;
            try {
              const result = await jsonFetch('https://api.twitch.tv/helix/eventsub/subscriptions', {
                method: 'POST',
                headers: {
                  'Client-Id': this.clientId,
                  Authorization: `Bearer ${secrets.accessToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  type: sub.type,
                  version: sub.version,
                  condition: sub.condition,
                  transport: { method: 'websocket', session_id: sessionId }
                })
              });
              if (!result.ok) throw new Error(result.data?.message || `Twitch returned ${result.status}`);
            } catch (error) {
              this.emit('subscription-error', { eventType: sub.type, message: error.message || 'Could not subscribe to Twitch event.' });
            }
          }
        }
        return;
      }
      if (type === 'session_reconnect') {
        const reconnectUrl = msg?.payload?.session?.reconnect_url;
        if (reconnectUrl) {
          const old = this.ws;
          this.connect(reconnectUrl, true, generation).catch(error => this.emit('error', { message: error.message }));
          setTimeout(() => { try { old?.close(); } catch {} }, 500);
        }
        return;
      }
      if (type === 'notification') {
        const subscriptionType = msg?.metadata?.subscription_type || '';
        const e = msg?.payload?.event || {};
        if (subscriptionType === 'channel.chat.message') {
          this.emit('message', {
            id: e.message_id || `${Date.now()}`,
            userId: e.chatter_user_id || '',
            login: e.chatter_user_login || '',
            displayName: e.chatter_user_name || e.chatter_user_login || 'Viewer',
            color: e.color || '',
            text: e.message?.text || '',
            badges: Array.isArray(e.badges) ? e.badges : [],
            sentAt: msg?.metadata?.message_timestamp || new Date().toISOString()
          });
        } else {
          this.emit('activity', {
            eventType: subscriptionType,
            event: e,
            sentAt: msg?.metadata?.message_timestamp || new Date().toISOString()
          });
        }
      }
    };
    ws.onerror = () => this.emit('status', { connected: false, message: 'Twitch chat connection error' });
    ws.onclose = () => {
      if (!this.running || generation !== this.generation || ws !== this.ws) return;
      this.emit('status', { connected: false, message: 'Chat disconnected — reconnecting…' });
      setTimeout(() => {
        if (this.running && generation === this.generation) {
          this.connect('wss://eventsub.wss.twitch.tv/ws', false, generation).catch(() => {});
        }
      }, welcomed ? 2000 : 4000);
    };
  }
}

const twitchChat = new TwitchChatBridge();

async function jsonFetch(url, options = {}) {
  const response = await fetch(url, options);
  let data = null;
  try { data = await response.json(); } catch { data = {}; }
  return { ok: response.ok, status: response.status, data };
}

async function refreshTwitchToken(clientId) {
  const secrets = getTwitchSecrets();
  if (!secrets.refreshToken) throw new Error('Twitch needs to be connected again.');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: secrets.refreshToken,
    client_id: clientId
  });
  const result = await jsonFetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!result.ok || !result.data.access_token) {
    clearTwitchSecrets();
    throw new Error(result.data.message || 'Twitch session expired. Connect Twitch again.');
  }
  setTwitchSecrets({
    accessToken: result.data.access_token,
    refreshToken: result.data.refresh_token || secrets.refreshToken,
    scopes: result.data.scope || secrets.scopes,
    expiresAt: Date.now() + Math.max(60, Number(result.data.expires_in || 14400)) * 1000
  });
  return getTwitchSecrets();
}

async function validTwitchToken(clientId) {
  let secrets = getTwitchSecrets();
  if (!secrets.accessToken) throw new Error('Twitch is not connected.');
  if (secrets.expiresAt && Date.now() > secrets.expiresAt - 120000 && secrets.refreshToken) {
    secrets = await refreshTwitchToken(clientId);
  }
  let validation = await jsonFetch('https://id.twitch.tv/oauth2/validate', {
    headers: { Authorization: `OAuth ${secrets.accessToken}` }
  });
  if (!validation.ok && secrets.refreshToken) {
    secrets = await refreshTwitchToken(clientId);
    validation = await jsonFetch('https://id.twitch.tv/oauth2/validate', {
      headers: { Authorization: `OAuth ${secrets.accessToken}` }
    });
  }
  if (!validation.ok) throw new Error('Twitch session is no longer valid. Connect Twitch again.');
  return { secrets, validation: validation.data };
}

function createWindow() {
  const saved = usableWindowState(readWindowState());
  const win = new BrowserWindow({
    width: saved?.width || 1500,
    height: saved?.height || 940,
    ...(Number.isFinite(saved?.x) && Number.isFinite(saved?.y) ? { x: saved.x, y: saved.y } : {}),
    minWidth: 760,
    minHeight: 620,
    backgroundColor: '#171025',
    title: 'MATHAN HQ',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });

  mainWindow = win;
  if (saved?.maximized) win.maximize();
  win.on('close', () => writeWindowState(win));
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  win.webContents.on('render-process-gone', (_event, details) => appendLog('error', 'Renderer process exited unexpectedly', details));
  win.webContents.on('did-fail-load', (_event, code, description, url) => appendLog('error', 'Renderer failed to load', { code, description, url }));
  appendLog('info', `MATHAN HQ ${app.getVersion()} window created`);
  win.loadFile(path.join(__dirname, 'CTRL-HQ-Preview.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
      const selected = sources.find(source => source.id === selectedCaptureSourceId)
        || sources.find(source => /projector/i.test(source.name) && /streamlabs|obs/i.test(source.name))
        || sources.find(source => /streamlabs desktop|streamlabs obs|obs studio/i.test(source.name));
      if (!selected) return callback(null);
      callback({ video: selected });
    } catch {
      callback(null);
    }
  });
  try { app.setAppUserModelId('uk.ctrlbxt.ctrlhq'); } catch {}

  ipcMain.handle('native:info', () => ({
    platform: process.platform,
    version: app.getVersion(),
    secureStorage: safeStorage.isEncryptionAvailable(),
    logPath: logFile()
  }));

  ipcMain.handle('native:log', (_event, payload = {}) => {
    appendLog(payload.level || 'info', payload.message || '', payload.meta);
    return true;
  });

  ipcMain.handle('native:openLogs', async () => {
    appendLog('info', 'Diagnostics folder opened');
    const dir = path.dirname(logFile());
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(logFile())) fs.writeFileSync(logFile(), '', 'utf8');
    const error = await shell.openPath(dir);
    if (error) throw new Error(error);
    return true;
  });

  ipcMain.handle('native:openExternal', async (_event, url) => {
    if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('Only web links can be opened.');
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle('updates:status', () => ({
    configured: !!getSecureSecret('githubUpdateToken'),
    currentVersion: app.getVersion()
  }));

  ipcMain.handle('updates:configure', async (_event, token) => configureCtrlHqUpdates(token));
  ipcMain.handle('updates:check', async () => checkCtrlHqUpdate());
  ipcMain.handle('updates:install', async (_event, { version }) => installCtrlHqUpdate(version));

  ipcMain.handle('native:secret:get', (_event, key) => {
    const allowed = new Set(['obsPassword', 'youtubeApiKey', 'openaiApiKey']);
    if (!allowed.has(String(key))) throw new Error('Unsupported secure setting.');
    return getSecureSecret(String(key));
  });

  ipcMain.handle('native:secret:set', (_event, { key, value }) => {
    const allowed = new Set(['obsPassword', 'youtubeApiKey', 'openaiApiKey']);
    if (!allowed.has(String(key))) throw new Error('Unsupported secure setting.');
    setSecureSecret(String(key), String(value || ''));
    return true;
  });

  ipcMain.handle('ai:status', async () => {
    const pref=aiPreferences(),local=await localAI.status();
    return {...local,provider:pref.provider,configured:!!getSecureSecret('openaiApiKey'),
      ready:pref.provider==='ollama'?local.ready:!!getSecureSecret('openaiApiKey'),
      whisper:whisperLocal.check(),whisperCli:pref.whisperCli,whisperModel:pref.whisperModel,
      ffmpegAvailable:!!ffmpegBinary()&&fs.existsSync(ffmpegBinary()),
      transcriptionModel:pref.provider==='ollama'?'whisper.cpp (optional)':'gpt-4o-transcribe-diarize',
      skimModel:pref.provider==='ollama'?local.textModel:'gpt-4.1-mini'};
  });
  ipcMain.handle('ai:local:configure',async (_event,patch={})=>{
    const result=updateAiPreferences(patch||{});
    appendLog('info','Local AI preferences updated',{provider:result.provider});
    return{provider:result.provider};
  });
  ipcMain.handle('ai:local:browse',async (_event,kind)=>{
    if(!['cli','model'].includes(kind))throw new Error('Invalid file type.');
    const picked=await dialog.showOpenDialog(mainWindow,{title:kind==='cli'?'Choose whisper-cli executable':'Choose ggml Whisper model',
      properties:['openFile'],filters:kind==='cli'?[{name:'Executable',extensions:['exe']},{name:'All files',extensions:['*']}]:
        [{name:'Whisper models',extensions:['bin']},{name:'All files',extensions:['*']}]});
    return picked.canceled?'':String(picked.filePaths[0]||'');
  });

  ipcMain.handle('ai:configure', async (_event, apiKey) => {
    const value = String(apiKey || '').trim();
    if (!value) {
      setSecureSecret('openaiApiKey', '');
      return { configured: false };
    }
    const response = await fetch('https://api.openai.com/v1/models/gpt-4.1-mini', {
      headers: { Authorization: `Bearer ${value}` }
    });
    if (!response.ok) {
      let detail = '';
      try { detail = (await response.json())?.error?.message || ''; } catch {}
      throw new Error(detail || 'OpenAI API key could not be validated.');
    }
    setSecureSecret('openaiApiKey', value);
    appendLog('info', 'OpenAI footage intelligence configured');
    return { configured: true };
  });

  ipcMain.handle('ai:probe', async (_event, filePath) => probeMediaFile(filePath));
  ipcMain.handle('ai:analyze', async (_event, payload) => {
    appendLog('info', 'Footage skim started', { assetId: payload?.assetId, file: path.basename(String(payload?.filePath || '')) });
    try {
      const result = await analyzeFootage(payload || {});
      appendLog('info', 'Footage skim completed', { assetId: payload?.assetId, suggestions: result.suggestions?.length || 0 });
      return result;
    } catch (error) {
      appendLog('error', 'Footage skim failed', { assetId: payload?.assetId, message: error?.message });
      sendAiEvent({ assetId: safeAnalysisId(payload?.assetId), phase: 'error', progress: 0, message: error?.message || 'Footage skim failed.' });
      throw error;
    }
  });

  ipcMain.handle('ai:editor:reference', async (_event, payload) => editorAI.analyzeReference(payload));
  ipcMain.handle('ai:editor:scan', async (_event, payload={})=>{
    const assetId=safeAnalysisId(payload?.assetId);
    appendLog('info','Edit Studio visual skim started',{assetId,
      file:path.basename(String(payload?.filePath||'')),detail:payload?.detail});
    try{
      const result=await editorAI.deepScan(payload);
      appendLog('info','Edit Studio visual skim complete',{assetId,
        frames:result.framesInspected,candidates:result.suggestions?.length||0});
      return result;
    }catch(error){
      const message=error?.message||'Unknown visual skim error';
      appendLog('error','Edit Studio visual skim failed',{assetId,message});
      sendAiEvent({assetId,operation:'editor-scan',phase:'error',progress:0,
        message:'Visual skim failed: '+message});
      throw error;
    }
  });
  ipcMain.handle('ai:editor:brief', async (_event, payload) => editorAI.creativeBrief(payload));
  ipcMain.handle('ai:editor:match', async (_event, payload) => editorAI.rankCandidates(payload));
  ipcMain.handle('ai:editor:critique', async (_event, payload) => editorAI.critiqueTimeline(payload));
  ipcMain.handle('ai:editor:director', async (_event, payload) => editorAI.directorSuggest(payload));
  ipcMain.handle('ai:editor:assemble', async (_event, payload={})=>{
    const count=Array.isArray(payload.candidates)?payload.candidates.length:0;
    appendLog('info','AI paper edit assembly started',{count});
    try{
      const plan=await editorAI.planAssembly(payload);
      appendLog('info','AI paper edit assembly planned',{count:plan.clipCount});
      return plan;
    }catch(error){
      const message=error?.message||'Could not assemble clips.';
      appendLog('error','AI paper edit assembly failed',{message});
      sendAiEvent({operation:'auto-assembly',phase:'error',progress:0,
        message:'Automatic assembly failed: '+message});
      throw error;
    }
  });
  ipcMain.handle('edit:export', async (_event, payload) => {
    const data=payload?.data, filename=payload?.filename;
    if(typeof data!=='string'||data.length>12*1024*1024)throw new Error('Invalid or oversized edit export.');
    const name=String(filename||'paper-edit.json').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,120);
    const extension=path.extname(name).toLowerCase();
    if(!['.json','.csv','.txt'].includes(extension))throw new Error('Use JSON, CSV or TXT exports.');
    const chosen=await dialog.showSaveDialog(mainWindow,{title:'Export edit decisions',defaultPath:name,
      filters:[{name:'Edit plan',extensions:[extension.slice(1)]}]});
    if(chosen.canceled||!chosen.filePath)return{saved:false};
    await fs.promises.writeFile(chosen.filePath,data,'utf8');
    return{saved:true,path:chosen.filePath};
  });
  ipcMain.handle('edit:resolve', async (_event, payload={}) => {
    const built=buildResolveExport(payload);
    const name=String(payload.title||'Mathan HQ rough cut').replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,100)+'.fcpxml';
    const chosen=await dialog.showSaveDialog(mainWindow,{
      title:'Export editable timeline to DaVinci Resolve',defaultPath:name,
      filters:[{name:'FCPXML editable timelines',extensions:['fcpxml']}]
    });
    if(chosen.canceled||!chosen.filePath)return{saved:false};
    const xmlPath=chosen.filePath.toLowerCase().endsWith('.fcpxml')?chosen.filePath:chosen.filePath+'.fcpxml';
    const notesPath=xmlPath.slice(0,-7)+'-director-notes.txt';
    await fs.promises.writeFile(xmlPath,built.xml,'utf8');
    await fs.promises.writeFile(notesPath,built.companion,'utf8');
    appendLog('info','Editable Resolve timeline exported',{clips:built.exportedClips,warnings:built.warnings.length});
    return{saved:true,path:xmlPath,notesPath,clips:built.exportedClips,warnings:built.warnings};
  });
  ipcMain.handle('ai:transcript', async (_event, assetId) => {
    const file = path.join(analysisFolder(assetId), 'transcript.json');
    if (!fs.existsSync(file)) return { segments: [] };
    return JSON.parse(await fs.promises.readFile(file, 'utf8'));
  });

  ipcMain.handle('preview:listSources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
    return sources
      .filter(source => source.name && source.id)
      .map(source => ({ id: source.id, name: source.name, type: source.id.startsWith('screen:') ? 'screen' : 'window' }));
  });

  ipcMain.handle('preview:selectSource', (_event, sourceId) => {
    selectedCaptureSourceId = String(sourceId || '');
    return true;
  });

  ipcMain.handle('media:pick', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Import media into CTRL HQ',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media', extensions: ['mp4','mov','mkv','webm','avi','m4v','png','jpg','jpeg','gif','webp','bmp','mp3','wav','flac','m4a','aac','ogg'] },
        { name: 'All files', extensions: ['*'] }
      ]
    });
    if (result.canceled) return [];
    const rows = [];
    for (const filePath of result.filePaths) {
      try {
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile()) continue;
        rows.push({ path: filePath, name: path.basename(filePath), size: stat.size });
      } catch {}
    }
    return rows;
  });

  ipcMain.handle('media:relink', async (_event, currentPath) => {
    const result = await dialog.showOpenDialog({
      title: 'Locate moved media file',
      defaultPath: currentPath && path.dirname(String(currentPath)),
      properties: ['openFile'],
      filters: [
        { name: 'Media', extensions: ['mp4','mov','mkv','webm','avi','m4v','png','jpg','jpeg','gif','webp','bmp','mp3','wav','flac','m4a','aac','ogg'] },
        { name: 'All files', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return null;
    appendLog('info', 'Media reference relinked', { from: currentPath || '', to: filePath });
    return { path: filePath, name: path.basename(filePath), size: stat.size };
  });

  ipcMain.handle('media:exists', (_event, filePath) => {
    try { return fs.existsSync(String(filePath || '')); } catch { return false; }
  });

  ipcMain.handle('media:fileUrl', (_event, filePath) => {
    const value = String(filePath || '');
    if (!value || !fs.existsSync(value)) throw new Error('Media file could not be found.');
    return pathToFileURL(value).href;
  });

  ipcMain.handle('media:reveal', (_event, filePath) => {
    const value = String(filePath || '');
    if (!value || !fs.existsSync(value)) throw new Error('Media file could not be found.');
    shell.showItemInFolder(value);
    return true;
  });

  ipcMain.handle('twitch:device:start', async (_event, { clientId, scopes }) => {
    if (!clientId) throw new Error('Enter your Twitch Client ID first.');
    const scopeString = Array.isArray(scopes) ? scopes.join(' ') : String(scopes || '');
    const body = new URLSearchParams({ client_id: clientId, scopes: scopeString });
    const result = await jsonFetch('https://id.twitch.tv/oauth2/device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (!result.ok) throw new Error(result.data.message || `Twitch returned ${result.status}`);
    return result.data;
  });

  ipcMain.handle('twitch:device:poll', async (_event, { clientId, deviceCode, scopes }) => {
    const scopeString = Array.isArray(scopes) ? scopes.join(' ') : String(scopes || '');
    const body = new URLSearchParams({
      client_id: clientId,
      scopes: scopeString,
      device_code: deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
    });
    const result = await jsonFetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    });
    if (!result.ok) {
      if (result.data && result.data.message === 'authorization_pending') return { pending: true };
      return { pending: false, error: result.data?.message || `Twitch returned ${result.status}` };
    }
    setTwitchSecrets({
      accessToken: result.data.access_token,
      refreshToken: result.data.refresh_token,
      scopes: result.data.scope || scopes || [],
      expiresAt: Date.now() + Math.max(60, Number(result.data.expires_in || 14400)) * 1000
    });
    return { pending: false, connected: true, scopes: result.data.scope || [] };
  });

  ipcMain.handle('twitch:status', async (_event, { clientId }) => {
    try {
      const { validation } = await validTwitchToken(clientId);
      return { connected: true, login: validation.login, userId: validation.user_id, scopes: validation.scopes || [], expiresIn: validation.expires_in };
    } catch (error) {
      return { connected: false, error: error.message };
    }
  });

  ipcMain.handle('twitch:chat:start', async (event, { clientId, userId }) => {
    return twitchChat.start(String(clientId || ''), String(userId || ''), event.sender);
  });

  ipcMain.handle('twitch:chat:stop', () => {
    twitchChat.stop();
    return true;
  });

  ipcMain.handle('twitch:disconnect', () => {
    twitchChat.stop();
    clearTwitchSecrets();
    return true;
  });

  ipcMain.handle('twitch:api', async (_event, request = {}) => {
    const clientId = request.clientId;
    if (!clientId) throw new Error('Twitch Client ID is missing.');
    const { secrets } = await validTwitchToken(clientId);
    const base = 'https://api.twitch.tv/helix';
    const endpoint = String(request.path || '');
    if (!endpoint.startsWith('/')) throw new Error('Invalid Twitch API path.');
    const url = new URL(base + endpoint);
    const query = request.query || {};
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    }
    const options = {
      method: request.method || 'GET',
      headers: {
        'Client-Id': clientId,
        Authorization: `Bearer ${secrets.accessToken}`
      }
    };
    if (request.body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(request.body);
    }
    let result = await jsonFetch(url.toString(), options);
    if (result.status === 401 && secrets.refreshToken) {
      const refreshed = await refreshTwitchToken(clientId);
      options.headers.Authorization = `Bearer ${refreshed.accessToken}`;
      result = await jsonFetch(url.toString(), options);
    }
    if (!result.ok) throw new Error(result.data?.message || `Twitch returned ${result.status}`);
    return result.data;
  });

  ipcMain.handle('spotify:auth:start', async (_event, { clientId, scopes }) => {
    return startSpotifyAuth(clientId, scopes);
  });

  ipcMain.handle('spotify:status', async (_event, { clientId }) => {
    try {
      const playback = await spotifyApiRequest(clientId, '/me/player');
      const devices = await spotifyApiRequest(clientId, '/me/player/devices');
      const secrets = getSpotifySecrets();
      return {
        connected: true,
        scopes: secrets.scopes,
        playback: playback.status === 204 ? null : playback.data,
        devices: Array.isArray(devices.data?.devices) ? devices.data.devices : []
      };
    } catch (error) {
      return { connected: false, error: error.message };
    }
  });

  ipcMain.handle('spotify:disconnect', () => {
    clearSpotifySecrets();
    appendLog('info', 'Spotify disconnected');
    return true;
  });

  ipcMain.handle('spotify:control', async (_event, request = {}) => {
    const clientId = String(request.clientId || '');
    const action = String(request.action || '');
    const deviceId = String(request.deviceId || '');
    const deviceQuery = deviceId ? { device_id: deviceId } : {};
    if (action === 'play') return spotifyApiRequest(clientId, '/me/player/play', { method: 'PUT', query: deviceQuery });
    if (action === 'pause') return spotifyApiRequest(clientId, '/me/player/pause', { method: 'PUT', query: deviceQuery });
    if (action === 'next') return spotifyApiRequest(clientId, '/me/player/next', { method: 'POST', query: deviceQuery });
    if (action === 'previous') return spotifyApiRequest(clientId, '/me/player/previous', { method: 'POST', query: deviceQuery });
    if (action === 'seek') return spotifyApiRequest(clientId, '/me/player/seek', { method: 'PUT', query: { ...deviceQuery, position_ms: Math.max(0, Number(request.positionMs || 0)) } });
    if (action === 'volume') return spotifyApiRequest(clientId, '/me/player/volume', { method: 'PUT', query: { ...deviceQuery, volume_percent: Math.max(0, Math.min(100, Number(request.volume || 0))) } });
    if (action === 'shuffle') return spotifyApiRequest(clientId, '/me/player/shuffle', { method: 'PUT', query: { ...deviceQuery, state: request.state ? 'true' : 'false' } });
    if (action === 'repeat') {
      const mode = ['off','track','context'].includes(String(request.mode)) ? String(request.mode) : 'off';
      return spotifyApiRequest(clientId, '/me/player/repeat', { method: 'PUT', query: { ...deviceQuery, state: mode } });
    }
    if (action === 'transfer') {
      if (!deviceId) throw new Error('Choose a Spotify device first.');
      return spotifyApiRequest(clientId, '/me/player', { method: 'PUT', body: { device_ids: [deviceId], play: !!request.play } });
    }
    throw new Error('Unsupported Spotify playback action.');
  });

  ipcMain.handle('streamlabs:connect', async (_event, { host, port, token }) => {
    const supplied = String(token || '').trim();
    if (supplied) setSecureSecret('streamlabsToken', supplied);
    const secret = supplied || getSecureSecret('streamlabsToken');
    if (!secret) throw new Error('Paste the Streamlabs Remote Control token first.');
    return streamlabs.connect(host || '127.0.0.1', Number(port || 59650), secret);
  });

  ipcMain.handle('streamlabs:status', async () => {
    if (!streamlabs.connected) return { connected: false };
    return streamlabs.refresh();
  });

  ipcMain.handle('streamlabs:scene', async (_event, sceneId) => streamlabs.setScene(sceneId));
  ipcMain.handle('streamlabs:studio', async (_event, enabled) => streamlabs.setStudioMode(!!enabled));
  ipcMain.handle('streamlabs:take', async () => streamlabs.takeStudioTransition());
  ipcMain.handle('streamlabs:replay', async () => streamlabs.saveReplay());
  ipcMain.handle('streamlabs:sources', async () => streamlabs.listSources());
  ipcMain.handle('streamlabs:source:update', async (_event, { sourceId, patch }) => streamlabs.updateSource(sourceId, patch));
  ipcMain.handle('streamlabs:source:properties', async (_event, { sourceId, properties }) => streamlabs.updateSourceProperties(sourceId, properties));
  ipcMain.handle('streamlabs:source:visibility', async (_event, { sourceId, visible, sceneItemId }) => streamlabs.setSourceVisibility(sourceId, visible, sceneItemId));
  ipcMain.handle('streamlabs:source:openProperties', async (_event, sourceId) => streamlabs.openSourceProperties(sourceId));
  ipcMain.handle('streamlabs:disconnect', () => {
    streamlabs.close();
    return true;
  });
  ipcMain.handle('streamlabs:forget', () => {
    streamlabs.close();
    setSecureSecret('streamlabsToken', '');
    return true;
  });

  createWindow();
  app.on('activate' , () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { appQuitting = true; appendLog('info', 'CTRL HQ shutting down normally'); streamlabs.close(); twitchChat.stop(); });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
