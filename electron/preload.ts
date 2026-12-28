import { contextBridge, ipcRenderer } from "electron";

const call = (name: string) => (arg?: unknown) => ipcRenderer.invoke(`kontoret:${name}`, arg);

contextBridge.exposeInMainWorld("kontoret", {
  getState: call("get-state"),
  deskDetail: call("desk-detail"),
  createTask: call("task-create"),
  reroute: call("task-reroute"),
  cancel: call("task-cancel"),
  accept: call("task-accept"),
  seen: call("task-seen"),
  answer: call("task-answer"),
  decide: call("approval-decide"),
  handoff: call("handoff"),
  openFolder: call("open-desk-folder"),
  play: call("play"),
  submitted: call("submitted"),
  grokDone: call("grok-done"),
  grokCopy: call("grok-copy"),
  openWorkshop: call("workshop"),
  openConfig: call("config-open"),
  reloadConfig: call("config-reload"),
  setGrok: call("grok-capacity"),
  runNow: call("task-now"),
  audit: call("guardian-audit"),
  claudeSetup: call("claude-setup"),
  claudeRecheck: call("claude-recheck"),
  pickAudio: call("pick-audio"),
  listJukebox: call("list-jukebox"),
  readAudio: call("read-audio"),
  systemStats: call("system-stats"),
  onState: (cb: (s: unknown) => void) => {
    const f = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on("kontoret:state", f);
    return () => ipcRenderer.removeListener("kontoret:state", f);
  },
});
