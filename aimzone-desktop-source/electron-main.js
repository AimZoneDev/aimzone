"use strict";
const { app, BrowserWindow, shell } = require("electron");
const { fork } = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");

let localServer = null;
let mainWindow = null;
let currentUrl = null;
const PORT = 3210;
const LOCAL_URL = `http://127.0.0.1:${PORT}`;

function readConfig() {
  const configPath = path.join(app.getPath("userData"), "config.json");
  const bundledPath = path.join(__dirname, "app-config.json");
  try {
    if (!fs.existsSync(configPath)) {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      const bundled = fs.existsSync(bundledPath)
        ? JSON.parse(fs.readFileSync(bundledPath, "utf8"))
        : { serverUrl: "" };
      fs.writeFileSync(configPath, JSON.stringify(bundled, null, 2));
    }
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch (error) {
    console.error("Impossible de lire la configuration AIMZONE :", error);
    return { serverUrl: "" };
  }
}

function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const request = http.get(url, response => {
        response.resume();
        resolve();
      });
      request.on("error", () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error("Le serveur local AIMZONE ne démarre pas."));
        } else {
          setTimeout(check, 250);
        }
      });
      request.setTimeout(1000, () => request.destroy());
    };
    check();
  });
}

async function getAppUrl() {
  const config = readConfig();
  const remote = String(config.serverUrl || "").trim();
  if (remote) {
    const parsed = new URL(remote);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      throw new Error("L'adresse du serveur AIMZONE doit commencer par https:// ou http://");
    }
    return parsed.toString();
  }

  const dataDir = path.join(app.getPath("userData"), "data");
  const serverPath = path.join(__dirname, "server.js");
  localServer = fork(serverPath, [], {
    cwd: __dirname,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(PORT),
      DATA_DIR: dataDir,
      NODE_ENV: "development",
      SESSION_SECRET: "aimzone-local-" + app.getPath("userData")
    },
    stdio: "ignore"
  });
  localServer.on("exit", code => {
    if (code && !app.isQuitting) console.error(`Serveur AIMZONE arrêté (code ${code}).`);
  });
  await waitForServer(LOCAL_URL);
  return LOCAL_URL;
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#090d12",
    title: "AIMZONE",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith("https://")) shell.openExternal(target);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, target) => {
    const current = new URL(url);
    const next = new URL(target);
    if (next.origin !== current.origin) event.preventDefault();
  });
  mainWindow.loadURL(url);
  mainWindow.on("closed", () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  try {
    const url = await getAppUrl();
    currentUrl = url;
    createWindow(url);
  } catch (error) {
    console.error(error);
    const { dialog } = require("electron");
    dialog.showErrorBox("AIMZONE — démarrage impossible", `${error.message}\n\nRéessaie de lancer l'application. Si le problème continue, contacte le support AIMZONE.`);
    app.quit();
  }
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (localServer && !localServer.killed) localServer.kill();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && currentUrl) createWindow(currentUrl);
});
