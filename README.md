# Kick Craft

A kick drum to shape in the browser. It has three layers, and each one has its own level and its own attack:

- **Body**: a sine with a pitch sweep, a decay and a drive (fold, clip or crush).
- **Click**: a second, short oscillator with its own note, sweep and pitch curve, and a burst of noise. It plays beside the body, or bends it (FM), or multiplies it (ring).
- **Rumble**: the kick through a delay and a small dark reverb, with an LFO on its level and its low-pass. Its length, its delay and its LFO are parts of a bar at the tempo.

The picture is the engine's own output for one hit, and a playhead shows where the sound is. A small step pattern plays the kick, and a drone lets you hear the ducking.

It is the draft of the kick drum of BOURDON (before: DR1), a drone firmware for the FM-1. The text below the instrument says how the kick is built and where its controls go on the FM-1.

## Use it

Open `index.html` in a browser. It is one file, with no build step and no dependency. The fonts come from Google Fonts; without them the page uses the system's fonts.

For the most exact timing, serve the folder, so the browser runs the engine in its audio thread:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`. From a file, the engine runs in the page's own thread: the sound is the same, the timing is less exact. The line below the picture says which one runs.

The presets you save stay in your browser.

In Presets, Share Kick copies a link with the kick as it plays now: one value for each knob, with no markers. The person who opens the link gets it as a temporary kick, and no saved preset changes. Export File writes a file with the current preset and all its markers, or with all the saved presets: the Export list selects which. Import Preset… adds each preset of a file as a new preset. A link needs the page at a web address: a link made from a file on your disk opens only on your computer.

In the texture's panel, TEXTURE RATE lets you hear the texture as the FM-1 plays it: FULL is the page's own sound, and FM-1 runs the texture at 1/8 of the FM-1's sample rate, as the firmware does. The choice is not saved with the kick, and the page opens on FULL.

Below the picture, KICK TUNE tunes the parts of the drum together, from -24 to +24 semitones: the body's PITCH and the click's TUNE move by it, and the texture's share of the body with them. With TEXTURE TUNE on, the texture's own OPEN, LOW CUT and HIGH CUT move by it too. Both are values of the kick, saved with it; a preset from before them has 0 st and OFF and sounds as it did. The rumble's own filters do not move.

Below the picture, FM-1 DRIVE is the DRIVE knob of the FM-1's kick: a tube stage at the end of the kick, the firmware's own code in whole numbers, for the sound and for the picture. Its upper half rounds before its lower one, and a loud hit sags. Up to 70 % it is one tube; from there to 100 % a second tube comes in after the first and rounds the other half too. It is not saved with the kick, and the page opens with it at 0 %, where the kick is as it is.

## Test it

```sh
node tests/engine.test.js
```

The test runs the sound engine of `index.html` in node, with no browser.

## Licence

Kick Craft is under the GNU General Public License, version 3 only (GPL-3.0-only): see [LICENSE](LICENSE).

The kick takes its controls from the manuals of the Shakmat Battering Ram and the Ohmforce Bohm. It has no code from them; the wave, the curves and the ranges are estimates.
