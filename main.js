const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs/promises");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, ipcMain, session } = require("electron");

const TTS_TEXT_LIMIT = 500;
const DEFAULT_TTS_VOICE = "Samantha";
const NATURAL_TTS_VOICE_NAMES = new Set([
  "Aaron",
  "Alex",
  "Allison",
  "Ava",
  "Daniel",
  "Eddy",
  "Karen",
  "Moira",
  "Nicky",
  "Oliver",
  "Samantha",
  "Sandy",
  "Serena",
  "Susan",
  "Tessa",
  "Tom",
  "Victoria",
  "Zoe"
]);

function configureMediaPermissions() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media");
  });
}

function configureTtsHandlers() {
  ipcMain.handle("tts:list-voices", async () => {
    if (process.platform !== "darwin") {
      return [];
    }

    const result = await runCommand("/usr/bin/say", ["-v", "?"]);
    const englishVoices = parseSayVoices(result.stdout);
    const naturalVoices = englishVoices.filter((voice) => NATURAL_TTS_VOICE_NAMES.has(voice.name));
    return naturalVoices.length ? naturalVoices : englishVoices;
  });

  ipcMain.handle("tts:synthesize", async (event, request = {}) => {
    if (process.platform !== "darwin") {
      throw new Error("Native routed TTS is currently available on macOS only.");
    }

    const text = normalizeTtsText(request.text);
    const voice = normalizeVoiceName(request.voice) || DEFAULT_TTS_VOICE;
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "audio-jack-tts-"));
    const aiffPath = path.join(tempDir, "speech.aiff");
    const wavPath = path.join(tempDir, "speech.wav");

    try {
      await runCommand("/usr/bin/say", ["-v", voice, "-o", aiffPath], {
        input: text,
        timeoutMs: 45000
      });
      await runCommand("/usr/bin/afconvert", ["-f", "WAVE", "-d", "LEI16@22050", aiffPath, wavPath], {
        timeoutMs: 20000
      });

      const wav = await fs.readFile(wavPath);
      return {
        mimeType: "audio/wav",
        base64: wav.toString("base64"),
        voice
      };
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
}

function normalizeTtsText(text) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();

  if (!normalized) {
    throw new Error("Enter text before playing TTS.");
  }

  return normalized.slice(0, TTS_TEXT_LIMIT);
}

function normalizeVoiceName(voice) {
  const normalized = String(voice || "").trim();

  if (!normalized || normalized.length > 80 || /[\r\n]/.test(normalized)) {
    return "";
  }

  return normalized;
}

function parseSayVoices(output) {
  return output
    .split("\n")
    .map((line) => line.match(/^(.+?)\s+([a-z]{2}_[A-Z]{2})\s+#\s*(.*)$/))
    .filter(Boolean)
    .map((match) => ({
      name: match[1].trim(),
      locale: match[2],
      sample: match[3].trim()
    }))
    .filter((voice) => voice.locale.startsWith("en_"));
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"]
    });
    const stdout = [];
    const stderr = [];
    let finished = false;
    const timeout = setTimeout(() => {
      finished = true;
      child.kill("SIGKILL");
      reject(new Error(`${path.basename(command)} timed out.`));
    }, options.timeoutMs || 15000);

    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", (error) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timeout);
      const stdoutText = Buffer.concat(stdout).toString("utf8");
      const stderrText = Buffer.concat(stderr).toString("utf8").trim();

      if (code !== 0) {
        reject(new Error(stderrText || `${path.basename(command)} exited with code ${code}.`));
        return;
      }

      resolve({ stdout: stdoutText, stderr: stderrText });
    });

    if (options.input) {
      child.stdin.end(options.input);
    } else {
      child.stdin.end();
    }
  });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 820,
    minHeight: 680,
    title: "Audio Jack Tester",
    backgroundColor: "#f7f4ef",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

app.whenReady().then(() => {
  configureMediaPermissions();
  configureTtsHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
