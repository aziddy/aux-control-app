"use strict";

const fakeDevices = [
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

Object.defineProperty(navigator, "mediaDevices", {
  configurable: true,
  value: {
    ondevicechange: null,
    async enumerateDevices() {
      return fakeDevices;
    },
    async getUserMedia() {
      return new MediaStream();
    }
  }
});

Object.defineProperty(HTMLMediaElement.prototype, "setSinkId", {
  configurable: true,
  value: async function setSinkId(deviceId) {
    this.dataset.smokeSinkId = deviceId;
  }
});

Object.defineProperty(HTMLMediaElement.prototype, "play", {
  configurable: true,
  value: async function play() {
    this.dataset.smokePlayed = "true";
  }
});
