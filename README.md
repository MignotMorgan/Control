# Control

[Français](README.fr.md)

Windows and controls drawn on a canvas, in plain JavaScript, with no dependency:
moving, resizing, drag and drop, basic controls, plain and rich text fields, themes.
[MapIso](https://github.com/MignotMorgan/MapIso) uses it for its interface.

## Run the demos

```
git clone https://github.com/MignotMorgan/Control.git
```

Start a server from the `Control` folder, for example with Python:

```
cd Control
python -m http.server 5501
```

Then open:

- <http://localhost:5501/examples/>: the list of demos;
- <http://localhost:5501/examples/basic-controls.html>: the basic controls;
- <http://localhost:5501/examples/controls.html>: windows, moving, drag and drop;
- <http://localhost:5501/examples/rich-text.html>: the rich text;
- <http://localhost:5501/examples/embedded.html>: two Controls in an ordinary page.

Opening these files directly does not work: browsers refuse to load modules from a local file.

## An example

A window with a control you can move with the right button. The file is an HTML page
placed in the `Control` folder:

```html
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script type="module">
    import './runtime.js';                    // connects Control to the browser
    import { Factory } from './factory.js';
    import { FactoryForm } from './form.js';

    const form = new FactoryForm().create(40, 40, 600, 400);   // x, y, width, height
    form.canMove = true;
    form.canResize = true;

    const control = new Factory().create(20, 20, 150, 100);
    control.canMove = true;
    control.customTheme().background.color = "#ffd54f";
    form.add(control);
</script>
</body>
</html>
```

## The basic controls

Each control is in its own file, in `Controls/`, with its factory:

| Control | Factory | File | Properties | Event |
|---|---|---|---|---|
| Label | `FactoryLabel` | `controllabel.js` | `text`, `align` | |
| Button | `FactoryButton` | `controlbutton.js` | `text`, `align` | `onClick()` |
| Check box | `FactoryCheckBox` | `controlcheckbox.js` | `text`, `checked` | `onChange()` |
| Scroll bar | `FactoryScrollBar` | `controlscrollbar.js` | `value`, `max`, `page`, `step`, `horizontal` | `onChange()` |
| List | `FactoryList` | `controllist.js` | `items`, `selectedIndex`, `selectedItem` | `onChange()` |

```js
import { FactoryButton } from './Controls/controlbutton.js';

const button = new FactoryButton().create(20, 20, 120, 36);
button.text = "OK";
button.onClick = () => console.log("clicked");
form.add(button);
```

- `enabled = false` disables a control and everything inside it: no mouse, no keyboard, and the basic
  controls fade.
- Their colours are in `Theme.control`: `button.customTheme().control.color = "#ffd54f"`.
- Writing a property (`checked = true`) does not call the event, which only reports what the user does.
- Tab and Shift+Tab go from one control of the window to the next, from top to bottom then from left to right.
  `tabStop = false` leaves one out. In a text field, Tab writes a tab; `acceptsTab = false` lets it out.
- A list only draws its visible rows. Its items can be objects: `list.itemText = user => user.name`.
  With a finger, it scrolls with its bar, not by dragging the rows.
- For your own control, override `Mouse.click()`, and extend `DrawFlat` (`draw.js`) to get the same look.

These controls are drawn: a screen reader does not see them.

## In a part of the page

Importing `runtime.js` gives the whole page to Control. To put it in an element, and to be able to stop it,
use `start()` instead:

```js
import { start } from './browser.js';

const app = start({ container: document.getElementById('editor') });
const form = new FactoryForm(app.desktop).create(10, 10, 300, 200);   // from the corner of the element

app.stop();   // removes the listeners and destroys the windows
```

Each `start()` has its own desktop (`app.desktop`): its windows, its mouse, its focus. Several Controls
can live in the same page. Without a desktop, `new FactoryForm()` creates the window in `Core`, the one of the whole page.

## With the mouse and with a finger

| Action | Mouse | Finger or pen |
|---|---|---|
| Click, write, select | left button | touch, drag |
| Drag and drop (`canDrag`) | left button | drag |
| Move (`canMove`) | right button | long press (half a second), then drag |
| Resize (`canResize`) | right button, on an edge | long press near an edge, then drag |

A finger on a Control window neither scrolls nor zooms the page. Only one finger is followed at a time.
The wheel and the middle button have no equivalent with a finger.

## How it is organised

- A control is assembled by a factory (`factory.js`) from parts that can be replaced:
  mouse, keyboard, drawing, moving, theme… They are read from the control: `control.mouse`, `control.size`,
  `control.drawing`, `control.paint`.
- `dispatcher.js` holds the logic and knows nothing about the browser.
- `core.js` holds the desktops: what the windows share.
- `browser.js` (events), `paint.js` (canvas) and `theme.js` (images) talk to the browser.
- `Controls/` holds the ready-made controls, `examples/` the demos, `tests/` the tests.
- A window is only repainted if its image changes: the painter (`Paint`) records the drawing orders of each
  frame and compares them with those of the previous one. There is nothing to call after a change. Code that
  paints on `paint.context` itself is painted on every frame.
- The drawing is sharp on high-density screens (Retina, Windows at 125 % or more): the canvas gets
  as many pixels as the screen has, up to `PaintCanvas.maxDensity` (2 by default, adjustable).

## Test

`npm test` checks the logic in a few seconds, without a browser and without installing anything.

`npm run test:browser` opens Control in Chromium, Firefox and WebKit (the engine of Safari), with
[Playwright](https://playwright.dev). It needs Node 20 or later, and the tool and its browsers have to be
installed once (more than a gigabyte):

```
npm install
npx playwright install
```

GitHub runs both on every push.

## Status

Alpha version: names and behaviour may still change.
