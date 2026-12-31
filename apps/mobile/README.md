# Yaadein mobile (Expo)

React Native / Expo app reusing the same FastAPI backend as the web app:
Home (login) · Journey (guided questions) · Record (voice → chapter → adaptive
follow-up) · My Book (keepsake pages). Token is stored in SecureStore.

## Run

```bash
cd apps/mobile
npm install
# Point at your backend: deployed URL, or your computer's LAN IP for a phone
EXPO_PUBLIC_API_URL=http://192.168.1.10:8000 npx expo start
```

Then scan the QR code with Expo Go (Android/iOS), or press `a` / `i` for an
emulator/simulator. The backend must be running (`cd apps/api && .venv/bin/uvicorn
app.main:app --host 0.0.0.0 --port 8000`) and reachable from the phone — use your
LAN IP, not `localhost`, on a physical device. Add that origin to the API's
`CORS_ORIGINS` if needed (native apps are not subject to CORS, but web preview is).

## Notes
- Recording uses `expo-av` (HIGH_QUALITY preset); mic permission strings are in `app.json`.
- Not part of CI yet; `npm run typecheck` for a local TypeScript check.
- Next: push notifications for the weekly question, offline recording queue,
  in-app audiobook playback, EAS builds for Play Store / App Store.

## Install on iPhone — two routes

### A. PWA (available now, no App Store)
Open https://yaadein-orcin.vercel.app in **Safari** on the iPhone →
Share button → **Add to Home Screen** → Add. Yaadein then opens
full-screen from its home-screen icon like a native app.

### B. Native app FREE via Expo Go (no payment, no Apple Developer account)
1. Install **Expo Go** free from the iPhone App Store.
2. On a computer: `cd apps/mobile && npm install && npx expo start` (API defaults to https://yaadein-api-nine.vercel.app via app.json).
3. Scan the QR code with the iPhone Camera; Yaadein opens inside Expo Go as a contained native app (login, journey, record, book) using only the API.
Note: it runs inside the Expo Go shell and needs the dev server running. A fully standalone IPA free requires AltStore/SideStore with 7-day re-signing, or the paid route below.

### C. Native iOS app via EAS + TestFlight (future, paid)
Requires: an **Apple Developer Program** membership (US$99/year,
developer.apple.com) and a free **Expo account** (expo.dev).
Bundle ID is already set: `in.yaadein.app`; API points at
https://yaadein-api-nine.vercel.app.

```bash
cd apps/mobile
npm install
npm install -g eas-cli
eas login                 # Expo account
eas init                  # links project, writes extra.eas.projectId
eas build --platform ios --profile preview      # internal build for your iPhone
# EAS will walk you through Apple sign-in + signing credentials.
# Register your iPhone UDID when prompted (internal distribution).
eas build --platform ios --profile production   # App Store / TestFlight build
eas submit --platform ios --profile production  # upload to App Store Connect
```

Before `eas submit`, create the app record in App Store Connect
(bundle ID `in.yaadein.app`) and replace
`REPLACE_WITH_APP_STORE_CONNECT_APP_ID` in `eas.json` with its Apple ID.
TestFlight testers can then install from the TestFlight app.
Note: the mobile app has not yet been run on a physical device or
typechecked against installed Expo types — do a preview build and
smoke-test login + recording before a production submission.
