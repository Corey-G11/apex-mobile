# apex-mobile

Native iOS + Android app (Expo / React Native) for APEX // MKT. Same logic as
the web app — track cars, fetch live US market pricing from `apex-market-api`,
rank best → worst by value. No API keys live on the device.

## Configure the backend URL

Open `App.js` and set `MARKET_API` near the top:

```js
const MARKET_API = "https://apex-market-api.onrender.com"; // your Render URL
```

⚠ On a **physical device**, `localhost` means the phone, not your computer.
For local development use your computer's LAN IP (e.g. `http://10.0.0.190:8787`)
or your deployed Render URL.

## Run

```bash
npm install
npx expo start    # scan the QR code with Expo Go (SDK 54)
```

If `node_modules` is missing AsyncStorage after install:

```bash
npx expo install @react-native-async-storage/async-storage
```

## Ship to stores (EAS)

```bash
npm i -g eas-cli
eas login
eas build:configure
eas build --platform android --profile preview   # installable APK
eas build --platform ios     --profile preview   # needs Apple Developer account
eas submit --platform ios                          # → App Store Connect
eas submit --platform android                       # → Play Console
```

## Notes

- Persistence uses `@react-native-async-storage/async-storage` (key `apex_terminal_garage_v2`).
- Deal scoring (`computeBest` / `computeValue` / `dealKey`) is identical to the
  web app, so rankings match across platforms.
