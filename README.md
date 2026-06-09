# Audio Jack Tester

A small macOS Electron app for testing 3.5mm audio input and output devices without changing the system default audio device.

## Run

```bash
npm install
npm start
```

## Build

```bash
npm run build
```

The app uses browser audio APIs only:

- `navigator.mediaDevices.enumerateDevices()` to list devices
- `getUserMedia({ audio: { deviceId: { exact } } })` to capture the selected input
- `HTMLMediaElement.setSinkId(deviceId)` to route tone and passthrough audio to the selected output

It does not modify macOS audio settings, so other apps keep using their existing defaults.
