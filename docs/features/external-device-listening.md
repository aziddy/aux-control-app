# External Device Listening

## Goal

External Device Listening lets a user hear a device connected as an audio input through Mac speakers without changing the macOS system default audio devices.

This is intended for cases like a device output connected through a 3.5mm, USB, interface, or adapter input where the user wants to monitor that signal on the Mac.

## User Flow

1. The user connects the device output through an input that macOS exposes as an audio input.
2. The app populates the listen input and Mac output selectors from `navigator.mediaDevices.enumerateDevices()`.
3. The listen panel defaults to an external-looking input and a built-in Mac speaker output when those labels are available.
4. The user can override either selector, then clicks `Start listening`.
5. The app captures the selected input, plays it through the selected output, and shows a live level meter.
6. The user can adjust gain, mute, change devices, or stop listening.

## Implementation

The feature is implemented in the renderer with browser audio APIs.

- `renderer/renderer.js` chooses listen defaults from device labels:
  - Input labels that look external include jack, line, USB, interface, adapter, codec, capture, aux, or TRS.
  - Built-in microphone labels are excluded from the external default.
  - Output labels are preferred when they look like Mac or built-in speakers.
- The selected input is captured with `getUserMedia({ audio: { deviceId: { exact } } })`.
- The capture stream is assigned directly to an `<audio>` element with `audio.srcObject = stream`.
- `HTMLMediaElement.setSinkId(selectedOutputDeviceId)` routes playback to the selected Mac output.
- A shared `AudioContext` and `AnalyserNode` drive the live meter.
- Starting external listening stops the input monitor and existing passthrough route so only one live playback route is active.
- Changing the listen input or output while active stops listening and requires the user to start again.

No Electron main process or preload IPC is required for this feature.

## Hardware Limits

The app can only route inputs that macOS exposes to Chromium as `audioinput` devices.

A plain TRS cable plugged into many Mac 3.5mm ports may not appear as an input because those ports are usually headphone outputs, not line inputs. If no external input appears, use a USB audio input, audio interface, or TRRS-compatible adapter that macOS recognizes.

When the selected listen input looks like the built-in microphone, the app shows a diagnostic because it may be hearing room audio rather than the cabled device.

## Verification

Automated coverage is in `scripts/smoke.js` and `scripts/smoke-preload.js`.

The smoke test verifies that the listen panel defaults to `External Jack Microphone` and `MacBook Speakers`, starts a routed stream through `setSinkId("output-speakers")`, and shows a TRS/USB diagnostic when only the built-in microphone is available.

Manual verification should confirm that a real external input can be selected, its meter responds, gain and mute work, audio is heard through Mac speakers, and macOS default audio settings do not change.
