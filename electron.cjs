const { app, BrowserWindow, shell, ipcMain, safeStorage, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const SockJS = require('sockjs-client');

let secureCache = null;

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
    const [scenes, activeSceneId, model] = await Promise.all([
      this.request('ScenesService', 'getScenes'),
      this.request('ScenesService', 'activeSceneId'),
      this.request('StreamingService', 'getModel')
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
      replay: replayBufferStatus !== 'offline'
    };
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
  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#080a0e',
    title: 'CTRL HQ',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, 'CTRL-HQ-Preview.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  ipcMain.handle('native:info', () => ({
    platform: process.platform,
    version: app.getVersion(),
    secureStorage: safeStorage.isEncryptionAvailable()
  }));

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

  ipcMain.handle('twitch:disconnect', () => {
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

app.on('before-quit', () => streamlabs.close());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
