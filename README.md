# Just Build

A build planner for **Just Loot** - equipment and items, battle
simulations, local builds - and its **wiki**.

This is the community release: you build and run it yourself, on your
own computer. No account, no login, no server, no internet once it is
built.

> Just Build is fan-made and not affiliated with Marlo Interactive or
> Just Loot.

---

## What you get

**Just Build Offline** - one desktop app:

- **Equipment, Items, Battle Simulations, Local Builds**, Options - the
  full planner, everything unlocked.
- **Wiki** (Menu -> Wiki) - items, effects, pets, the World Map, Raid
  Wars.
- The screenshot reader (import items from screenshots) works offline.

Your data - builds, the database - stays in the app's data folder (menu **Just Build -> Open data folder**) and is kept
when you update or uninstall the app.

---

## Option A - Windows installer (recommended)

You need, once:

- **Node.js 18 or newer** - https://nodejs.org (the LTS installer)
- **Git** - https://git-scm.com (or download this repository as a ZIP:
  Code -> Download ZIP, and unpack it)

Then, in a terminal (PowerShell or Command Prompt):

```
git clone https://github.com/Tachykir/just-build-community.git just-build
cd just-build\desktop
npm install
npm run dist:win
```

The installer appears in `desktop\dist\JustBuildOffline-Setup-<version>.exe`.
Run it. The build needs the internet once (it downloads the
dependencies, the screenshot reader's data and the fonts); the app
itself never does.

The installer is not code-signed, so Windows SmartScreen warns on the
first start: **More info -> Run anyway**. To update, pull the new code
(`git pull`), build again and install over the old version.

## Option B - run it without an installer (Windows, macOS, Linux)

Same requirements as above, then:

```
git clone https://github.com/Tachykir/just-build-community.git just-build
cd just-build/desktop
npm install
npm start
```

This prepares the app for your computer and opens it. Run `npm start`
again whenever you want to use it.

---

## Option C - host it as a website (advanced)

The same code runs as the website it was made for: PostgreSQL for the
data, Discord for login, invite codes for access.

1. Install PostgreSQL and create a database:
   ```sql
   CREATE USER jb WITH PASSWORD 'jb';
   CREATE DATABASE justbuild OWNER jb;
   ```
2. Create a Discord application (https://discord.com/developers/applications):
   copy the **Client ID** and **Client Secret** (OAuth2 -> General) and
   add the redirect `http://localhost:3000/api/auth/discord/callback`
   (OAuth2 -> Redirects).
3. Copy `.env.example` to `.env` and fill in `DATABASE_URL`,
   `JWT_SECRET` (a long random string), `DISCORD_CLIENT_ID`,
   `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI` and
   `ADMIN_DISCORD_IDS` (your Discord user ID - Developer Mode on,
   right-click your name, Copy User ID). Never commit `.env`.
4. ```
   npm install
   npm run seed
   npm start
   ```
5. Open http://localhost:3000 and log in with Discord. The admin account
   gets straight in; others need an invite code from **Admin Panel ->
   Access Codes**.

Buy Me a Coffee and the Discord-role perk are optional (`BMC_*`,
`DISCORD_PLUS_*`); without them those features are off.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `npm` is not recognized | Install Node.js and open a new terminal. |
| `npm install` fails on a network error | Try again; the build needs the internet once. |
| SmartScreen blocks the installer | **More info -> Run anyway** (the installer is not code-signed). |
| The app says the server stopped | Its log is in the data folder (menu **Just Build -> Open data folder**, `backend.log`). |

How the desktop app works, in detail: [desktop/README.md](desktop/README.md).
