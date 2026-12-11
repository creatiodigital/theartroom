# Exhibition sound (background sound for a whole exhibition) (owner, 2026-12-11)

**Status: designed and approved by the owner (2026-12-11). Build it now.** On `feat/AR-200-newsletter-flow`,
after the newsletter and the exhibition order (BS1–BS4). Spec by Claude Design; Claude Code writes Built notes and
questions (Q-BS…) at the end.

An artist asked for sound for her whole exhibition. **It can be anything** (owner, 2026-12-11): music, the artist's own voice talking about the work, ambient sound. So the visitor-facing name is **Exhibition sound**, never "soundtrack" or "music". **This is not a sound work.** Sound works stay as they are
(library items hung on a wall, positional, 3 MB, the wall view's Sound). The background sound is one file per
exhibition, everywhere in the room at the same volume, set in the 3D editor, never in the library or on a wall.

## BS1 · Data and the file
- `Exhibition.exhibitionSound Json?`: `{ url, fileName, bytes, durationSec, volume (0–1, default 0.4), loop (default
  true), fadeInSec (0–10, default 3), duckDuringWorks (default true), credit (string ≤ 120, optional), transcript (text ≤ 20,000, optional),
  rightsConfirmedBy, rightsConfirmedAt }`. Part of the exhibition like its other room settings: it goes to visitors
  through today's publish flow (draft → the admin publishes), never directly. Ask before the migration.
- **Upload** `POST /api/exhibitions/[id]/background-sound` (artist of the exhibition, her gallerist, admin; the same
  permission as editing the room), R2 like sound works, under the exhibition's folder.
  - **MP3 or M4A (AAC) only**: they play in every browser, Safari included, and stream. Not WAV / FLAC (too heavy) or
    OGG (Safari). Checked by sniffing the file, not by its name.
  - **Up to 40 MB** (constant `EXHIBITION_SOUND_MAX_BYTES`; owner, 2026-12-11): about 28 minutes of music at
    192 kbps, or about 55 minutes of voice at 96 kbps mono. No separate duration limit: `durationSec` is read on the server for display only.
  - Recommended (said in the panel): music or ambient sound made to loop; a voice with Loop off. For a long talk,
    export MP3 at 96 kbps mono (the "too big" message says so).
  - Replacing deletes the old file from R2 after the new one is saved; Remove deletes it (and clears the field).
- **Rights**: the first upload asks to tick "I own this sound or have permission to use it in this exhibition." The
  server refuses an upload without it and stores who and when (`rightsConfirmedBy`, `rightsConfirmedAt`).

## BS2 · The 3D editor: a Sound tool and its panel (design `editor-sound-panel.dc.html`, `editor-sound-states.dc.html`)
- **Toolbar**: a new tool **Sound** in the ROOM group, after Panels, icon Phosphor **`Waveform`** (fits music and voice alike) (light; fill when its
  panel is open). Not `SpeakerHigh`: that is the sound works' icon (wall view), and the two must never look alike.
  Shown for everyone who can edit the room. Add it to `editorTools.ts` (the guide reads it).
- **Panel** (the `ToolPanel` shell: it opens on the right, full height, like every editor panel; it scrolls inside): icon tile `Waveform`, title **Exhibition sound**, line
  **Music, a voice, ambient sound: heard everywhere in the room.**
  - **No file yet:** a dashed drop area **Upload a sound** / "MP3 or M4A, up to 40 MB." / **Choose a file**, the rights
    checkbox above it (the drop area is disabled until it is ticked), and a hint: "Music or ambient sound: made to loop. A voice:
    turn Loop off."
  - **Uploading:** the file name and a progress bar "Uploading… 62%", **Cancel**.
  - **Refused:** a red line with the reason and what to do, e.g. "This file is 52 MB. The limit is 40 MB. Export it as
    MP3 at 192 kbps (or 96 kbps mono for a voice) and try again." / "This file type can't be used. Upload an MP3 or M4A."
  - **With a file:** a card with the file name, "4:12 · 6.8 MB", a **Play / Pause** preview button and a thin progress
    line with the time; **Replace** and **Remove…** (a confirm: "Remove the exhibition sound? Visitors won't hear it
    once you publish." red **Remove**). The preview plays in the editor only, at the panel's volume.
  - **Playback** card: **Volume** slider (0–100 %, default 40 %, ends "Quiet · Loud"); **Loop** switch (on, "Starts
    again when it ends"; off: "Plays once"); **Fade in** slider (0–10 s, default 3 s); **Quieter during works** switch
    (on, "Lowers to a quarter while a work's sound or video plays").
  - **Credit** (optional) field, e.g. "Sound: Marta Ruiz, Lluvia (2024)" or "Voice: the artist", "Shown to visitors with the sound."
  - **Transcript** (optional, for a voice): "What the voice says, for visitors who can't listen." Shown in About this
    exhibition (accessibility: deaf visitors, and anyone visiting in silence).
  - Info line: "Visitors start with it off and turn it on themselves."
  - Save area as the other panels (Unsaved changes, Save, Saved, refused save).

## BS3 · Visitors (design `visitor-sound.dc.html`)
**Off by default, always** (owner). Nothing downloads until a visitor turns it on (the `<audio>` element has
`preload="none"`), so it costs nothing to those who keep it off.
- **Before entering:** when the exhibition has sound, the room shows a window over the room, once the
  loader has gone (after the language window when there is one; it **replaces** today's "Sound & Video" notice, which
  becomes its last line when works have sound or video):
  - Icon `Waveform`, title **Listen while you visit**, text **This exhibition comes with sound. Turn it on, or visit in
    silence. You can change it at any time in the menu, top right.**, the credit in small gray if there is one.
  - A switch row **Exhibition sound**, **off**.
  - When works have sound or video: "Some works also have their own sound or video."
  - Black square **Enter the exhibition** (full width). Pressing it is the visitor's own action, so browsers allow the
    sound to start: with the switch on it fades in (`fadeInSec`); off, nothing plays.
  - The window shows on every entry (no "Don't show again": the choice itself is the point), and its × behaves as
    Enter with the switch as it is.
- **In the room's menu** (the existing one, top right): a new switch item **Exhibition sound** (`Waveform`), first among
  the sound items. When the exhibition also has works with sound or video, today's **Sound** item reads **Works'
  sound** so the two are clear; with no exhibition sound, nothing changes in the menu. Both are independent.
- **Playing:** loops (or plays once), at the set volume; lowered to a quarter while a work's sound or video plays
  (`duckDuringWorks`), back up after; continues in the wall view and in an artwork's details; pauses when the tab is
  hidden and resumes when it's back; stops on Leave exhibition. The choice holds for the visit (navigation inside the
  room), not across visits.
- Analytics (`track()`): `exhibition_sound_on` / `exhibition_sound_off`, with `where` window / menu. No personal data.

## BS4 · Guide and tests
- Guide: a short article "Exhibition sound" in the 3D editor group (upload, the four settings, "visitors start with it
  off"), plus the tool in the toolbar map; CLAUDE.md "Keep the guide current".
- Tests: upload route (type sniffing, size, duration, rights, permissions), the editor panel's states, the visitor
  window (off by default, Enter starts it only when on), the menu switch, ducking.

## Owner's answers (2026-12-11)
- **Q-BS1** File limit: **40 MB** (owner raised it from 20 MB, 2026-12-11).
- **Q-BS2** The credit also shows in "About this exhibition", one line at its end: **yes**. The transcript too, under it.
- It can be anything, e.g. the artist's voice: hence the name **Exhibition sound** and the optional transcript.

### While it was being built (owner, 2026-12-11)
These override the sections above.
- **The credit is required and shown** ("I don't want copyright issues"). No sound is uploaded, or its settings saved,
  without one. Visitors see it in the Listen while you visit window, in the room's menu under **Exhibition sound**, and
  at the end of About this exhibition.
- **The rights are confirmed for every file**, not only the first: Replace asks again, and stores again who and when.
- **The sound starts over** when a visitor begins again at the entrance: they leave and come back (the window offers it
  again, off), or they reach the exit and answer **Stay**.

## Built (Claude Code, 2026-12-11)
BS1–BS4 on `feat/AR-200-newsletter-flow`.
- **BS1** `Exhibition.exhibitionSound` (Json), on dev / staging. **Production needs it before the release.**
  `lib/exhibitionSound/`, `POST` / `DELETE /api/exhibitions/[id]/background-sound`; the settings are saved with the
  exhibition (`PUT /api/exhibitions/[id]`). The file goes from the browser straight to R2, then the server reads its first
  bytes and keeps it only if it is an MP3 or M4A. `rightsConfirmedBy` / `rightsConfirmedAt` never reach visitors.
- A sound that is replaced or removed while the published exhibition still plays it is deleted at the next publish, not
  before: the room that is live never loses its sound. `scripts/reconcile-r2.ts` knows both.
- **BS2** `editview/SoundPanel/`. The form (rights, credit, drop area) shows for the first file and for Replace, which
  also offers **Keep the current sound**. Closing the panel while a file uploads cancels it.
- **BS3** `exhibitions/view/ExhibitionSound/`. The volume goes through Web Audio, because iPhones ignore an `<audio>`
  element's own volume. `SceneAudioContext` now knows which works are heard (`worksPlaying`): a video that is muted, or
  at volume 0, doesn't lower the sound.
- The window's icon while the sound is off is `WaveformSlash`; the board drew a crossed-out speaker, which is the sound
  works' icon.
- **BS4** Guide article `exhibition-sound.mdx` (9b) with four pictures; the toolbar's pictures retaken with **Sound**.
  Tests: `e2e/exhibition-sound.spec.ts` (route, snapshot, player), `e2e-3d/exhibition-sound.spec.ts` (window, menu,
  panel, in a real room), `e2e/editor-one-panel.spec.ts`.

## Questions
- **Q-BS3** (Claude Code) The credit says whose sound it is; it isn't a license. The gallery relies on the artist's
  tick. _Meanwhile:_ nothing checks the sound itself. Commercial music needs a license whatever the credit says: should
  the contract with artists (or the panel) say so in so many words?
- **Q-BS4** (Claude Code) A work's video that plays on its own all the time keeps the sound at a quarter for the whole
  visit. The artist can turn **Quieter during works** off. OK?
