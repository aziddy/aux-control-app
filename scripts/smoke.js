"use strict";

const path = require("node:path");
const { app, BrowserWindow, session } = require("electron");

const rendererPath = path.join(__dirname, "..", "renderer", "index.html");
const preloadPath = path.join(__dirname, "smoke-preload.js");

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor(check, timeoutMs = 3000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (await check()) {
      return;
    }

    await wait(50);
  }

  throw new Error("Timed out waiting for renderer smoke condition.");
}

function configureMediaPermissions() {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === "media");
  });
}

async function runSmokeTest() {
  configureMediaPermissions();

  const window = new BrowserWindow({
    width: 980,
    height: 760,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: false,
      nodeIntegration: false,
      sandbox: false
    }
  });

  await window.loadFile(rendererPath);

  await waitFor(async () => {
    return window.webContents.executeJavaScript(
      "document.querySelectorAll('#inputDevice option').length === 2 && document.querySelectorAll('#outputDevice option').length === 2 && document.querySelectorAll('#listenInputDevice option').length === 2 && document.querySelectorAll('#listenOutputDevice option').length === 2 && document.querySelectorAll('#ttsVoice option').length === 2"
    );
  });

  const snapshot = await window.webContents.executeJavaScript(`(() => ({
    title: document.querySelector('h1')?.textContent,
    safetyNote: document.querySelector('.status-note')?.textContent.trim(),
    deviceSummary: document.querySelector('#deviceSummary')?.textContent,
    inputOptions: Array.from(document.querySelectorAll('#inputDevice option')).map((option) => option.textContent),
    outputOptions: Array.from(document.querySelectorAll('#outputDevice option')).map((option) => option.textContent),
    toneRoute: document.querySelector('#toneRoute')?.textContent,
    ttsRoute: document.querySelector('#ttsRoute')?.textContent,
    ttsCharacterCount: document.querySelector('#ttsCharacterCount')?.value,
    ttsVoice: document.querySelector('#ttsVoice')?.value,
    playTtsDisabled: document.querySelector('#playTts')?.disabled,
    listenInputValue: document.querySelector('#listenInputDevice')?.value,
    listenOutputValue: document.querySelector('#listenOutputDevice')?.value,
    listenRoute: document.querySelector('#listenRoute')?.textContent,
    listenDiagnosticHidden: document.querySelector('#listenDiagnostic')?.hidden,
    listenDisabled: document.querySelector('#toggleListen')?.disabled,
    passthroughRoute: document.querySelector('#passthroughRoute')?.textContent,
    playToneDisabled: document.querySelector('#playTone')?.disabled,
    monitorDisabled: document.querySelector('#toggleMonitor')?.disabled,
    passthroughDisabled: document.querySelector('#togglePassthrough')?.disabled
  }))()`);

  const failures = [];

  if (snapshot.title !== "Audio Jack Tester") {
    failures.push("missing app title");
  }

  if (!snapshot.safetyNote.includes("does not change your system audio")) {
    failures.push("missing persistent system-audio safety note");
  }

  if (snapshot.deviceSummary !== "2 inputs and 2 outputs available.") {
    failures.push(`unexpected device summary: ${snapshot.deviceSummary}`);
  }

  if (!snapshot.inputOptions.includes("Built-in Microphone") || !snapshot.inputOptions.includes("External Jack Microphone")) {
    failures.push("input devices were not populated with readable labels");
  }

  if (!snapshot.outputOptions.includes("MacBook Speakers") || !snapshot.outputOptions.includes("Headphones")) {
    failures.push("output devices were not populated with readable labels");
  }

  if (!snapshot.toneRoute.includes("MacBook Speakers only")) {
    failures.push("tone route does not target the selected output");
  }

  if (!snapshot.ttsRoute.includes("MacBook Speakers only")) {
    failures.push("TTS route does not target the selected output");
  }

  if (snapshot.ttsCharacterCount !== "0/500") {
    failures.push("unexpected initial TTS character count");
  }

  if (snapshot.ttsVoice !== "Samantha") {
    failures.push(`unexpected default TTS voice: ${snapshot.ttsVoice}`);
  }

  if (!snapshot.playTtsDisabled) {
    failures.push("TTS play should be disabled until text is entered");
  }

  if (snapshot.listenInputValue !== "input-jack" || snapshot.listenOutputValue !== "output-speakers") {
    failures.push(`unexpected listen defaults: ${snapshot.listenInputValue} to ${snapshot.listenOutputValue}`);
  }

  if (!snapshot.listenRoute.includes("External Jack Microphone plays through MacBook Speakers")) {
    failures.push("listen route does not show external input to Mac speakers routing");
  }

  if (!snapshot.listenDiagnosticHidden) {
    failures.push("listen diagnostic should stay hidden when an external input is selected");
  }

  if (!snapshot.passthroughRoute.includes("Built-in Microphone plays only through MacBook Speakers")) {
    failures.push("passthrough route does not show selected input-to-output routing");
  }

  if (snapshot.playToneDisabled || snapshot.monitorDisabled || snapshot.listenDisabled || snapshot.passthroughDisabled) {
    failures.push("expected audio controls to be enabled with mocked devices");
  }

  if (failures.length > 0) {
    throw new Error(failures.join("; "));
  }

  await window.webContents.executeJavaScript(`(() => {
    window.__lastAudioSinkId = null;
    window.__lastPlayedAudio = false;
    window.__lastUserMediaConstraints = null;
    document.querySelector('#toggleListen').click();
  })()`);

  await waitFor(async () => {
    return window.webContents.executeJavaScript(
      "window.__lastUserMediaConstraints?.audio?.deviceId?.exact === 'input-jack' && window.__lastAudioSinkId === 'output-speakers' && window.__lastPlayedAudio === true"
    );
  });

  const listenSnapshot = await window.webContents.executeJavaScript(`(() => ({
    buttonText: document.querySelector('#toggleListen')?.textContent,
    route: document.querySelector('#listenRoute')?.textContent,
    sinkId: window.__lastAudioSinkId,
    inputId: window.__lastUserMediaConstraints?.audio?.deviceId?.exact
  }))()`);

  if (listenSnapshot.buttonText !== "Stop listening") {
    throw new Error(`external listening did not enter active state: ${listenSnapshot.buttonText}`);
  }

  if (listenSnapshot.inputId !== "input-jack" || listenSnapshot.sinkId !== "output-speakers") {
    throw new Error(`external listening routed incorrectly: ${listenSnapshot.inputId} to ${listenSnapshot.sinkId}`);
  }

  await window.webContents.executeJavaScript("document.querySelector('#toggleListen').click()");

  await window.webContents.executeJavaScript(`(() => {
    const textArea = document.querySelector('#ttsText');
    textArea.value = 'Hello from the audio jack tester.';
    textArea.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#playTts').click();
  })()`);

  await waitFor(async () => {
    return window.webContents.executeJavaScript(
      "window.__lastTtsRequest?.voice === 'Samantha' && window.__lastAudioSinkId === 'output-speakers' && window.__lastPlayedAudio === true"
    );
  });

  const ttsSnapshot = await window.webContents.executeJavaScript(`(() => ({
    characterCount: document.querySelector('#ttsCharacterCount')?.value,
    progress: document.querySelector('#ttsProgress')?.value,
    requestText: window.__lastTtsRequest?.text,
    requestVoice: window.__lastTtsRequest?.voice,
    sinkId: window.__lastAudioSinkId
  }))()`);

  if (ttsSnapshot.characterCount !== "33/500") {
    throw new Error(`unexpected TTS character count after typing: ${ttsSnapshot.characterCount}`);
  }

  if (ttsSnapshot.sinkId !== "output-speakers") {
    throw new Error(`TTS audio was not routed to selected output: ${ttsSnapshot.sinkId}`);
  }

  if (ttsSnapshot.requestText !== "Hello from the audio jack tester." || ttsSnapshot.requestVoice !== "Samantha") {
    throw new Error("TTS did not request the expected native voice synthesis.");
  }

  await window.webContents.executeJavaScript(`(() => {
    document.querySelector('#stopTts').click();
    window.__setSmokeDevices([
      {
        deviceId: 'input-built-in',
        groupId: 'group-built-in',
        kind: 'audioinput',
        label: 'Built-in Microphone'
      },
      {
        deviceId: 'output-speakers',
        groupId: 'group-built-in',
        kind: 'audiooutput',
        label: 'MacBook Speakers'
      }
    ]);
    document.querySelector('#refreshDevices').click();
  })()`);

  await waitFor(async () => {
    return window.webContents.executeJavaScript(
      "document.querySelectorAll('#listenInputDevice option').length === 1 && document.querySelector('#listenInputDevice')?.value === 'input-built-in' && document.querySelector('#listenDiagnostic')?.hidden === false"
    );
  });

  const diagnosticText = await window.webContents.executeJavaScript("document.querySelector('#listenDiagnostic')?.textContent || ''");

  if (!diagnosticText.includes("TRS cable") || !diagnosticText.includes("USB audio input")) {
    throw new Error(`listen diagnostic does not explain the TRS input limitation: ${diagnosticText}`);
  }

  console.log("Smoke passed: renderer loaded, devices populated, and routed-audio controls enabled, including TTS and external listening.");
}

app.whenReady()
  .then(runSmokeTest)
  .then(() => {
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
