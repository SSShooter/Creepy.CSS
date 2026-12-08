# Creepy.CSS v2

A creepy UI kit. Plain modern CSS, plus a small WebGL script for the parts that have to bleed.

- No preprocessor, no dependencies, no build step.
- Everything is scoped under `.creepy` — put it on `<body>` or on any container.
- Without WebGL (or without JS at all) every effect degrades to a pure-CSS fallback.

Open `index.html` for the live demo.

## Quick start

Install from npm:

```sh
npm install creepy.css
```

Import the CSS and JS (paths resolve inside the package):

```html
<head>
  <link rel="stylesheet" href="node_modules/creepy.css/creepy.css" />
</head>
<body class="creepy creepy-atmosphere">
  <div class="creepy-scroll-progress"></div>
  ...
  <script type="module">
    import 'creepy.css';
  </script>
</body>
```

Or with a bundler (Vite, webpack, esbuild…):

```js
import 'creepy.css/creepy.css';
import 'creepy.css';
```

Or without any install, straight from a CDN:

```html
<head>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/creepy.css@2/creepy.css" />
</head>
...
<script src="https://cdn.jsdelivr.net/npm/creepy.css@2/creepy.js"></script>
```

Fonts (`creepyfont/`) and `cursor.png` ship inside the package and are referenced by relative URLs in `creepy.css`, so importing the stylesheet as-is keeps them working. `bgm.mp3`, `eye.svg` and the other demo assets are not included — grab them from the repo if you want the demo page.

`creepy.js` initialises itself on `DOMContentLoaded`; it finds every `.creepy` root and upgrades the checkboxes and bloody boxes inside it.

## The eye checkbox

The thing this kit was built for: a checkbox that opens a blood-red eye when it is checked.

```html
<!-- wrapped label -->
<label class="creepy-check"><input type="checkbox" checked /> Films</label>

<!-- or input + label -->
<input type="checkbox" id="fear" /><label for="fear">Films</label>
```

- Checked → the lids snap open with a spring overshoot, the iris follows the pointer, it blinks now and then.
- Unchecked → a sealed slit with a red glow leaking out of it.
- `--creepy-eye-w` sets the size (default `2.75em`); `.creepy-check--hero` makes a huge one.
- Add `role="switch"` to opt out and get the `.creepy-switch` vein instead.
- No WebGL → a CSS eye (two intersecting ellipse masks) with the same open/close behaviour.

## Bloody box

```html
<div class="creepy-box">This is a BLOODY BOX.</div>
```

Blood pools under the bottom edge, drips, and lets go. Click the box, or scroll the page, to make it bleed harder. Without WebGL you get an SVG-masked drip edge instead.

## What is in the box

| Area | Classes |
| --- | --- |
| Layout | `.creepy-container`, `.creepy-sr`, `.creepy-code` |
| Type | `.creepy-onryou`, `.creepy-zomzi`, `.creepy-death`, `.creepy-dhand`, `.creepy-blood`, `.creepy-arterial`, `.creepy-bone`, `.creepy-ash` |
| Buttons | `button`, `.creepy-btn`, `.creepy-btn--bone`, `.creepy-btn--ghost`, `.creepy-btn--curse` |
| Inputs | `.creepy-field` + `.creepy-field__hint` / `.creepy-field__error`, `textarea`, `select` |
| Choices | `.creepy-check` (eye), radio (slit pupil), `.creepy-switch`, `input[type=range]`, `progress` |
| Data | `table`, `.creepy-table--sticky`, `ul` / `ol` (skull markers) |
| Surfaces | `.creepy-box`, `.creepy-card`, `.creepy-divider` / `hr`, `details`, `dialog`, `[popover]`, `.creepy-tip` |
| Small parts | `.creepy-badge` (`--bone`, `--bile`), `.creepy-spinner` |
| Effects | `.creepy-flash`, `.creepy-glitch`, `.creepy-vertical`, `.creepy-scroll-progress`, `.creepy-reveal`, `.creepy-atmosphere`, `.creepy-jumpscare` |

## JavaScript API

```js
creepy.version                    // '2.0.0'
creepy.init(root)                 // scan one root; creepy.refresh() rescans everything
creepy.setCurse(0.8)              // 0 calm … 1 cursed: drives both the CSS and the shaders
creepy.eye(canvas, { open: true }) // a free-standing eye on a canvas you provide
creepy.screech(0.7)               // synthesised sting (WebAudio), no asset file
creepy.gl                         // the shared WebGL context, or null
creepy.eyes / creepy.drips        // live instances
```

A range input with `data-creepy-curse` is wired to `setCurse`:

```html
<input type="range" min="0" max="1" step="0.01" value="0.35" data-creepy-curse />
```

Jumpscare — an image, or a full-screen eye that snaps open when no source is given:

```js
const scare = creepy.jumpScare();          // or creepy.jumpScare('scary.jpg', { sound: false })
scare.show(1000);                          // show for 1s
scare.loop(60000, 1000);                   // every minute, for 1s
scare.cancelLoop();
scare.hide();
scare.destroy();
```

## Modern CSS used

`@property` · native nesting · `:has()` · `:is()` / `:where()` · `color-mix()` + `oklch()` · container queries · scroll-driven animations · `mask` / `mask-composite` · `interpolate-size` + `::details-content` · `transition-behavior: allow-discrete` + `@starting-style` · `:user-invalid` · `field-sizing` · anchor positioning · `text-wrap` · `prefers-reduced-motion`

The newest of these (scroll-driven animations, `interpolate-size`, anchor positioning, `field-sizing`) are wrapped in `@supports` or degrade to a static result, so an older browser still gets a usable page.

Verified in Chrome only. Expect it to work in current Chrome / Edge, Safari 18+ and Firefox 128+.

## Credits

- Fonts from [ankokukoubou.com](http://www.ankokukoubou.com/)
- BGM by Music Atelier Amacha
- Icons by [Freepik](https://www.freepik.com) from [flaticon.com](https://www.flaticon.com), CC BY 3.0
- Main colour `#af111c`
- References: [Japanese horror](https://en.wikipedia.org/wiki/Japanese_horror)
