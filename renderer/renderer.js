"use strict";

const elements = {
  inputDevice: document.getElementById("inputDevice"),
  outputDevice: document.getElementById("outputDevice"),
  refreshDevices: document.getElementById("refreshDevices"),
  deviceSummary: document.getElementById("deviceSummary"),
  toneRoute: document.getElementById("toneRoute"),
  playTone: document.getElementById("playTone"),
  frequency: document.getElementById("frequency"),
  frequencyValue: document.getElementById("frequencyValue"),
  toneVolume: document.getElementById("toneVolume"),
  toneVolumeValue: document.getElementById("toneVolumeValue"),
  toggleMonitor: document.getElementById("toggleMonitor"),
  inputMeterFill: document.getElementById("inputMeterFill"),
  inputLevelText: document.getElementById("inputLevelText"),
  togglePassthrough: document.getElementById("togglePassthrough"),
  feedbackWarning: document.getElementById("feedbackWarning"),
  passthroughRoute: document.getElementById("passthroughRoute"),
  passthroughGain: document.getElementById("passthroughGain"),
  passthroughGainValue: document.getElementById("passthroughGainValue"),
  toggleMute: document.getElementById("toggleMute"),
  passthroughMeterFill: document.getElementById("passthroughMeterFill"),
  passthroughLevelText: document.getElementById("passthroughLevelText"),
  appStatus: document.getElementById("appStatus")
};

const state = {
  audioContext: null,
  permissionRequested: false,
  tonePlaying: false,
  monitor: createEmptyMonitorState(),
  passthrough: createEmptyPassthroughState()
};

function createEmptyMonitorState() {
  return {
    stream: null,
    source: null,
    analyser: null,
    rafId: 0
  };
}

function createEmptyPassthroughState() {
  return {
    stream: null,
    audioElement: null,
    source: null,
    analyser: null,
    rafId: 0,
    muted: false,
    pinnedSince: 0,
    stopping: false
  };
}

function hasMediaDeviceSupport() {
  return Boolean(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices && navigator.mediaDevices.getUserMedia);
}

function setStatus(message) {
  elements.appStatus.textContent = message;
}

function setError(message, error) {
  const detail = error && error.message ? ` ${error.message}` : "";
  elements.appStatus.textContent = `${message}${detail}`;
}

function getAudioContext() {
  if (!state.audioContext) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    state.audioContext = new AudioContextCtor();
  }

  return state.audioContext;
}

async function resumeAudioContext() {
  const audioContext = getAudioContext();

  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }

  return audioContext;
}

function getSelectedInputId() {
  return elements.inputDevice.value;
}

function getSelectedOutputId() {
  return elements.outputDevice.value;
}

function getSelectedInputLabel() {
  return elements.inputDevice.selectedOptions[0]?.textContent || "selected input";
}

function getSelectedOutputLabel() {
  return elements.outputDevice.selectedOptions[0]?.textContent || "selected output";
}

function hasSelectedDevices() {
  return Boolean(getSelectedInputId() && getSelectedOutputId());
}

function updateSliderLabels() {
  elements.frequencyValue.value = `${elements.frequency.value} Hz`;
  elements.toneVolumeValue.value = `${elements.toneVolume.value}%`;
  elements.passthroughGainValue.value = `${elements.passthroughGain.value}%`;
}

function setControlsEnabled() {
  const canUseInput = Boolean(getSelectedInputId());
  const canUseOutput = Boolean(getSelectedOutputId());
  const sinkSupported = "setSinkId" in HTMLMediaElement.prototype;

  elements.playTone.disabled = !canUseOutput || !sinkSupported || state.tonePlaying;
  elements.toggleMonitor.disabled = !canUseInput;
  elements.togglePassthrough.disabled = !canUseInput || !canUseOutput || !sinkSupported;

  if (!sinkSupported) {
    setStatus("This Chromium runtime does not expose setSinkId, so direct output routing is unavailable.");
  }
}

async function requestMicPermissionForLabels() {
  if (state.permissionRequested) {
    return;
  }

  state.permissionRequested = true;
  setStatus("Requesting microphone permission so device names can be shown...");

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stopStream(stream);
    setStatus("Microphone permission granted. Device names refreshed.");
  } catch (error) {
    setError("Microphone permission was not granted. Device names may stay generic.", error);
  }
}

async function refreshDevices(options = {}) {
  if (!hasMediaDeviceSupport()) {
    setStatus("Media device APIs are unavailable in this runtime.");
    return;
  }

  try {
    const previousInputId = getSelectedInputId();
    const previousOutputId = getSelectedOutputId();
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((device) => device.kind === "audioinput");
    const outputs = devices.filter((device) => device.kind === "audiooutput");
    const labelsMissing = devices.some((device) => !device.label);

    if (options.requestPermissionIfNeeded && labelsMissing && inputs.length > 0) {
      await requestMicPermissionForLabels();
      return refreshDevices();
    }

    renderDeviceOptions(elements.inputDevice, inputs, "Input");
    renderDeviceOptions(elements.outputDevice, outputs, "Output");

    const inputChanged = Boolean(previousInputId && previousInputId !== getSelectedInputId());
    const outputChanged = Boolean(previousOutputId && previousOutputId !== getSelectedOutputId());

    if (inputChanged && state.monitor.stream) {
      stopInputMonitor("Selected input changed or was disconnected. Monitor stopped.");
    }

    if ((inputChanged || outputChanged) && state.passthrough.stream) {
      stopPassthrough("Selected passthrough device changed or was disconnected. Passthrough stopped.");
    }

    updateRouteCopy();
    setControlsEnabled();

    elements.deviceSummary.textContent = `${inputs.length} input${inputs.length === 1 ? "" : "s"} and ${outputs.length} output${outputs.length === 1 ? "" : "s"} available.`;

    if (!inputs.length || !outputs.length) {
      setStatus("Connect an input and output device, then refresh.");
    } else if (!labelsMissing) {
      setStatus("Devices refreshed.");
    }
  } catch (error) {
    setError("Could not enumerate audio devices.", error);
  }
}

function renderDeviceOptions(selectElement, devices, labelPrefix) {
  const previousValue = selectElement.value;
  selectElement.replaceChildren();

  if (devices.length === 0) {
    const option = new Option(`No ${labelPrefix.toLowerCase()} devices found`, "");
    selectElement.add(option);
    return;
  }

  devices.forEach((device, index) => {
    const label = device.label || `${labelPrefix} ${index + 1} (permission needed)`;
    selectElement.add(new Option(label, device.deviceId));
  });

  const previousStillExists = devices.some((device) => device.deviceId === previousValue);
  selectElement.value = previousStillExists ? previousValue : devices[0].deviceId;
}

function updateRouteCopy() {
  const outputLabel = getSelectedOutputLabel();
  const inputLabel = getSelectedInputLabel();

  elements.toneRoute.textContent = getSelectedOutputId()
    ? `Tone route: ${outputLabel} only.`
    : "Tone route: select an output device.";

  elements.passthroughRoute.textContent = hasSelectedDevices()
    ? `${inputLabel} plays only through ${outputLabel}.`
    : "Select an input and output device.";
}

async function setAudioSink(audioElement, deviceId) {
  if (typeof audioElement.setSinkId !== "function") {
    throw new Error("setSinkId is not supported in this runtime.");
  }

  await audioElement.setSinkId(deviceId);
}

async function playTestTone() {
  const outputDeviceId = getSelectedOutputId();

  if (!outputDeviceId || state.tonePlaying) {
    return;
  }

  state.tonePlaying = true;
  setControlsEnabled();
  elements.playTone.textContent = "Playing...";
  setStatus(`Playing ${elements.frequency.value} Hz through ${getSelectedOutputLabel()} only.`);

  let audioElement = null;
  let destination = null;
  let oscillator = null;
  let gainNode = null;

  try {
    const audioContext = await resumeAudioContext();
    destination = audioContext.createMediaStreamDestination();
    oscillator = audioContext.createOscillator();
    gainNode = audioContext.createGain();
    const durationSeconds = 1;
    const fadeSeconds = 0.03;
    const now = audioContext.currentTime;
    const volume = Number(elements.toneVolume.value) / 100;

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(Number(elements.frequency.value), now);

    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(volume, now + fadeSeconds);
    gainNode.gain.setValueAtTime(volume, now + durationSeconds - fadeSeconds);
    gainNode.gain.linearRampToValueAtTime(0, now + durationSeconds);

    oscillator.connect(gainNode);
    gainNode.connect(destination);

    audioElement = new Audio();
    audioElement.srcObject = destination.stream;
    audioElement.volume = 1;
    await setAudioSink(audioElement, outputDeviceId);
    await audioElement.play();

    oscillator.start(now);
    oscillator.stop(now + durationSeconds);

    await wait(durationSeconds * 1000 + 120);
    stopStream(destination.stream);
    audioElement.pause();
    audioElement.srcObject = null;
    oscillator.disconnect();
    gainNode.disconnect();
    setStatus(`Tone finished on ${getSelectedOutputLabel()}.`);
  } catch (error) {
    if (audioElement) {
      audioElement.pause();
      audioElement.srcObject = null;
    }

    stopStream(destination?.stream);
    disconnectNode(oscillator);
    disconnectNode(gainNode);
    setError("Could not play the routed test tone.", error);
  } finally {
    state.tonePlaying = false;
    elements.playTone.textContent = "Play test tone";
    setControlsEnabled();
  }
}

async function getExactInputStream() {
  const inputDeviceId = getSelectedInputId();

  if (!inputDeviceId) {
    throw new Error("Select an input device first.");
  }

  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: { exact: inputDeviceId },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    }
  });
}

async function toggleInputMonitor() {
  if (state.monitor.stream) {
    stopInputMonitor("Input monitor stopped.");
    return;
  }

  let stream = null;
  let source = null;
  let analyser = null;

  try {
    await resumeAudioContext();
    stream = await getExactInputStream();
    const audioContext = getAudioContext();
    source = audioContext.createMediaStreamSource(stream);
    analyser = audioContext.createAnalyser();

    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.85;
    source.connect(analyser);

    state.monitor = {
      stream,
      source,
      analyser,
      rafId: 0
    };

    elements.toggleMonitor.textContent = "Stop input monitor";
    elements.toggleMonitor.classList.add("is-active");
    startMeterLoop({
      analyser,
      fillElement: elements.inputMeterFill,
      textElement: elements.inputLevelText,
      shouldContinue: () => Boolean(state.monitor.stream),
      setRafId: (rafId) => {
        state.monitor.rafId = rafId;
      }
    });
    setStatus(`Monitoring ${getSelectedInputLabel()}. No playback is active.`);
  } catch (error) {
    disconnectNode(source);
    disconnectNode(analyser);
    stopStream(stream);
    stopInputMonitor();
    setError("Could not start input monitoring.", error);
  }
}

function stopInputMonitor(message) {
  cancelAnimationFrame(state.monitor.rafId);
  disconnectNode(state.monitor.source);
  disconnectNode(state.monitor.analyser);
  stopStream(state.monitor.stream);
  state.monitor = createEmptyMonitorState();
  elements.inputMeterFill.style.width = "0%";
  elements.inputLevelText.value = "0% (-inf dB)";
  elements.toggleMonitor.textContent = "Start input monitor";
  elements.toggleMonitor.classList.remove("is-active");

  if (message) {
    setStatus(message);
  }
}

async function togglePassthrough() {
  if (state.passthrough.stream) {
    stopPassthrough("Passthrough stopped.");
    return;
  }

  let stream = null;
  let source = null;
  let analyser = null;
  let audioElement = null;
  const muted = state.passthrough.muted;

  try {
    await resumeAudioContext();
    stream = await getExactInputStream();
    const audioContext = getAudioContext();
    source = audioContext.createMediaStreamSource(stream);
    analyser = audioContext.createAnalyser();
    audioElement = new Audio();

    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.75;
    source.connect(analyser);

    audioElement.srcObject = stream;
    audioElement.volume = getPassthroughVolume();
    audioElement.muted = muted;
    await setAudioSink(audioElement, getSelectedOutputId());
    await audioElement.play();

    state.passthrough = {
      stream,
      audioElement,
      source,
      analyser,
      rafId: 0,
      muted,
      pinnedSince: 0,
      stopping: false
    };

    elements.feedbackWarning.hidden = false;
    elements.togglePassthrough.textContent = "Stop routing";
    elements.togglePassthrough.classList.add("is-active");
    startMeterLoop({
      analyser,
      fillElement: elements.passthroughMeterFill,
      textElement: elements.passthroughLevelText,
      onLevel: handlePassthroughLevel,
      shouldContinue: () => Boolean(state.passthrough.stream && state.passthrough.analyser === analyser),
      setRafId: (rafId) => {
        state.passthrough.rafId = rafId;
      }
    });
    setStatus(`${getSelectedInputLabel()} is routed to ${getSelectedOutputLabel()} only.`);
  } catch (error) {
    if (audioElement) {
      audioElement.pause();
      audioElement.srcObject = null;
    }

    disconnectNode(source);
    disconnectNode(analyser);
    stopStream(stream);
    stopPassthrough();
    setError("Could not start input-to-output routing.", error);
  }
}

function stopPassthrough(message) {
  cancelAnimationFrame(state.passthrough.rafId);

  if (state.passthrough.audioElement) {
    state.passthrough.audioElement.pause();
    state.passthrough.audioElement.srcObject = null;
  }

  disconnectNode(state.passthrough.source);
  disconnectNode(state.passthrough.analyser);
  stopStream(state.passthrough.stream);
  const muted = state.passthrough.muted;
  state.passthrough = createEmptyPassthroughState();
  state.passthrough.muted = muted;

  elements.passthroughMeterFill.style.width = "0%";
  elements.passthroughLevelText.value = "0% (-inf dB)";
  elements.feedbackWarning.hidden = true;
  elements.togglePassthrough.textContent = "Route input to output";
  elements.togglePassthrough.classList.remove("is-active");

  if (message) {
    setStatus(message);
  }
}

function getPassthroughVolume() {
  return Number(elements.passthroughGain.value) / 100;
}

function updatePassthroughGain() {
  updateSliderLabels();

  if (state.passthrough.audioElement) {
    state.passthrough.audioElement.volume = getPassthroughVolume();
  }
}

function togglePassthroughMute() {
  state.passthrough.muted = !state.passthrough.muted;
  elements.toggleMute.textContent = state.passthrough.muted ? "Unmute" : "Mute";
  elements.toggleMute.setAttribute("aria-pressed", String(state.passthrough.muted));
  elements.toggleMute.classList.toggle("is-muted", state.passthrough.muted);

  if (state.passthrough.audioElement) {
    state.passthrough.audioElement.muted = state.passthrough.muted;
  }

  setStatus(state.passthrough.muted ? "Passthrough muted." : "Passthrough unmuted.");
}

function handlePassthroughLevel(level) {
  if (!state.passthrough.stream || state.passthrough.stopping) {
    return;
  }

  const now = performance.now();

  if (level >= 98) {
    if (!state.passthrough.pinnedSince) {
      state.passthrough.pinnedSince = now;
    }

    if (now - state.passthrough.pinnedSince > 1700) {
      state.passthrough.stopping = true;
      stopPassthrough("Passthrough auto-stopped because input level stayed at maximum.");
    }

    return;
  }

  state.passthrough.pinnedSince = 0;
}

function startMeterLoop({ analyser, fillElement, textElement, onLevel, shouldContinue, setRafId }) {
  const buffer = new Uint8Array(analyser.fftSize);

  const draw = () => {
    if (shouldContinue && !shouldContinue()) {
      return;
    }

    analyser.getByteTimeDomainData(buffer);
    const reading = getLevelReading(buffer);

    fillElement.style.width = `${reading.level}%`;
    textElement.value = `${Math.round(reading.level)}% (${reading.dbText})`;

    if (onLevel) {
      onLevel(reading.level);
    }

    if (!shouldContinue || shouldContinue()) {
      setRafId(requestAnimationFrame(draw));
    }
  };

  draw();
}

function getLevelReading(buffer) {
  let sumSquares = 0;

  for (const sample of buffer) {
    const centered = (sample - 128) / 128;
    sumSquares += centered * centered;
  }

  const rms = Math.sqrt(sumSquares / buffer.length);
  const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  const clampedDb = Number.isFinite(db) ? Math.max(-80, Math.min(0, db)) : -80;
  const level = Math.max(0, Math.min(100, ((clampedDb + 80) / 80) * 100));

  return {
    level,
    dbText: Number.isFinite(db) ? `${db.toFixed(1)} dB` : "-inf dB"
  };
}

function stopStream(stream) {
  if (!stream) {
    return;
  }

  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function disconnectNode(node) {
  if (!node) {
    return;
  }

  try {
    node.disconnect();
  } catch (error) {
    // Nodes may already be disconnected during device-change cleanup.
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function handleDeviceSelectionChange() {
  updateRouteCopy();
  setControlsEnabled();

  if (state.monitor.stream) {
    stopInputMonitor("Input device changed. Monitor stopped.");
  }

  if (state.passthrough.stream) {
    stopPassthrough("Device selection changed. Passthrough stopped.");
  }
}

function bindEvents() {
  elements.refreshDevices.addEventListener("click", () => refreshDevices());
  elements.inputDevice.addEventListener("change", handleDeviceSelectionChange);
  elements.outputDevice.addEventListener("change", handleDeviceSelectionChange);
  elements.playTone.addEventListener("click", playTestTone);
  elements.toggleMonitor.addEventListener("click", toggleInputMonitor);
  elements.togglePassthrough.addEventListener("click", togglePassthrough);
  elements.toggleMute.addEventListener("click", togglePassthroughMute);
  elements.frequency.addEventListener("input", updateSliderLabels);
  elements.toneVolume.addEventListener("input", updateSliderLabels);
  elements.passthroughGain.addEventListener("input", updatePassthroughGain);

  if (navigator.mediaDevices) {
    navigator.mediaDevices.ondevicechange = () => {
      refreshDevices();
      setStatus("Audio devices changed. Device list refreshed.");
    };
  }

  window.addEventListener("beforeunload", () => {
    stopInputMonitor();
    stopPassthrough();

    if (state.audioContext) {
      state.audioContext.close();
    }
  });
}

function init() {
  updateSliderLabels();
  bindEvents();
  setControlsEnabled();
  refreshDevices({ requestPermissionIfNeeded: true });
}

init();
