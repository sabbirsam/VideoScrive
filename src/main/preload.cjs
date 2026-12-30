const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('host', {
  async call(channel, value) {
    const r = await ipcRenderer.invoke(channel, value);
    if (r && r.error) throw new Error(r.error);
    return r ? r.ok : undefined;
  },
  on(channel, fn) { if (['ai:text', 'ai:notice', 'job', 'app:closing', 'mcp:call', 'rec:cmd', 'rec:state', 'app:open'].includes(channel)) ipcRenderer.on(channel, (e, v) => fn(v)); },
  pathOf: (file) => webUtils.getPathForFile(file),
});
