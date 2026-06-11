# Audio Jack Tester

A small macOS Electron app for testing 3.5mm audio input and output devices without changing the system default audio device. It targets selected audio devices directly, so media, meetings, and other apps can keep using the normal speakers and microphone while the 3.5mm jack is tested or an external device input is monitored through Mac speakers.

## Run

```bash
npm install
npm start
```

## Build

```bash
npm run build
```

For a packaged macOS app:

```bash
npm run dist
```

## Checks

```bash
npm run check
npm run smoke
```

## Core Principle

Do not touch system audio settings. The app uses browser audio APIs to target specific devices:

- `navigator.mediaDevices.enumerateDevices()` lists available input and output devices.
- `getUserMedia({ audio: { deviceId: { exact } } })` captures from the selected input.
- `HTMLMediaElement.setSinkId(deviceId)` routes tone, TTS, external listening, and passthrough audio to the selected output.

Neither input capture nor output routing changes the macOS default audio device, so other apps are unaffected.

## Platform

- macOS is the primary target.
- Electron provides the Chromium renderer APIs used for audio routing.
- No native CoreAudio module is required for the core feature set.
- BlackHole, virtual devices, and system-audio loopback are out of scope.

## Features

### Device Enumeration

- On launch, call `navigator.mediaDevices.enumerateDevices()`.
- Populate separate dropdowns for audio inputs (`kind === "audioinput"`) and audio outputs (`kind === "audiooutput"`).
- Show device labels when available.
- If labels are empty, prompt for microphone permission, stop the temporary permission stream, then re-enumerate.
- Provide a "Refresh devices" button for plugging and unplugging devices mid-session.
- Listen for `navigator.mediaDevices.ondevicechange` and refresh automatically.

### Output Test

- Provide a "Play test tone" action.
- Generate the tone with a Web Audio `OscillatorNode`.
- Use a 440 Hz sine wave by default, with a short fade in and fade out to avoid clicks.
- Render the oscillator into an `<audio>` element through `MediaStreamAudioDestinationNode`.
- Call `setSinkId(selectedOutputDeviceId)` before playing so the tone routes only to the selected output.
- Include frequency and volume controls.
- Make clear in the UI that the tone plays only through the selected device.

### Text To Speech

- Provide a text box for short phrases and play generated speech through the selected output.
- Use macOS native voices through `say`, convert the rendered speech to WAV, and play that generated audio through the selected output.
- Keep TTS routing in the renderer with an `<audio>` element and `setSinkId(selectedOutputDeviceId)`.
- Provide a voice picker, TTS volume, and stop controls.

### Input Test

- Provide a "Start input monitor" / "Stop" toggle.
- Capture from the selected input with `getUserMedia({ audio: { deviceId: { exact: selectedInputDeviceId } } })`.
- Feed the stream into an `AnalyserNode`.
- Render a live level meter with `requestAnimationFrame`.
- Show a numeric dB or 0-100 level readout.
- Do not play captured input back through speakers by default, which avoids feedback.

### External Device Listening

- Provide a dedicated "Listen To External Device" mode for hearing a device connected as an input through Mac speakers.
- Auto-select an external-looking input label such as jack, line, USB, interface, adapter, or TRS when available.
- Auto-select a built-in Mac speaker output when available, while still allowing input and output overrides.
- Capture the chosen input with `getUserMedia({ audio: { deviceId: { exact: selectedInputDeviceId } } })`.
- Assign the stream directly to an `<audio>` element with `audio.srcObject = stream`.
- Call `setSinkId(selectedOutputDeviceId)` so live audio plays through the selected Mac output instead of the system default.
- Provide gain, mute, and a live level meter.
- Show a diagnostic when no external input is visible or the selected input looks like the built-in microphone.
- Explain that many Mac 3.5mm ports do not accept TRS line input and may require a USB audio input or TRRS-compatible adapter.

### Live Passthrough

- Provide a dedicated "Route input to output" mode.
- Let the user choose any input, including the built-in microphone, and play it live through the selected 3.5mm output device.
- Capture the chosen input with `getUserMedia({ audio: { deviceId: { exact: selectedInputDeviceId } } })`.
- Assign the stream directly to an `<audio>` element with `audio.srcObject = stream`.
- Call `setSinkId(selectedOutputDeviceId)` so live audio plays through the selected output instead of the system default.
- Provide a passthrough gain slider and a quick mute button.
- Show a visible feedback warning when passthrough is active, especially if the input device can hear the output device.
- Consider an automatic cutoff if the level meter stays pinned at maximum for more than a second or two.

### Status Messaging

Show a persistent note in the UI:

> This app does not change your system audio. Media, meetings, and other apps keep using your normal devices.

## Suggested UI

The app should keep the primary testing flow visible in one compact window:

- Header: "Audio Jack Tester" and a short note that system default audio is unchanged.
- Device controls: input dropdown, output dropdown, and refresh button.
- Output test: frequency control, volume control, and play test tone button.
- Text to speech: text box, volume control, play button, stop button, and generation status.
- Input test: start/stop input monitor control and live level meter.
- External listening: input selector, Mac output selector, gain control, mute control, diagnostic, and live level meter.
- Mic passthrough: route input to output control, gain control, mute control, and feedback warning.

## Implementation Notes

- `setSinkId` must be called on an audio element created in the renderer.
- `getUserMedia` triggers a macOS microphone permission prompt the first time; denied permissions should be handled gracefully.
- Device labels are only exposed after audio permission is granted, so request a temporary `getUserMedia({ audio: true })` stream early, then stop its tracks.
- The packaged app must include `NSMicrophoneUsageDescription`; this is configured in `package.json`.
- Use `{ deviceId: { exact: id } }` rather than a plain string so capture fails clearly if a selected device disappears.
- Keep one shared `AudioContext` and resume it from a user gesture.
- For live external listening and mic passthrough, use `audio.srcObject = stream` directly and route the element with `setSinkId`; no `MediaStreamAudioDestinationNode` is needed for those paths.
- A TRS cable plugged into a Mac headphone jack may not appear as an input device. The app can route only devices that macOS exposes through `enumerateDevices()`.

## Project Layout

```text
.
|-- main.js
|-- preload.js
|-- renderer/
|   |-- index.html
|   |-- renderer.js
|   `-- styles.css
|-- build/
|   `-- Info.plist
|-- scripts/
|   |-- smoke.js
|   `-- smoke-preload.js
|-- package.json
`-- README.md
```

## Dependencies

- `electron` for the desktop runtime.
- `electron-builder` for packaging.
- No native audio modules or TTS model downloads are required for the core features; TTS uses macOS's built-in speech renderer.

## Stretch Goals

- Show the selected device's sample rate and channel count. This would require a native CoreAudio helper and is out of scope for v1.
- Add a frequency sweep instead of only a single tone.
- Add a left/right channel test for verifying stereo wiring on TRRS jacks.
- Persist the last selected input and output devices between launches.

## Acceptance Criteria

1. The app lists input and output devices with readable names.
2. Playing the test tone produces sound on the selected output device only, while the system default remains unchanged.
3. Other audio still plays on the original speakers during the output test.
4. Typed TTS text generates speech and plays through the selected output device only.
5. The input monitor shows a live level meter that responds to the selected input device.
6. An external 3.5mm, USB, or interface input can be routed live through Mac speakers while the system default stays unchanged.
7. The built-in microphone, or any selected input, can be routed live out the 3.5mm jack while the system default stays unchanged.
8. No system audio settings are modified at any point.
