import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kontoret", {
  isElectron: true,
  getConfig: () => ipcRenderer.invoke("kontoret:get-config"),
  pickAudioFiles: () => ipcRenderer.invoke("kontoret:pick-audio"),
  readLocalFile: (filePath: string) => ipcRenderer.invoke("kontoret:read-file", filePath),
  listJukeboxFolder: () => ipcRenderer.invoke("kontoret:list-jukebox"),
  watchWorkspace: () => ipcRenderer.invoke("kontoret:watch-workspace"),
  onBridgeEvent: (cb: (event: unknown) => void) => {
    const listener = (_evt: unknown, event: unknown) => cb(event);
    ipcRenderer.on("kontoret:bridge-event", listener);
    return () => ipcRenderer.removeListener("kontoret:bridge-event", listener);
  },
  sendGrokPrompt: (payload: unknown) => ipcRenderer.invoke("kontoret:grok-prompt", payload),
  writeClaudeNote: (deskId: string, note: string) =>
    ipcRenderer.invoke("kontoret:claude-note", deskId, note),
});
