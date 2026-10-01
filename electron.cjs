const { app, BrowserWindow, shell, ipcMain, safeStorage, dialog, desktopCapturer, session, screen } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const SockJS = require('sockjs-client');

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
      throw new Error('Reconnect Twitch and approve the chat permission first.');
    }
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
          try {
            const result = await jsonFetch('https://api.twitch.tv/helix/eventsub/subscriptions', {
              method: 'POST',
              headers: {
                'Client-Id': this.clientId,
                Authorization: `Bearer ${secrets.accessToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                type: 'channel.chat.message',
                version: '1',
                condition: { broadcaster_user_id: this.userId, user_id: this.userId },
                transport: { method: 'websocket', session_id: sessionId }
              })
            });
            if (!result.ok) throw new Error(result.data?.message || `Twitch returned ${result.status}`);
          } catch (error) {
            this.emit('error', { message: error.message || 'Could not subscribe to Twitch chat.' });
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
      if (type === 'notification' && msg?.metadata?.subscription_type === 'channel.chat.message') {
        const e = msg?.payload?.event || {};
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
    title: 'CTRL HQ',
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
  appendLog('info', `CTRL HQ ${app.getVersion()} window created`);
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

  ipcMain.handle('native:secret:get', (_event, key) => {
    const allowed = new Set(['obsPassword', 'youtubeApiKey']);
    if (!allowed.has(String(key))) throw new Error('Unsupported secure setting.');
    return getSecureSecret(String(key));
  });

  ipcMain.handle('native:secret:set', (_event, { key, value }) => {
    const allowed = new Set(['obsPassword', 'youtubeApiKey']);
    if (!allowed.has(String(key))) throw new Error('Unsupported secure setting.');
    setSecureSecret(String(key), String(value || ''));
    return true;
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
