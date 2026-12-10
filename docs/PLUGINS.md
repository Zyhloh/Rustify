# Rustify plugins

Rustify runs plugins and themes natively. A plugin is a folder with a `manifest.json` and a JavaScript file. It can add buttons to the top bar and player bar, add items to track menus, render its own pages, react to playback, read Spotify Web API data, store settings and recolor the app. A theme is a folder with only a `manifest.json` that lists colors.

Add-ons are off by default. Users turn them on under **Settings**, **Plugins and themes**, which adds the **Plugins & themes** page (the puzzle button in the top bar).

Plugins run in an embedded JavaScript engine (QuickJS) inside Rustify, not in a browser. There is no DOM. UI is described as data and Rustify draws it with its own components, so plugin UI matches the rest of the app.

If you are porting a Spicetify extension, read [Porting from Spicetify](#porting-from-spicetify).

- [Quick start](#quick-start)
- [Manifest](#manifest)
- [Permissions](#permissions)
- [API reference](#api-reference)
- [Pages and blocks](#pages-and-blocks)
- [Themes](#themes)
- [Installing and sharing](#installing-and-sharing)
- [Safety check](#safety-check)
- [Porting from Spicetify](#porting-from-spicetify)
- [Limits and sandbox](#limits-and-sandbox)
- [Debugging](#debugging)

## Quick start

1. In **Settings**, turn on **Enable plugins and themes**, open **Plugins & themes** and click **Open folder**. The folder is `%LOCALAPPDATA%\Rustify\plugins`.
2. Create a folder named after your plugin id, for example `hello-world`.
3. Add `manifest.json`:

   ```json
   {
     "id": "hello-world",
     "name": "Hello World",
     "version": "1.0.0",
     "author": { "name": "you", "url": "https://github.com/you" },
     "description": "Says hello when a song starts.",
     "repository": "https://github.com/you/hello-world",
     "permissions": ["player"]
   }
   ```

4. Add `index.js`:

   ```js
   Rustify.Player.addEventListener("songchange", data => {
     if (data.track) Rustify.showNotification("Now playing " + data.track.name);
   });

   Rustify.UI.Playbar.Button("Skip", "next", () => Rustify.Player.next());
   ```

5. Rustify notices the new folder within a couple of seconds and lists it on the Plugins & themes page. Turn it on and approve its permissions.

Saving a file of a running plugin reloads it automatically. If a plugin update asks for new permissions or gets new safety warnings, it is turned off until the user approves it again.

Complete examples live in [`examples/plugins`](../examples/plugins): `now-playing-tools` (icon, page, buttons, menu item, storage, Web API), and the `midnight-theme` and `ember-theme` themes.

## Manifest

| Field | Required | Description |
| --- | --- | --- |
| `id` | yes | 3 to 40 characters, `a-z`, `0-9` and `-`. The folder must have the same name. |
| `type` | no | `plugin` (default) or `theme`. |
| `name` | yes | Display name, up to 40 characters. |
| `version` | no | Shown next to the name. |
| `author` | no | A name, or `{ "name": "...", "url": "https://..." }` to link the author's page. |
| `description` | no | Up to 300 characters. |
| `repository` | no | `https://` link to the source code. Shown as **Source code** on the add-on's page. |
| `homepage` | no | `https://` link to a website. |
| `icon` | no | A `.png` or `.jpg` in the folder, up to 256 KB. Square, 256 by 256 works best. Without one, Rustify draws a letter tile. |
| `main` | no | Script file name inside the folder. Defaults to `index.js`. Themes can't have one. |
| `permissions` | no | Any of `player`, `spotify`, `theme`, `network`, `audio`, `playlists`. |
| `network` | no | Websites the plugin talks to, like `["api.example.com"]`. Subdomains are included. Required with `network` or `audio`. |
| `theme` | no | Colors. Required for themes. A plugin needs the `theme` permission to use it. See [Themes](#themes). |

Unknown fields are rejected so typos are caught early. Links must be `https://`. The manifest may be up to 64 KB and the script up to 512 KB.

## Permissions

| Permission | Allows |
| --- | --- |
| `player` | Playback control: play, pause, skip, seek, volume, shuffle, repeat. |
| `spotify` | Read-only requests to the Spotify Web API (`GET /v1/...`) with the user's account. |
| `theme` | Changing Rustify's colors. |
| `network` | HTTPS requests to the websites listed in `network`. |
| `audio` | Playing audio streams from the websites listed in `network` through Rustify's player. |
| `playlists` | Adding the plugin's own songs to the user's Spotify playlists. |

Everything else needs no permission: reading the current playback state, buttons, menu items, pages, storage, notifications, timers and navigation.

When a user turns a plugin on, Rustify shows exactly what it can do and asks for confirmation.

## API reference

Everything is on the global `Rustify` object, which is frozen.

### Player

```js
Rustify.Player.data          // current state, see below
Rustify.Player.play()
Rustify.Player.pause()
Rustify.Player.togglePlay()
Rustify.Player.next()
Rustify.Player.back()
Rustify.Player.seek(ms)
Rustify.Player.setVolume(level)      // 0 to 1
Rustify.Player.toggleShuffle()
Rustify.Player.toggleRepeat()
Rustify.Player.toggleLike()           // save or remove the current song from Liked Songs
Rustify.Player.getVolume()
Rustify.Player.isPlaying()
Rustify.Player.getProgress()         // ms
Rustify.Player.getDuration()         // ms
Rustify.Player.addEventListener(type, callback)    // returns an unsubscribe function
Rustify.Player.removeEventListener(type, callback)
```

Reading state is always allowed. Control methods need the `player` permission.

`Rustify.Player.data`:

```js
{
  track: {
    id, uri, name, album, duration, image,
    artists: [{ id, name }]
  } | null,
  isPlaying, position, duration, volume, shuffle,
  repeat,     // "off", "context" or "track"
  context     // URI of the playing playlist or album, or null
}
```

Events. Each callback receives the same object as `Player.data`.

| Event | When |
| --- | --- |
| `songchange` | The track changes. |
| `onplaypause` | Playback starts or pauses. |
| `onprogress` | Every state update while playing, about once per second. |

`Rustify.on("pagechange", ({ page }) => ...)` fires when the user navigates.

### UI

```js
const button = Rustify.UI.Topbar.Button(label, icon, onClick, active)
const button = Rustify.UI.Playbar.Button(label, icon, onClick, active)
```

Top bar buttons sit next to the back and forward arrows. Player bar buttons sit at the right of the player bar. The label is the tooltip. `onClick` receives the button.

A button has `label`, `icon` and `active` properties that update the UI when set, plus `update({ label, icon, active })` and `remove()`. An active button is drawn in the accent color.

```js
const item = Rustify.UI.ContextMenu.Item(label, types, onClick)
item.remove()
```

Adds an entry to the "..." and right-click menus. `types` is a list of `track`, `album`, `playlist`, `artist`, `show` and `episode`, or empty for all. `onClick` receives `{ uri, type, title }`.

```js
const page = Rustify.UI.Page(id, title, icon)
```

Adds a page, listed in the app menu (top left "..."). A plugin can add 16 pages. See [Pages and blocks](#pages-and-blocks).

```js
const section = Rustify.UI.NowPlaying.Section(id, title)
section.render(blocks)
section.onAction((id, value) => { ... })
section.remove()
```

Adds a card to the now-playing panel on the right, below the song credits. It uses the same blocks as pages, up to 100. A plugin can add 3 sections.

```js
const card = Rustify.UI.Home.Section(id, title)
```

Same as above, shown on the Home page below the filter chips.

```js
const results = Rustify.UI.Search.Section("vault", "From the vault");
Rustify.on("search", ({ query, filter }) => results.render(query ? findRows(query) : []));
```

Shows your own results on Rustify's search page, above Spotify's. The `search` event fires every time the search changes. Render an empty list to hide the section.

```js
const button = Rustify.UI.TrackRow.Button(label, icon, (button, track) => { ... })
```

Adds an icon button to every song row in playlists, albums, search, Liked Songs and history. It appears when the row is hovered, next to the duration. `track` is `{ uri, title, type }`. A plugin can add 2, and rows show at most 4 plugin buttons in total.

```js
Rustify.UI.hide("friends-button")
Rustify.UI.show("friends-button")
Rustify.UI.elements   // the names below
```

Hides one of Rustify's own buttons: `friends-button`, `news-button`, `now-playing-button`, `lyrics-button`, `queue-button`, `devices-button`, `mini-player-button`, `fullscreen-button`. Everything a plugin hid comes back when the plugin is turned off or stops.

#### Icons

Icons are built-in names or SVG path data in a 24 by 24 box.

Built-in: `play`, `pause`, `next`, `heart`, `star`, `list`, `music`, `settings`, `search`, `info`, `bolt`, `lyrics`, `download`, `plus`. The list is also available as `Rustify.UI.icons`.

You can pass a path such as `"M12 3 L21 21 H3 Z"`, or a full `<svg>` string, from which the first `d="..."` is used. Paths may only contain path commands and numbers.

### Spotify Web API

```js
const data = await Rustify.Spotify.get("/v1/me/top/tracks?limit=10");
```

Needs the `spotify` permission. Only `GET` requests to `/v1/...` are allowed. Requests go through Rustify's API layer, so they share its rate limit handling and token refresh. A plugin can make 30 requests per minute.

### Internet

```js
const res = await fetch("https://api.example.com/songs?q=lucid", { headers: { "X-Api-Key": key } });
const data = await res.json();
```

Needs the `network` permission. `fetch` and `Rustify.fetch` work like the browser's: `method`, `headers` and `body` are supported, and the response has `ok`, `status`, `headers.get()`, `text()` and `json()`.

- Only `https://` addresses on the websites in the manifest's `network` list, on the default port.
- Addresses that point to the user's own computer or local network are refused, even through DNS tricks or redirects.
- Redirects are followed only within the listed websites.
- `Authorization` headers are allowed, so plugins can sign in to their own service. They're dropped if a redirect leads to a different website.
- Cookies are never sent or stored. `Cookie`, `Host`, `Origin` and `Referer` headers are dropped.
- Requests time out after 20 seconds. Bodies are limited to 1 MB going out and 5 MB coming back.
- 120 requests per minute.

### Audio

```js
Rustify.Audio.load({
  url: "https://cdn.example.com/track.mp3",
  title: "Song name",
  artist: "Artist",
  album: "Album",
  image: "https://cdn.example.com/cover.jpg",
  id: "track-42",
  start: 0,
});
Rustify.Audio.on("ended", () => playNext());
Rustify.Audio.on("next", () => playNext());
Rustify.Audio.on("previous", () => playPrevious());
Rustify.Audio.on("error", e => console.error(e.message));
```

Needs the `audio` permission, and the stream must be on a website in `network`. The track plays through Rustify's own player:

- The player bar, now-playing view, full screen and miniplayer show it, with its title, artist and cover.
- Play/pause, seeking, volume, media keys and the Windows media overlay work. The equalizer and volume normalization apply when the server allows cross-origin audio.
- Spotify pauses while plugin audio plays. Starting anything from Spotify stops the plugin's audio.
- Rustify can't know your playlist, so Next and Previous (buttons and media keys) are sent to the plugin as `next` and `previous` events. Load the next track yourself.

Also available: `play()`, `pause()`, `toggle()`, `seek(ms)`, `stop()`, and `playing`, `position` and `duration`.

`Rustify.Audio.setQueue(items, title)` shows your own up-next list in Rustify's queue panel. Items are `{ id, title, artist, image, tags }`. Clicking one sends a `select` event with its `id`. Pass an empty list to remove it. Code written for the browser's `new Audio(url)` also works: `play()`, `pause()`, `currentTime`, `duration`, `paused` and the `play`, `pause`, `timeupdate`, `ended` and `error` events. Set `title`, `artist` and `artwork` on it to show them in the player bar.

The current track's URI is `plugin:<your id>:<track id>`, so `Rustify.Player.data` and events tell you when your audio is playing.

#### Lyrics

```js
Rustify.Audio.setLyrics([
  { time: 12400, text: "First line" },
  { time: 15900, text: "Second line" },
], "track-42");

Rustify.Audio.setLyrics("First line\nSecond line");
```

Lyrics you set show on Rustify's lyrics page and in full screen while your audio plays.

- Lines with a `time` in milliseconds are synced and follow the song. A plain string, or lines without times, show as unsynced text.
- The second argument is the track `id` the lyrics belong to. Leave it out to use them for whatever your plugin is playing.
- `Rustify.Audio.load({ ..., lyrics })` sets them in the same call.
- Loading another track clears them. Up to 2,000 lines of 300 characters.

### Your songs in Spotify playlists

```js
const song = { id: "vault-42", title: "Song name", artist: "Artist", album: "Album", duration: 214000, image: "https://cdn.example.com/cover.jpg" };

Rustify.Library.register([song]);
await Rustify.Library.addToPlaylist("37i9dQZF1DXcBWIGoYBM5M", song);

Rustify.Library.onPlay(entry => {
  Rustify.Audio.load({ url: streamUrlFor(entry.id), title: entry.title, artist: entry.artist, image: entry.image, id: entry.id });
  Rustify.Audio.setQueue(entry.queue.map(q => ({ id: q.id, title: q.title, artist: q.artist, image: q.image })));
});
```

Needs the `playlists` permission, and `audio` to play the songs.

`addToPlaylist` adds a song to one of the user's real Spotify playlists as a local-file entry, the same kind Spotify's own app creates when you add a file from your computer. It's stored on Spotify, so it stays in the playlist on every device. Other Spotify apps show it greyed out because they can't play it.

`register` tells Rustify which songs are yours: their ID and cover image. Call it every time your plugin starts with every song you've added, so Rustify can show your covers in playlists and send playback to you. Songs added with `addToPlaylist` are registered automatically for that session.

When someone plays one of your songs, `onPlay` gets `{ uri, id, title, artist, album, duration, image, queue }`. `queue` lists your songs that follow it in that playlist, so you can load them as your up-next. Play it with `Rustify.Audio`.

The playlist ID is the part after `spotify:playlist:`, and the full `spotify:playlist:...` form also works. Plugins can't remove entries, edit Liked Songs or touch anything else in the user's library. The user removes entries like any other song. Spotify doesn't allow local files in Liked Songs.

Songs are matched by title, artist, album and length in seconds, so two songs with the same details count as one. Changing a song's details after adding it creates a different entry.

### Storage

```js
Rustify.Storage.get(key)           // string or null
Rustify.Storage.set(key, value)    // stored as a string
Rustify.Storage.remove(key)
Rustify.Storage.keys()
Rustify.Storage.clear()
```

Storage is private to each plugin and kept in `%LOCALAPPDATA%\Rustify\plugin-data\<id>.json`. The limit is 1 MB per plugin. Store objects with `JSON.stringify`.

### Other

```js
Rustify.showNotification(text)     // toast, at most one every 2 seconds
Rustify.navigate(uri)              // open spotify:album:..., spotify:artist:..., spotify:playlist:..., spotify:show:...
Rustify.Theme.set(colors)          // needs "theme"
Rustify.Theme.reset()
Rustify.version                    // Rustify version
Rustify.plugin                     // this plugin's id
```

`setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `Promise`, `async`/`await` and `console` (`log`, `info`, `warn`, `error`) work as usual. Intervals are at least 100 ms.

## Pages and blocks

A page is a list of blocks. Call `render` with the full list whenever something changes. Rustify updates only what is needed.

Pages, sections and dialogs also accept React-style elements made with `Spicetify.React.createElement` (or JSX compiled to `Spicetify.ReactJSX`), including `useState` and the other hooks. Rustify turns them into native blocks:

| Element | Becomes |
| --- | --- |
| `h1` to `h3` | heading |
| `p`, `span`, `code`, `label`, `li` | text |
| `button` | button (primary when it has a filled `background` style) |
| any element with `onClick` | clickable row: the first text is the title, the rest the subtitle, and the first `img` inside is the picture |
| `img` | image |
| `hr` | divider |
| checkbox `input` | toggle |

CSS is ignored, so the result always matches Rustify. Images must be Spotify artwork or come from a website in your `network` list.

```js
const page = Rustify.UI.Page("stats", "Listening stats", "bolt");

page.render([
  { type: "heading", text: "Settings" },
  { type: "toggle", id: "notify", text: "Notify on song change", sub: "Shows a toast", checked: true },
  { type: "slider", id: "limit", text: "Tracks", value: 10, min: 1, max: 50 },
  { type: "input", id: "name", text: "Name", placeholder: "Type here", value: "" },
  { type: "button", id: "save", text: "Save", primary: true },
]);

page.onAction((id, value) => {
  // id is the block id, value is the new toggle, slider or input value
});

page.open();
page.remove();
```

| Type | Fields | Action |
| --- | --- | --- |
| `heading` | `text` | |
| `text` | `text` | |
| `divider` | | |
| `button` | `id`, `text`, `primary` | `(id)` on click |
| `toggle` | `id`, `text`, `sub`, `checked` | `(id, true or false)` |
| `slider` | `id`, `text`, `value`, `min`, `max` | `(id, number)` when released |
| `input` | `id`, `text`, `placeholder`, `value` | `(id, string)` on Enter |
| `row` | `id`, `text`, `sub`, `image`, `tags`, `index`, `active`, `duration` | `(id)` on click |
| `image` | `image` | |

Rows can look like song rows:

```js
page.render(songs.map((song, i) => ({
  type: "row",
  id: song.id,
  text: song.title,
  sub: song.artist,
  image: song.cover,
  tags: ["STEM", "+1"],
  index: i + 1,
  active: song.id === playingId,
  duration: "3:12",
})));
```

- `tags`: up to 4 short badges (24 characters each) shown before the title.
- `index`: a number shown at the start of the row.
- `active`: marks the row as the one playing. The title turns the accent color and the number becomes a play icon.
- `duration`: short text at the end of the row.

In React-style rows, set `data-tags` (an array or a comma-separated string), `data-index`, `data-active` and `data-trailing` on the element with `onClick`.

Images must be Spotify artwork URLs, or come from a website in the plugin's `network` list. Other hosts are ignored. A page holds up to 300 blocks.

## Themes

A theme is a manifest with `"type": "theme"` and colors. It has no script and can't run code, so Rustify applies it without a permission prompt. Only one theme is active at a time, and choosing another one or **Rustify (default)** switches instantly.

```json
{
  "id": "ocean-theme",
  "type": "theme",
  "name": "Ocean",
  "version": "1.0.0",
  "author": { "name": "you", "url": "https://github.com/you" },
  "repository": "https://github.com/you/ocean-theme",
  "theme": { "accent": "#3ec6ff", "base": "#05070d", "surface": "#0c1220" }
}
```

Plugins can also change colors, either in their manifest with the `theme` permission or from code with `Rustify.Theme.set({ ... })`. Plugin colors are applied on top of the active theme. Colors are `#rrggbb` or `#rrggbbaa`, and `radius` is a number. Turning a theme or plugin off restores the previous look.

Rustify warns when `text` and `base` don't have enough contrast to read comfortably.

| Key | Used for |
| --- | --- |
| `base` | Window background |
| `surface` | Panels |
| `surface-raised` | Cards, menus |
| `surface-high` | Raised controls |
| `tile` | Tiles and shortcuts |
| `tile-hover` | Hovered tiles |
| `hover` | Hovered rows |
| `press` | Pressed rows |
| `text` | Primary text |
| `text-dim` | Secondary text |
| `text-faint` | Hints and timestamps |
| `accent` | Accent color (Spotify green by default) |
| `accent-hover` | Hovered accent |
| `danger` | Destructive actions and errors |
| `track` | Slider and progress tracks |
| `radius` | Corner rounding of panels, cards and dialogs, from `0` to `24` (default `8`) |

## Installing and sharing

Users can install an add-on in four ways, all from the Plugins & themes page:

- **Install from file**: pick a `.zip`.
- **From GitHub**: paste a repository link such as `https://github.com/you/hello-world`, or a folder inside one such as `https://github.com/you/addons/tree/main/hello-world`. Rustify downloads the branch as a zip from GitHub.
- **Drag and drop**: drop a `.zip` or a folder onto the Rustify window.
- **Copy the folder** into the plugins folder by hand.

To publish, put the add-on in a public GitHub repository with `manifest.json` at the top level, or in a folder you link to directly. Installing a newer version over an existing one replaces it and keeps the user's settings.

Rustify only unpacks `.json`, `.js`, `.png`, `.jpg`, `.md`, `.txt` and `LICENSE` files. An archive that contains a program (`.exe`, `.dll`, `.bat`, `.ps1` and similar) is refused. Archives are limited to 5 MB, 8 MB unpacked and 300 files, paths can't leave the add-on folder, and the add-on is fully checked before anything is moved into place.

## Safety check

Every add-on is reviewed when it's installed or changed. The result is shown on its page and in the prompt before it's turned on.

| Finding | Level |
| --- | --- |
| Runs code built from text (`eval`, `new Function`, code strings in timers) | Potentially harmful |
| Heavily encoded text or large encoded blobs | Potentially harmful |
| Decodes hidden text (`atob`, many `fromCharCode` calls) | Review |
| Minified code that can't be read | Review |
| Tries to reach the internet (`fetch`, `XMLHttpRequest`, `WebSocket`) | Review |
| A loop that never ends on its own (`while (true)`, `for (;;)`) | Review |
| Reads the user's profile (`/v1/me`) | Review |
| Changes playback from timers without user input | Review |
| Asks for every permission | Review |
| Theme text that is hard to read | Review |
| No source link | Note |

Plugins with findings appear under **Needs attention**. The prompt for a potentially harmful plugin is shown in red and lists every finding. Keep your source readable and unminified, and link your repository, to get a clean result.

## Porting from Spicetify

Rustify provides a `Spicetify` global that covers the commonly used extension APIs, so many extensions run with small changes.

| Spicetify | Rustify support |
| --- | --- |
| `Spicetify.Player` (`data`, `play`, `pause`, `togglePlay`, `next`, `back`, `seek`, `setVolume`, `getVolume`, `isPlaying`, `getProgress`, `getDuration`, `toggleShuffle`, `toggleRepeat`, `getShuffle`, `getRepeat`, `getMute`, `toggleHeart`, `addEventListener`) | Supported. `data` has the Spicetify shape (`item.uri`, `item.name`, `item.metadata`, `isPaused`, ...). |
| `Spicetify.showNotification` | Supported |
| `Spicetify.LocalStorage` | Supported, backed by plugin storage |
| `new Spicetify.ContextMenu.Item(name, onClick, shouldAdd)` | Supported. `onClick` and `shouldAdd` receive `[uri]`. |
| `new Spicetify.Topbar.Button(label, icon, onClick)` | Supported |
| `new Spicetify.Playbar.Button(label, icon, onClick)` | Supported |
| `Spicetify.CosmosAsync.get(url)` | Supported for `https://api.spotify.com/v1/...` URLs |
| `Spicetify.URI` | `isTrack`, `isAlbum`, `isArtist`, `isPlaylistV1OrV2` |
| `Spicetify.Platform.History.push` | Supported for Spotify URIs |
| `Spicetify.SVGIcons` | Rustify's built-in icon paths |
| `Spicetify.PopupModal.display({ title, content })` / `hide()` | Supported. Shown as a native Rustify dialog. `content` can be a string, Rustify blocks, or React elements |
| `Spicetify.React` (`createElement`, `useState`, `useEffect`, `useRef`, `useMemo`, `useCallback`, `cloneElement`, `Fragment`), `Spicetify.ReactJSX` | Supported inside popups. `p`, `span`, `code`, `h1`-`h3`, `button`, `img`, `hr` and checkboxes render as native blocks. CSS styles are ignored, except a filled `background` makes a button primary |
| `Spicetify.Platform.ClipboardAPI.copy` | Supported, at most once a second |
| `Spicetify.Platform.PlayerAPI` (`pause`, `resume`, `skipToNext`, `skipToPrevious`, `seekTo`) | Supported, needs `player` |
| `Spicetify.Locale.get`, `Spicetify.Config`, `localStorage`, `navigator.userAgent`, `window` | Provided. `localStorage` is the plugin's own storage |
| `fetch`, `new Audio()` | Supported with the `network` and `audio` permissions. See [Internet](#internet) and [Audio](#audio) |
| `ReactDOM.render` into the page, `document`, CSS injection, `AudioContext` | Not available. Use pages, sections and dialogs for UI |
| `CosmosAsync.post/put/del`, `Platform` internals | Not available |

[`examples/plugins/spicetify-song-info`](../examples/plugins/spicetify-song-info) is a Spicetify extension that runs unchanged. It uses the usual wait loop, `Topbar.Button`, `ContextMenu.Item`, `LocalStorage`, `CosmosAsync.get` and `URI`, and only adds a `manifest.json`. Rustify's tests run it on every build.

Typical port:

1. Keep or remove the wait loop that polls for `Spicetify.Player`. Everything is ready when your script runs, so it finishes immediately.
2. Replace React components and DOM code with a `Rustify.UI.Page` or a `Rustify.UI.NowPlaying.Section` and blocks. Replace CSS that hides parts of Spotify with `Rustify.UI.hide`.
3. Replace CSS themes with a manifest `theme`.
4. Add a `manifest.json` with the permissions the extension needs.

## Limits and sandbox

Plugins can only reach what the `Rustify` API exposes. They have no file system, process or DOM access, they cannot see other plugins, and they can only reach the internet with the `network` permission, on the websites they list.

| Limit | Value |
| --- | --- |
| Memory | 32 MB per plugin |
| Time per callback | 250 ms, 2 s for the first run |
| Stuck callbacks before the plugin is turned off | 3 |
| UI updates | 120 per second |
| Spotify requests | 30 per minute |
| Internet requests | 120 per minute, 20 s timeout, 1 MB up and 5 MB down |
| Websites in `network` | 20 |
| Notifications | 1 every 2 seconds |
| Timers | 100 active |
| Storage | 1 MB |
| Buttons | 4 in the top bar, 4 in the player bar |
| Menu items | 8 |
| Pages | 16 |
| Now-playing, Home and search sections | 3 of each, with up to 100 blocks each |
| Track row buttons | 2 per plugin, 4 in total |

Each plugin runs in its own engine instance on a background thread, so a slow plugin cannot freeze the interface. A plugin that exceeds its time budget three times is stopped and marked as failed in Settings.

## Debugging

Turn on **Developer mode** under Settings, Plugins and themes. Each plugin's page then shows a console with its `console` output, errors with stack traces, and messages from Rustify, such as rejected calls or exceeded limits.

Save a file and the plugin reloads within a couple of seconds.

## What plugins can't do

- Add songs to Liked Songs or the Spotify queue. Spotify only accepts its own tracks there. Playlists work through `Rustify.Library`, and `Rustify.Audio.setQueue` covers up next.
- Edit Rustify's screens directly. Use pages, sections, dialogs, buttons and menu items.
- Use CSS. Themes and `Rustify.Theme.set` change colors and corner rounding everywhere at once.
