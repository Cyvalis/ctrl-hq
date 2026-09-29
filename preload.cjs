const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ctrlhq', {
  native: true,
  info: () => ipcRenderer.invoke('native:info'),
  openExternal: (url) => ipcRenderer.invoke('native:openExternal', url),
  streamlabs: {
    connect: (config) => ipcRenderer.invoke('streamlabs:connect', config),
    status: () => ipcRenderer.invoke('streamlabs:status'),
    setScene: (sceneId) => ipcRenderer.invoke('streamlabs:scene', sceneId),
    saveReplay: () => ipcRenderer.invoke('streamlabs:replay'),
    disconnect: () => ipcRenderer.invoke('streamlabs:disconnect'),
    forget: () => ipcRenderer.invoke('streamlabs:forget')
  },
  twitch: {
    startDeviceAuth: (clientId, scopes) => ipcRenderer.invoke('twitch:device:start', { clientId, scopes }),
    pollDeviceAuth: (clientId, deviceCode, scopes) => ipcRenderer.invoke('twitch:device:poll', { clientId, deviceCode, scopes }),
    status: (clientId) => ipcRenderer.invoke('twitch:status', { clientId }),
    disconnect: () => ipcRenderer.invoke('twitch:disconnect'),
    api: (request) => ipcRenderer.invoke('twitch:api', request)
  }
});
