# Text To Speech

## Goal

The Text To Speech feature lets a user type a short phrase, render it with a native macOS voice, and play the generated speech through the selected output device without changing the system default audio device.

This keeps the app's core audio guarantee intact: media, meetings, and other apps continue using their normal speakers while the app targets the selected output directly.

## User Flow

1. The user selects an output device in the main output dropdown.
2. The TTS panel loads available natural English macOS voices and defaults to `Samantha` when available.
3. The user types text, optionally changes voice or volume, then clicks `Play TTS`.
4. The app renders the text into a temporary WAV file in the Electron main process.
5. The renderer creates an `<audio>` element from that generated WAV and calls `setSinkId(selectedOutputDeviceId)` before playback.
6. The user can stop playback, change output devices, or rerun TTS with new text.

## Implementation

TTS is split across the Electron main process, preload bridge, and renderer.

- `main.js` registers IPC handlers:
  - `tts:list-voices` calls `/usr/bin/say -v ?`, parses English voices, and filters out novelty voices when natural voices are available.
  - `tts:synthesize` sends text to `/usr/bin/say`, writes a temporary AIFF file, converts it to WAV with `/usr/bin/afconvert`, returns the WAV as base64, and deletes the temp directory.
- `preload.js` exposes safe renderer APIs:
  - `window.audioJackTester.listTtsVoices()`
  - `window.audioJackTester.synthesizeSpeech({ text, voice })`
- `renderer/renderer.js` owns playback:
  - Loads voices into the TTS voice picker.
  - Requests native speech rendering over IPC.
  - Converts the returned base64 WAV into a `Blob`.
  - Creates an `<audio>` element with a blob URL.
  - Calls `setSinkId()` with the selected output device.
  - Plays, stops, and cleans up the generated object URL.

## Routing Behavior

The main process never plays audio. It only renders a file.

Actual playback happens in the renderer through an `<audio>` element, so Chromium's `HTMLMediaElement.setSinkId(deviceId)` can route speech to the selected output device. This is the same direct-device routing model used by the test tone and avoids changing macOS audio defaults.

If the selected output changes while TTS is rendering or playing, the renderer increments the request id, stops the active audio, and ignores stale render results.

## Safety And Limits

- Text is normalized and capped at 500 characters before synthesis.
- Text is passed to `say` over stdin, not shell interpolation.
- Voice names are validated before use.
- TTS is currently macOS-native because it depends on `/usr/bin/say` and `/usr/bin/afconvert`.
- Packaged builds still need no native CoreAudio module and no downloaded TTS model.

## Verification

Automated coverage is in `scripts/smoke.js` and `scripts/smoke-preload.js`.

The smoke test mocks the native TTS bridge, enters sample text, verifies that `synthesizeSpeech()` receives the expected text and voice, and confirms playback calls `setSinkId()` with the selected output device.

Manual verification should confirm that the selected macOS voice sounds acceptable and that speech plays from the selected output while other system audio keeps using the normal default device.
