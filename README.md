# Sovereign Will

A colony survival and strategy game. Your settlers gather wood, stone and food, build a base, craft weapons and hold off the waves that come for the town hall, each one harder than the last.

### [▶ Play in the browser](https://ynizhenie.github.io/sovereign-will/) · [Download for Android](https://github.com/ynizhenie/sovereign-will/releases/latest)

Free, no sign-up. It runs in any modern browser, on a computer or a phone. The Android app is the APK file on the [latest release](https://github.com/ynizhenie/sovereign-will/releases/latest) page; your phone will ask you to allow installing apps from your browser or file manager.

<p align="center"><img src="media/endless.webp" alt="Endless: a walled base with tents, towers and a smithy as the second wave arrives" width="860"></p>

<table>
  <tr>
    <td><img src="media/menu.webp" alt="The main menu over a living world"></td>
    <td><img src="media/plague.webp" alt="Plague: the necromancer next to a graveyard"></td>
  </tr>
  <tr>
    <td><img src="media/battle.webp" alt="Battles: two armies about to clash"></td>
    <td><img src="media/editor.webp" alt="The map editor with its buildings open on a generated island"></td>
  </tr>
</table>

## Modes

- **Endless**: build a settlement and hold out against the waves. The longer you last, the harder they come. Play as humans, demons or the undead, against any of them.
- **Plague**: you are the necromancer. Raise the fallen and lead your undead through the living.
- **Battles**: set up two armies and watch who wins.
- **Map editor**: draw your own map (or start from a generated one) and play it in Endless.

In Endless, you can turn the trader and weather on or off when starting a game. Rain waters crops, and wind changes direction during play. In the map generator, you can choose whether to guarantee ore, boars and ruins in the player's starting area.

The main menu runs live scenes from the game. In the islands scene, a settler uses a dock and a raft to gather resources across the lake and bring them back. Open the Music player in Settings to preview tracks or turn off individual tracks, including those used in the menu scenes.

Games save on the device. You can export saves and maps to a file and import them back.

## Controls

| | Mouse and keyboard | Touch |
|---|---|---|
| Select, build, give orders | Click | Tap |
| Move the camera | Drag with the right or middle button | Drag with one finger |
| Zoom | Mouse wheel | Pinch |
| Pause | Space or P | The pause button |
| World map | M | The map button, top right |
| Keep placing the same building | Hold Shift | |
| Back, close, let go of a possessed settler | Escape | |

## Languages

English, Russian and Ukrainian. Tap the flag in the corner of the main menu to switch.

---

## For developers

Plain HTML and JavaScript (ES modules) drawn on a canvas, no framework and no build step: the game is the `www/` folder as it is. The Android app wraps the same folder with [Capacitor](https://capacitorjs.com/).

### Running it

```bash
npm start
```

Then open http://localhost:8080. Any static server for `www/` works too (the tests use `node tests/serve.mjs`, port 4173 or `PORT`).

### Tests

```bash
npm install
npx playwright install chromium   # once
npm test
```

`npm test` runs the Node tests (`node --test`, also `npm run test:node` alone) and then the Playwright suite in `tests/`, which plays the real game in headless Chromium on fixed seeds: pathfinding through mazes and walls, waves, economy, saves, every mode's screens and texts in all languages. `npm run lint` and `npm run typecheck` check the code. CI (the `game` check) runs all of them on every pull request.

### Android

Needs Node.js, JDK 21 and the Android SDK (easiest via Android Studio).

```bash
npm run android:build
```

The debug APK lands in `android/app/build/outputs/apk/debug/`. `npm run android:open` opens the project in Android Studio instead.

### Releases

1. Raise `version` in `package.json` and merge to `main`.
2. Tag that commit `vX.Y.Z` and push the tag.
3. The Android workflow builds a release APK signed with the project's key (repository secrets) and publishes it as a GitHub release with generated notes.

Every push to `main` also publishes `www/` to GitHub Pages, the browser version linked above.
