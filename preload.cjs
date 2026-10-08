const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ctrlhq', {
  native: true,
  info: () => ipcRenderer.invoke('native:info'),
  openExternal: (url) => ipcRenderer.invoke('native:openExternal', url),
  diagnostics: {
    log: (level, message, meta) => ipcRenderer.invoke('native:log', { level, message, meta }),
    openLogs: () => ipcRenderer.invoke('native:openLogs')
  },
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    configure: (token) => ipcRenderer.invoke('updates:configure', token),
    check: () => ipcRenderer.invoke('updates:check'),
    install: (version) => ipcRenderer.invoke('updates:install', { version }),
    onEvent: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('updates:event', handler);
      return () => ipcRenderer.removeListener('updates:event', handler);
    }
  },
  secrets: {
    get: (key) => ipcRenderer.invoke('native:secret:get', key),
    set: (key, value) => ipcRenderer.invoke('native:secret:set', { key, value })
  },
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    localConfigure: (settings) => ipcRenderer.invoke('ai:local:configure', settings),
    localBrowse: (kind) => ipcRenderer.invoke('ai:local:browse', kind),
    configure: (apiKey) => ipcRenderer.invoke('ai:configure', apiKey),
    probe: (filePath) => ipcRenderer.invoke('ai:probe', filePath),
    analyze: (payload) => ipcRenderer.invoke('ai:analyze', payload),
    transcript: (assetId) => ipcRenderer.invoke('ai:transcript', assetId),
    editorReference: (payload) => ipcRenderer.invoke('ai:editor:reference', payload),
    editorScan: (payload) => ipcRenderer.invoke('ai:editor:scan', payload),
    editorBrief: (payload) => ipcRenderer.invoke('ai:editor:brief', payload),
    editorMatch: (payload) => ipcRenderer.invoke('ai:editor:match', payload),
    editorCritique: (payload) => ipcRenderer.invoke('ai:editor:critique', payload),
    editorDirector: (payload) => ipcRenderer.invoke('ai:editor:director', payload),
    editorAssemble: (payload) => ipcRenderer.invoke('ai:editor:assemble', payload),
    onEvent: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('ai:event', handler);
      return () => ipcRenderer.removeListener('ai:event', handler);
    }
  },
  preview: {
    listSources: () => ipcRenderer.invoke('preview:listSources'),
    selectSource: (sourceId) => ipcRenderer.invoke('preview:selectSource', sourceId)
  },
  editing: {
    export: (payload) => ipcRenderer.invoke('edit:export', payload),
    resolve: (payload) => ipcRenderer.invoke('edit:resolve', payload)
  },
  media: {
    pickFiles: () => ipcRenderer.invoke('media:pick'),
    relink: (filePath) => ipcRenderer.invoke('media:relink', filePath),
    exists: (filePath) => ipcRenderer.invoke('media:exists', filePath),
    fileUrl: (filePath) => ipcRenderer.invoke('media:fileUrl', filePath),
    reveal: (filePath) => ipcRenderer.invoke('media:reveal', filePath)
  },
  streamlabs: {
    connect: (config) => ipcRenderer.invoke('streamlabs:connect', config),
    status: () => ipcRenderer.invoke('streamlabs:status'),
    setScene: (sceneId) => ipcRenderer.invoke('streamlabs:scene', sceneId),
    setStudioMode: (enabled) => ipcRenderer.invoke('streamlabs:studio', enabled),
    takeTransition: () => ipcRenderer.invoke('streamlabs:take'),
    saveReplay: () => ipcRenderer.invoke('streamlabs:replay'),
    sources: () => ipcRenderer.invoke('streamlabs:sources'),
    updateSource: (sourceId, patch) => ipcRenderer.invoke('streamlabs:source:update', { sourceId, patch }),
    updateSourceProperties: (sourceId, properties) => ipcRenderer.invoke('streamlabs:source:properties', { sourceId, properties }),
    setSourceVisibility: (sourceId, visible, sceneItemId = '') => ipcRenderer.invoke('streamlabs:source:visibility', { sourceId, visible, sceneItemId }),
    openSourceProperties: (sourceId) => ipcRenderer.invoke('streamlabs:source:openProperties', sourceId),
    disconnect: () => ipcRenderer.invoke('streamlabs:disconnect'),
    forget: () => ipcRenderer.invoke('streamlabs:forget')
  },
  spotify: {
    connect: (clientId, scopes) => ipcRenderer.invoke('spotify:auth:start', { clientId, scopes }),
    status: (clientId) => ipcRenderer.invoke('spotify:status', { clientId }),
    control: (request) => ipcRenderer.invoke('spotify:control', request),
    disconnect: () => ipcRenderer.invoke('spotify:disconnect')
  },
  twitch: {
    startDeviceAuth: (clientId, scopes) => ipcRenderer.invoke('twitch:device:start', { clientId, scopes }),
    pollDeviceAuth: (clientId, deviceCode, scopes) => ipcRenderer.invoke('twitch:device:poll', { clientId, deviceCode, scopes }),
    status: (clientId) => ipcRenderer.invoke('twitch:status', { clientId }),
    startChat: (clientId, userId) => ipcRenderer.invoke('twitch:chat:start', { clientId, userId }),
    stopChat: () => ipcRenderer.invoke('twitch:chat:stop'),
    onChatEvent: (callback) => {
      const handler = (_event, payload) => callback(payload);
      ipcRenderer.on('twitch:chat:event', handler);
      return () => ipcRenderer.removeListener('twitch:chat:event', handler);
    },
    disconnect: () => ipcRenderer.invoke('twitch:disconnect'),
    api: (request) => ipcRenderer.invoke('twitch:api', request)
  }
});
