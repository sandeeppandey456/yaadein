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
