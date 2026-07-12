# Setup

Prerequisites: Node.js 20+ for shared and browser checks; Flutter SDK plus Android SDK/JDK 17 for Android.

```powershell
node scripts/verify-test-vectors.mjs
cd chrome-extension; npm install; npm run build; npm test
cd ../firefox-extension; npm install; npm run build; npm test
cd ../android-app; flutter test; flutter build apk --debug
```

Load Chrome's generated extension directory in developer mode. Load Firefox's generated extension as a temporary add-on. Android requires a Flutter-supported Android SDK/JDK. These commands do not contact Google Drive.
