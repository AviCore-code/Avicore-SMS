AviCore SMS Enterprise v4.0 PWA Professional
================================================

Version: 4.0.0
Build: 2026.07.24.002
Website: https://avicore-sms.web.app

Included
--------
- Installable PWA for Windows, Android and supported desktop browsers
- iPhone/iPad Add to Home Screen guidance
- Standalone display mode
- Generated app icons from 72px to 512px
- Maskable 512px icon
- Apple touch icon
- Vite PWA + Workbox
- Service worker update prompt
- Offline-ready confirmation
- Online/offline status banner
- Runtime caching for Supabase REST and public storage
- Static asset caching
- PWA shortcuts for Dashboard and New Safety Report
- Firebase Hosting cache headers
- Offline fallback page
- Version updated to 4.0.0

Installation
------------
1. Copy the contents of avicore_src over the current AviCore SMS project.
2. Keep the existing .env.local file.
3. From the project folder run:

   npm install
   npm run build
   firebase deploy --only hosting

4. Open:
   https://avicore-sms.web.app

5. Press Ctrl + F5 once after deployment.

Testing the PWA
---------------
Chrome / Edge:
- Open the site over HTTPS.
- Look for the Install icon in the address bar or use the in-app Install AviCore SMS button.

Android:
- Open with Chrome.
- Tap Install when prompted.

iPhone / iPad:
- Open with Safari.
- Tap Share.
- Tap Add to Home Screen.

Important
---------
- The current package caches the app shell and selected runtime resources.
- It does not yet queue new reports while offline.
- Offline form submission, IndexedDB draft storage, push notifications and background sync should be implemented as the next production phases.
- Supabase data remains governed by existing RLS policies.
