# Just Build Offline (desktop app)

Just Build and its wiki as one Windows app that runs entirely
on the player's computer: no login, no account, no internet. It runs
the site's own code unchanged; nothing here changes the site's files.

## What it has

- **Equipment, Items, Battle Simulations (in full), Local Builds,
  Glossary, Options** - the site's own pages and server code.
- The screenshot reader (Items inventory) works offline:
  Tesseract.js, its core and the English data are in the app.

Left out, because they need the internet or an account: Community Builds,
Leaderboard, chat, Raid, profile, shop, spins, codes, daily reward,
Market, Discord login, Buy Me a Coffee.

## How it works

```
main.js      Electron: starts the parts below, the windows, the menu
backend.js   child process: PGlite (Postgres in WebAssembly, data in the
             user folder) behind a local socket + the unchanged
             server/index.js; makes the "offline player" user row
proxy.js     the address the windows load (127.0.0.1 only): passes to the
             Just Build server as the offline player; serves the jsDelivr / Google Fonts copies;
             tells the page nobody is logged in and adds offline.css/js
offline.css  hides the online parts
offline.js   hides online buttons as they appear
```

Data (database, local builds, logs) lives in
`%APPDATA%\Just Build Offline` - kept when the app is updated or
uninstalled (menu: Just Build -> Open data folder).

## Building the installer

On Windows (or Linux with Wine 32+64 bit for NSIS and the exe icon):

```
cd desktop
npm install
npm run dist:win          # -> dist/JustBuildOffline-Setup-<version>.exe
```

`scripts/prepare.js` puts the app together in `build/app`: these files,
the repo's `server/`, `public/`, `views/`, their
dependencies for Windows x64 (esbuild and resvg are native) and the
offline copies (Tesseract.js, the Google Fonts the site uses, latin
only). It needs the internet once, the app never.

To run it on the build machine instead: `npm start` (dependencies for
this computer).

The installer is not code-signed, so Windows SmartScreen warns on the
first start: **More info -> Run anyway**. A new version is a new
installer; install it over the old one.
