const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("audioJackTester", {
  platform: process.platform
});
