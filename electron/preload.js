// electron/preload.js — bewusst minimal: keine Node-APIs im Renderer.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("lgosDesktop", {
  platform: process.platform,
  version: "1.0.0"
});
