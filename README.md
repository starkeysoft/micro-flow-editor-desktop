# Micro-Flow Editor (desktop)

An Electron desktop app for [Micro-Flow Editor](https://www.npmjs.com/package/@ronaldroe/micro-flow-editor),
the drag-and-drop builder for `@ronaldroe/micro-flow` logic flows.

The editor's own server (UI, REST API, runs, schedules, webhooks) runs inside Electron's main
process, listening on `127.0.0.1` only. The window loads it from there. Nothing is exposed to
your network.

- **Port:** 8090 if free, otherwise a random free port. Override with `MFB_PORT`.
  **Help → Copy Editor URL** gives the current address for webhook calls.
- **Data:** SQLite at `<userData>/micro-flow-editor.sqlite`
  (Linux `~/.config/Micro-Flow Editor/`, macOS `~/Library/Application Support/Micro-Flow Editor/`,
  Windows `%APPDATA%\Micro-Flow Editor\`). **Help → Show Data Folder** opens it.
- Only one copy runs at a time. Quitting saves pending autosaved edits before exiting.

## Develop

```bash
npm install
npm start            # on Linux you may need: npx electron . --no-sandbox
```

## Package

```bash
npm run dist         # Linux: AppImage + deb in dist/. Build macOS/Windows on those OSes.
```
