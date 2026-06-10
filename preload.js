const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("audioJackTester", {
  platform: process.platform,
  listTtsVoices: () => ipcRenderer.invoke("tts:list-voices"),
  synthesizeSpeech: (request) => ipcRenderer.invoke("tts:synthesize", request)
});
