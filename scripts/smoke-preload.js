"use strict";

const defaultFakeDevices = [
  {
    deviceId: "input-built-in",
    groupId: "group-built-in",
    kind: "audioinput",
    label: "Built-in Microphone",
    toJSON() {
      return this;
    }
  },
  {
    deviceId: "input-jack",
    groupId: "group-jack",
    kind: "audioinput",
    label: "External Jack Microphone",
    toJSON() {
      return this;
    }
  },
  {
    deviceId: "output-speakers",
    groupId: "group-built-in",
    kind: "audiooutput",
    label: "MacBook Speakers",
    toJSON() {
      return this;
    }
  },
  {
    deviceId: "output-jack",
    groupId: "group-jack",
    kind: "audiooutput",
    label: "Headphones",
    toJSON() {
      return this;
    }
  }
];

let fakeDevices = defaultFakeDevices;
const activeMockStreams = [];

function createMockAudioStream() {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  const audioContext = new AudioContextCtor();
  const oscillator = audioContext.createOscillator();
  const destination = audioContext.createMediaStreamDestination();

  oscillator.frequency.value = 220;
  oscillator.connect(destination);
  oscillator.start();
  activeMockStreams.push({ audioContext, oscillator });

  return destination.stream;
}

Object.defineProperty(navigator, "mediaDevices", {
  configurable: true,
  value: {
    ondevicechange: null,
    async enumerateDevices() {
      return fakeDevices;
    },
    async getUserMedia(constraints) {
      window.__lastUserMediaConstraints = constraints;
      return createMockAudioStream();
    }
  }
});

Object.defineProperty(HTMLMediaElement.prototype, "setSinkId", {
  configurable: true,
  value: async function setSinkId(deviceId) {
    this.dataset.smokeSinkId = deviceId;
    window.__lastAudioSinkId = deviceId;
  }
});

Object.defineProperty(window, "__setSmokeDevices", {
  configurable: true,
  value(devices) {
    fakeDevices = devices;
  }
});

Object.defineProperty(HTMLMediaElement.prototype, "play", {
  configurable: true,
  value: async function play() {
    this.dataset.smokePlayed = "true";
    window.__lastPlayedAudio = true;
  }
});

Object.defineProperty(window, "audioJackTester", {
  configurable: true,
  value: {
    platform: "darwin",
    async listTtsVoices() {
      return [
        {
          name: "Samantha",
          locale: "en_US",
          sample: "Hello! My name is Samantha."
        },
        {
          name: "Daniel",
          locale: "en_GB",
          sample: "Hello! My name is Daniel."
        }
      ];
    },
    async synthesizeSpeech(request) {
      window.__lastTtsRequest = request;
      return {
        mimeType: "audio/wav",
        base64: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=",
        voice: request.voice
      };
    }
  }
});
