# Kick

A Raycast extension that quits running Mac apps fast. Select several, quit everything except a few, hide an app, or force quit one that hangs.

![Kick listing running apps](metadata/kick-1.png)

## Use it

Open Raycast and run **Manage Running Apps**.

| Key | Does |
| --- | --- |
| `↵` | Quit the highlighted app, or every selected app if you have selected some |
| `Space` | Select or deselect the highlighted app |
| `⌘⇧↵` | Quit everything **except** the selected apps (or except the highlighted one) |
| `⌘A` / `⌘⇧A` | Select all / clear the selection |
| `⌘H` | Hide the app |
| `⌘⌥Q` | Force quit (unsaved changes are lost, always asks first) |
| `⌘R` | Refresh the list |

The list is sorted by name and filters as you type, by app name or bundle ID.

## Safe by default

- **A normal quit.** Apps with unsaved work still ask whether to save, like `⌘Q` does. Kick never saves or discards for you except on force quit.
- **Protected apps.** Finder, Dock, Control Center, the menu bar and Raycast never appear in the list.
- **Confirmation** before quitting several apps at once and before any force quit. Turn the first off in the extension preferences.

## Permissions

Kick asks macOS for permission to control System Events. If the list is empty or shows an error, open **System Settings → Privacy & Security → Automation** (and **Accessibility**) and allow Raycast.

## Develop

```sh
npm install
npm run dev     # opens it in Raycast
npm run lint
npm run build
```

TypeScript, the Raycast API and a little AppleScript. Bundle IDs are checked before they are placed in a script.

## License

MIT
