# Serial Monitor (Android)

Minimal Android serial terminal built with React Native + Expo (Bare/Prebuild, Android only).

## Features
- Device list (USB-Serial)
- Manual baud rate input
- Data bits: 7 or 8
- Parity: None / Even / Odd
- Stop bits: 1 or 2
- Live log and send text input

## Requirements
- Node 18+
- Android SDK + Java 17
- Android device with USB-OTG support

## Install
```bash
npm install
```

## Run on Android
```bash
npm run android
```

If you open with Expo Go, native USB won't work. Use a dev client or run a full build.

## Build APK (Release)
```bash
cd android && ./gradlew assembleRelease
```
The APK will be at `android/app/build/outputs/apk/release/app-release.apk`.

## Usage
1. Connect your USB-Serial device to the phone (OTG if needed).
2. Open the app. Tap “Yenile” to list devices.
3. Set baud rate, data bits, parity, stop bits.
4. Tap a device to connect. Incoming data appears in Log.
5. Type and send messages at the bottom. Tap “Bağlantıyı Kes” to disconnect.

## Notes
- App is Android-only. iOS/web are not supported for USB serial.
- Icons/splash use the default Expo assets defined in `app.json`.