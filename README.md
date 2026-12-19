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
- <http://localhost:5501/examples/window.html>: a file explorer: standard window, menu, tree, splitter, table, dialogue boxes, drop-down list, tabs;
- <http://localhost:5501/examples/editor.html>: a screen editor: palette, selection, properties, several screens in a project, saving in JSON, a file to export;
- <http://localhost:5501/examples/screen.html>: the program that uses the screens drawn in the editor, without the editor;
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
| Label | `FactoryLabel` | `controllabel.js` | `text`, `align`, `wrap` | |
| Button | `FactoryButton` | `controlbutton.js` | `text`, `align`, `wrap`, `image`, `imageMode` | `onClick()` |
| Check box | `FactoryCheckBox` | `controlcheckbox.js` | `text`, `checked`, `wrap` | `onChange()` |
| Scroll bar | `FactoryScrollBar` | `controlscrollbar.js` | `value`, `max`, `page`, `step`, `horizontal` | `onChange()` |
| List | `FactoryList` | `controllist.js` | `items`, `selectedIndex`, `selectedItem` | `onChange()` |
| Image | `FactoryImage` | `controlimage.js` | `image`, `imageMode` | |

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
- A text keeps its line breaks (`"Score\nLevel"`). With `wrap = true`, it also goes to the next line between
  two words to fit the width, which suits a paragraph; if it is higher than the control, its first lines are
  shown. A word wider than the control stays whole and is cut at its edge. `wrapLines(text, width, measure)`
  (`draw.js`) gives these lines. The status line of the editor uses it.
- Tab and Shift+Tab go from one control of the window to the next, from top to bottom then from left to right.
  `tabStop = false` leaves one out. In a text field, Tab writes a tab; `acceptsTab = false` lets it out.
- A list only draws its visible rows. Its items can be objects: `list.itemText = user => user.name`.
  With a finger, it scrolls with its bar, not by dragging the rows.
- For your own control, override `Mouse.click()`, and extend `DrawFlat` (`draw.js`) to get the same look.

**Images.** An image is given by its address, as the page would write it, and adapts to the rectangle of its
control: there is no anchor and no scale to set.

```js
import { FactoryImage } from './Controls/controlimage.js';

const logo = new FactoryImage().create(20, 20, 240, 160);
logo.image = "images/logo.png";      // loaded once, whatever the number of controls that show it
logo.imageMode = 'contain';          // how it is placed in the rectangle
form.add(logo);
play.image = "images/play.png";      // a button: its image is drawn behind its text
window.image = "images/menu.png";    // a window: the background of its content
```

| `imageMode` | The image | Deformed | Cut |
|---|---|---|---|
| `'contain'` | is whole, centred; the rectangle may show beside it | no | no |
| `'cover'` | fills the rectangle, centred | no | what goes past |
| `'stretch'` | fills the rectangle | if its shape is not that of the rectangle | no |
| `'none'` | keeps its own size, from the top left corner | no | what goes past |

- `'contain'` is what an image and a button start with; a window starts with `'stretch'`. Another text is refused.
- While the image is not loaded, or if its address is wrong, nothing is drawn, and no error is raised. In the
  screen editor, the image control then draws a frame with its address, so that it can be seen and taken.
- A button without a text is a button made of an image; the tint of the mouse over it is still drawn.
- An image can have a name instead of an address: `ThemeImages.define('logo.png', source)` (`theme.js`), source
  being an address or the image itself (`data:image/png;base64,…`). A control that says `image = 'logo.png'`
  then shows it. `defined(name)`, `names` and `forget(name)` go with it. The images a project carries are
  named that way (see "A project: several screens").
- Not there yet: another image when the button is pressed or disabled; a part of a larger image (a sprite sheet).

These controls are drawn: a screen reader does not see them.

## A standard window, laid out by docking

`FactoryWindow` (`Controls/controlwindow.js`) creates a window with a title bar. With the left button, the bar moves
it and its edges resize it; it has a close and a maximise button, and a click brings it in front of the others.

Each control has a `dock`: `'top'`, `'bottom'`, `'left'`, `'right'` or `'fill'`. Its parent then places and sizes
it, and follows every change by itself:

```js
import { FactoryWindow } from './Controls/controlwindow.js';

const explorer = new FactoryWindow().create(40, 40, 640, 420);
explorer.title = "Explorer";

const status = new FactoryLabel().create(0, 0, 100, 28);
status.dock = 'bottom';            // the whole width, 28 high
const folders = new FactoryList().create(0, 0, 170, 100);
folders.dock = 'left';             // 170 wide, the height that is left
const files = new FactoryList().create(0, 0, 100, 100);
files.dock = 'fill';               // all that is left
for(const control of [status, folders, files]) explorer.add(control);
```

- The children are served in order: the first takes its edge whole, the next ones share what is left.
- `title`, `closable`, `maximizable`, `minWidth`, `minHeight`, `maximize()`, `restore()`; `onClosing()` can refuse the close button.
- A container that is not docked to its final size should have `clip = true`: otherwise its children are pushed back inside it.
- With a finger, the title bar moves the window; its edges are resized by a long press.

## A tree, a table, a splitter and a menu

Four controls, each in its file in `Controls/`, to build the usual window of an application:

| Control | Factory | File | Properties | Events |
|---|---|---|---|---|
| Tree | `FactoryTree` | `controltree.js` | `roots`, `selectedNode`, `indent` | `onChange()`, `onExpand(node)`, `onCollapse(node)` |
| Table | `FactoryTable` | `controltable.js` | `columns`, `items`, `sortColumn`, `sortDescending` | `onChange()`, `onSort(column)` |
| Splitter | `FactorySplitter` | `controlsplitter.js` | `min`, `max`, `target` | `onChange()` |
| Menu | `FactoryMenu` | `controlmenu.js` | `items`, `show(x, y)`, `close()` | `onClick(item)` of each item, `onHide()` |
| Menu bar | `FactoryMenuBar` | `controlmenu.js` | `menus`, `open(index)`, `close()` | |

```js
const tree = new FactoryTree().create(0, 0, 190, 100);
tree.dock = 'left';
tree.roots = [{ text: "Documents", expanded: true, children: [{ text: "Invoices" }] }, { text: "Pictures" }];

const splitter = new FactorySplitter().create();
splitter.dock = 'left';            // placed after the tree: it resizes it

const table = new FactoryTable().create(0, 0, 100, 100);
table.dock = 'fill';
table.columns = [{ title: "Name", key: 'name', width: 220 }, { title: "Size", key: 'size', width: 90, align: 'right' }];
table.items = [{ name: "Letter.txt", size: 2 }, { name: "Report.txt", size: 48 }];
table.onSort = column => table.items.sort((a, b) => (table.sortDescending ? -1 : 1) * (a[column.key] < b[column.key] ? -1 : 1));

const bar = new FactoryMenuBar().create();
bar.dock = 'top';
bar.menus = [{ text: "File", items: [{ text: "New", onClick: () => {} }, { separator: true }, { text: "Close", enabled: false }] }];
```

- The tree and the table are lists: same keys, same scroll bar, only the visible rows are drawn.
- A node of the tree is an ordinary object: `{ text, children, expanded }`. Left and Right, a double click or a click
  on its sign open and close it. `canExpand(node)` and `onExpand(node)` let the children be loaded only when needed.
- The table does not sort by itself: a click on a header sets `sortColumn` and `sortDescending`, draws the
  arrow, and calls `onSort(column)`, where the application sorts `items`. `sortable: false` leaves a column out.
  The right edge of a header resizes its column. A cell shows `item[column.key]`, or `column.text(item)`.
- The splitter resizes the docked control placed just before it, on the same side.
- A menu opens over everything and can go past its window. A press elsewhere or Escape closes it, and that
  press does nothing else. For the menu of a right click, see "Editing or in use" below.
- An item with `items` opens a sub-menu beside the menu: `{ text: "Export", items: [{ text: "As text", onClick }] }`.
  It opens when the mouse comes over it, on a click, or with Right; Left or Escape closes it alone.
- An item shows its shortcut on its right: `{ text: "Save", shortcut: "Ctrl+S", onClick }`. The shortcuts of a menu
  bar work while its window has the focus, for the keys the focused control does not use itself (Del in a text
  field stays in the field). A browser keeps some for itself (Ctrl+N, Ctrl+T, Ctrl+W): choose others.
  For a menu without a bar: `findShortcut(menu.items, keys)`, or the part `Keyboard.shortcut(keys)` of a control.
- An item can name an action instead of holding a function: `{ text: "Save", action: 'save' }`. It is called
  after `onClick`, with the control the menu was opened for (the menu bar, or the control of the right click),
  the text the item gives it (`value: 'options'`, undefined if none) and the item. The name and the text are
  written in JSON with the menu bar: see "The actions" below.
- Not there yet: icons, check marks in the menus.

## Dialogue boxes, modal windows and a drop-down list

```js
import { Dialog } from './Controls/controldialog.js';
import { FactoryDropDown } from './Controls/controldropdown.js';

await Dialog.message("Saved.");
if(await Dialog.confirm("Delete this file?", { title: "Delete" })) remove();    // true or false
const name = await Dialog.prompt("Its name:", { value: "New file" });           // the text, or null if cancelled

const kinds = new FactoryDropDown().create(20, 20, 150);
kinds.items = ["All types", "Text", "Pictures"];
kinds.selectedIndex = 0;
kinds.onChange = () => show(kinds.selectedItem);
```

- A dialogue box is a standard window that is **modal**: while it is open, the mouse and the keyboard only go to
  it, and the windows behind it wait, shaded. Enter chooses its default button, Escape its cancel button.
- `Dialog.labels` holds the texts of the buttons (`ok`, `cancel`, `yes`, `no`): change them for another language.
- For your own box: `new FactoryDialog().create()`, then `title`, `text`, `buttons` (`[{ text, value, default, cancel }]`),
  `prompt`, `show()`, and `onAnswer(value)` or the `answer` event.
- Any window can be modal: `form.modal = true`. Windows opened in front of it (a menu, another box) still work.
- The drop-down list opens a list over everything, which can go past its window and scrolls beyond `maxRows` (8).
  Closed, the arrows choose; Enter, Space or Alt+Down open it. `itemText` serves objects, as for the list.
- `ControlPopup` (`Controls/controlpopup.js`) is the small window the menu and the drop-down list open: use it for
  your own (a colour picker, a calendar).
- Not there yet: a default button that looks different, a drop-down list in which one can type.

## Tabs

```js
import { FactoryTabs } from './Controls/controltabs.js';

const tabs = new FactoryTabs().create(0, 0, 400, 300);
tabs.dock = 'fill';
tabs.addPage("Properties", properties);     // any control: it fills the room below the bar
tabs.addPage("Layers", layers);
tabs.onChange = () => console.log(tabs.selectedPage.title);
```

- Only the chosen page is shown and can be used; Tab goes through the bar and that page only.
- `selectedIndex`, `selectedPage`, `select(index)`, `pages`, `removePage(index)`; a title is changed with `page.title = "…"`.
- With the keyboard, when the bar has the focus: Left, Right, Home and End.
- While they are designed in an editor, a press on a title shows its page without calling `onChange()`.
- Too many tabs for the width: they share it, and their titles are cut.
- Not there yet: a close button on a tab, a bar that scrolls, a bar at the bottom or on a side.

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
| Move (`canMove`), while editing | right button | long press (half a second), then drag |
| Resize (`canResize`), while editing | right button, on an edge | long press near an edge, then drag |
| Open the menu of a control (`contextMenu`), in use | right button, or the Menu key, or Shift+F10 | long press, then lift |
| Move or resize a standard window | left button, on its title bar or an edge | drag its title bar; long press near an edge |

A finger on a Control window neither scrolls nor zooms the page. Only one finger is followed at a time.
The wheel and the middle button have no equivalent with a finger.

Every control, window or not, tells what the user does to it, and can be held between two sizes:

```js
control.onMove = () => save(control.inside.x, control.inside.y);         // at each step of a move
control.onResize = () => save(control.size.width, control.size.height);  // at each step of a resize
control.minWidth = 120;                                                   // 0 by default
control.minHeight = 80;
control.maxWidth = 600;                                                   // no limit by default
```

- `onMove` and `onResize` only report the user: the mouse, a finger, a splitter, the maximise button of a window.
  A place or a size written by the code (`move.to`, `resize.to`, the docking) calls nothing.
- `minWidth`, `minHeight`, `maxWidth` and `maxHeight` hold the user back in the same way, and not the code.
- Escape, during a move or a resize, puts the control back where and as it was.
- A window cannot be dragged where it could no longer be grabbed: its top stays in the page, and 40 pixels of it
  stay inside (`desktop.transformation.keep`; 0 for no limit). When the page shrinks, a window left outside comes back.

### Editing or in use: the right button

A desktop has two modes, because the right button cannot do both things at once:

| `desktop.editing` | The right button (and the long press) | For whom |
|---|---|---|
| `true` (by default) | moves and resizes the controls that allow it (`canMove`, `canResize`) | the one who builds the screen |
| `false` | moves nothing; opens the menu of the control | the one who uses it |

In both modes, a standard window is moved by its title bar and resized by its edges, with the left button.

```js
import { Core } from './core.js';
import { FactoryMenu } from './Controls/controlmenu.js';

Core.editing = false;                              // in use
const menu = new FactoryMenu().create();
menu.items = [{ text: "Open", onClick: open }, { text: "Delete", onClick: remove }];
table.contextMenu = menu;                          // serves the table and what it contains

table.events.on('contextMenu', (table, event) => { // just before it opens
    event.menu.items[1].enabled = table.selectedItem !== null;
    // event.menu = another;  event.cancel = true;  event.x, event.y: where it opens, in the control
});
```

- The menu of a control serves what it contains, down to a control that has its own.
- The menu opens on a right click: pressed and released on the same control. The Menu key and Shift+F10 open the
  menu of the control that has the focus, near its corner; `event.keyboard` is then `true`.
- `event.target` is the control under the mouse. A control that listens to `contextMenu` needs no menu of its
  own: its listener gives one, `event.menu`.
- While the desktop is edited, no menu opens: the right button belongs to the move.
- Not there yet: the menu opens when the finger is lifted, not during the long press.

### Drag and drop: a control, or data

| What is dragged | How | What happens at the drop |
|---|---|---|
| A control | `control.canDrag = true` | it follows the mouse, and becomes a child of the target |
| Data | a listener of `dragStart` gives `event.data`; or `list.dragRows = true` | the control stays in place, a label follows the mouse, the target reads `event.data` |
| Text or files from the computer | nothing to set | the target reads `event.data.text` and `event.data.files` |

The target is the control under the mouse, or the first one that contains it, with `canDrop = true`.

```js
table.dragRows = true;                 // a row of a list, a table or a tree is carried: its item is the data
tree.canDrop = true;

tree.events.on('dragOver', (tree, event) => { event.cancel = !canTake(event.data); });   // refuse: the cursor forbids
tree.events.on('drop', (tree, event) => move(event.data, tree.items[tree.rowAtMouse()]));
table.events.on('dragEnd', (table, event) => log(event.result));   // 'dropped', 'refused' or 'cancelled'

slot.canDrag = true;                   // any control: it stays in place and carries what its listener gives
slot.events.on('dragStart', (slot, event) => { event.data = slot.item; event.text = slot.item.name; });
```

- Six events: `dragStart` and `dragEnd` for the source; `dragEnter`, `dragOver`, `dragLeave` and `drop` for the
  target. Each listener receives `{ source, target, data, text, x, y, cancel }`; `x` and `y` are in its control.
- `event.cancel = true` in `dragStart` refuses the drag; in `dragEnter` or `dragOver`, it refuses the drop.
  The parts still decide too: `control.drag.validate(target)` and `control.drop.validate(source)`.
- The cursor forbids where the drop would be refused, and outside every target. Escape gives up: a dragged control
  goes back to its place.
- `event.text` is the label that follows the mouse; without a text, no label. `list.dragText(index)` chooses it for a row.
- A control of your own starts carrying from its code: `desktop.dragDropManager.carry(control, data, text)`, in
  `Mouse.dragLeft()`, called at each move while the left button pressed on it is held.
- Not there yet: an image instead of the label; dragging towards another application.

## Events

A control tells what the user does in two ways, which work together:

```js
button.onClick = () => save();                                // its method: one function, replaced by the next

const stop = button.events.on('click', button => log(button.id));   // listeners: as many as needed
button.events.on('click', other);
stop();                                                       // or button.events.off('click', listener)
```

- The method is called first, then the listeners in the order they were added. A listener receives the control,
  then what the event tells: `table.events.on('sort', (table, column) => …)`.
- The events of the ready-made controls: `click`, `change`, `move`, `resize`, `sort`, `expand`, `collapse`, `hide`,
  `answer`, `closing`, `closed`, `contextMenu`, `select`, `deselect`, `remove`, and the six of the drag and drop. An unknown name is refused, so that a typing mistake does not stay silent.
- The events of every control, told after it did its own work:

| Event | What the listener receives after the control |
|---|---|
| `mouseEnter`, `mouseLeave` | nothing |
| `mouseMove` | `{ x, y }`, in the control |
| `mouseDown`, `mouseUp` | `{ button, x, y }`; `button` is `'left'`, `'right'` or `'middle'` |
| `mouseClick` | `{ button: 'left', x, y }`: pressed then released on the same control |
| `mouseWheel` | `{ deltaX, deltaY, x, y, used }`; `used`: the control scrolled with it |
| `keyDown`, `keyUp` | `{ key, keyCode, shift, ctrl, alt, meta, capslock, repeat }`, for the control that has the focus |
| `focus`, `blur` | nothing |

- `click` is what a button tells, with the mouse or the keyboard; `mouseClick` is the mouse on any control.
- `closing` can refuse: `form.events.on('closing', (form, event) => { event.cancel = true; })`. All its listeners
  are asked; `onClosing()` still refuses by returning `false`.
- The mouse, keyboard and focus events only tell: a listener cannot stop a key or the wheel.
- `move` and `resize` give the place `{ x, y }` or the size `{ width, height }` from before.
- Every listener is called even if one throws; the first error is thrown again at the end.
- For a control of your own: `Events.register('launch')` once, then `this.notify('launch', speed)` calls
  `onLaunch(speed)` and the listeners.

## Saving a screen in JSON

A control writes itself, with what it contains, in plain JSON values; `Controls` (`serialize.js`) creates it again.

```js
import { Controls } from './serialize.js';
import { storage } from './browser.js';

storage.set('screen', Controls.toJSON(window));        // { version: 1, control: { type: 'window', … } }

const again = Controls.fromJSON(storage.get('screen')); // the window opens, with its controls
again.find('save').onClick = save;                      // functions are not written: connect them again by id
```

| Written | Not written |
|---|---|
| the type, the place, the size, the borders | functions and listeners (`onClick`, `events.on`) |
| the settings that changed since the creation (`dock`, `canMove`, `text`, `title`…) | the data of the program: rows, nodes and items that hold more than plain values (see below) |
| the theme, if it is not the default one | the focus, the scrolling |
| the children; the pages of tabs; the columns of a table; the menus of a menu bar | menus, dialogue boxes: the program opens them |

- The rows of a list are written when they are texts, numbers or booleans; those of a table when each is an
  ordinary object of such values (`{ name: "Sword", price: 12 }`); the nodes of a tree when they hold nothing but
  `text`, `children` and `expanded`. With anything else in them (an object, a function, a key of your own in a
  node), they are the data of the program: it gives them again after reading.
- A setting left at the value its class gives it is not written: a button is `{ type, x, y, width, height, border, text }`.
- `control.find(id)` gives the first control with this id among a control and what it contains.
- An unknown type, a missing number, a value of the wrong kind or another version is refused with a message that
  says where; nothing is left half created.
- `storage` (`browser.js`) keeps JSON values in the browser from one visit to the next: `get`, `set`, `remove`.
- `files` (`browser.js`) reaches the files of the user: `files.save(name, text)` hands a file over (the browser
  downloads it), `await files.open()` asks for one and gives `{ name, text }`, or `null`. Both need the user to be
  acting: call them from a click or a key.
- For a control of your own, give its factory a name and register it, and say what it writes:

```js
class Gauge extends Control {
    level = 0;
    writeState(){ return { ...super.writeState(), level: this.level }; }
}
class FactoryGauge extends Factory {
    static type = 'gauge';
    createControl(){ return new Gauge(); }
}
Controls.register(FactoryGauge);
```

- The format is at version 1. It is young: it may still change before the first release.
- `control.write()` is the JSON of one control; `JSON.stringify(control)` gives the same, except for a rich text,
  whose `toJSON()` is its document alone, as before.
- Not there yet: a menu of the right click, the target of a splitter.

### What a saved button does: the actions

A function is not written in JSON; a name is. The program declares its actions once, and a control says which one
each of its events calls:

```js
import { Actions } from './actions.js';

Actions.register('startGame', control => game.start());                // the program: what can be done
button.actions = { click: 'startGame' };                               // the screen: who does it, written in JSON

// One action for many buttons: the screen gives it a text.
Actions.register('openScreen', (control, value) => game.open(value));
options.actions = { click: { action: 'openScreen', value: 'options' } };
credits.actions = { click: { action: 'openScreen', value: 'credits' } };
```

- When the button tells `click`, its method is called (`onClick`), then its listeners, then the action.
- An action always receives `(control, value, ...values)`: the control, the text the screen gives (undefined if
  none), then what the event tells. **Changed**: before, what the event tells came right after the control; an
  action that reads it now takes it one place further.
- The value is a text; an action that needs a number converts it. `Actions.named(entry)` reads either way of
  writing: `{ action, value }`, or null.
- Any event can have an action: `{ change: 'setSound' }` on a check box, `{ closed: 'backToMenu' }` on a window.
- A name that is not declared does nothing, so a screen drawn before the program still opens; `Actions.has(name)`
  says what is missing. Declare the actions before the user can click.
- `actions` is empty by default, and then nothing is written. An event that does not exist is refused when read.
- The items of a menu name actions too: `{ text: "Options", action: 'openScreen', value: 'options' }`, called with
  the menu bar, the value and the item.
- Not there yet: a value that is not a text (a number, a list), and more than one value.

## Designing a screen: the selection

An editor needs to point at a control without using it. A control whose `selecting` is true is being designed: while
the desktop is edited, a click on what it contains selects instead of pressing.

```js
Core.editing = true;
screen.selecting = true;                       // the controls of this window are selected by a click

Core.events.on('select', (desktop, control, before) => panel.show(control));   // control is null when nothing is selected
Core.events.on('remove', (desktop, control, event) => { if(control === screen) event.cancel = true; });
Core.selection = screen.find('play');          // the code selects too, any control
Core.select([screen.find('play'), screen.find('sound')]);   // several together; Core.selected lists them
```

| What the user does | What happens |
|---|---|
| A left click on a control of the screen | it is selected and outlined; it is not pressed, and no control has the focus |
| A second click on the selected control | nothing more: a control being designed is never used by a click |
| Ctrl+click (Cmd+click on a Mac) | adds the control to the selection, or takes it out; the last one added is the main one (`selection`). On the window being designed, nothing |
| Pressing the surface of the window being designed (`selecting`), then drawing | a rectangle; the controls placed on the window that it touches, even in part, are selected, the one in front being the main one. With Ctrl, they are added. Without moving, it is a click: the window is selected. Escape gives back the selection of before. With a finger too |
| Pressing an empty place of a control that holds others (a panel, a page of tabs: `Mouse.selectsInside()`), then drawing | the same, inside it: the controls placed on it that it touches. With Ctrl, they are added and it leaves the selection, with what holds it; a Ctrl+click without moving adds it or takes it out. Nothing touched: it is selected. Not from the bar of tabs |
| The right button | selects too, then moves and resizes as it does in edit mode |
| The arrows | move the selected control by one pixel, ten with Shift, if `canMove` is true; the others selected with it follow |
| The right button on one of several selected controls | it becomes the main one, and the others follow it while it moves |
| Delete | tells `remove` with `{ cancel: false }`, then removes the control unless a listener refused; each selected control is asked |
| Escape | selects nothing |

- `selecting` is false by default: nothing changes for a program that does not set it. Only the controls inside the
  one that selects are concerned, so the panels of the editor around it stay ordinary controls.
- A part of a control, such as the scroll bar of a list, selects the control it belongs to.
- The keys act on the selection only while no control has the focus; a click elsewhere gives the keys back.
- The control tells `select` and `deselect`; the desktop tells `select` and `remove` through `Core.events`.
- `selecting` and the selection are not written in JSON.
- The rectangle starts once the mouse has gone `DRAG_ACTIVATION` pixels away, stays inside the control it
  starts from, and takes the controls placed on it, not those deeper (a panel it touches carries them). A control
  draws one when `mouse.selectsInside()` says so: by default when it holds controls of its own (not `owned`); the
  tabs answer `false`. While it is drawn, `Core.marquee` is `{ form, x, y, width, height }`, in the coordinates of the window; then `null`.
- Several selected controls: each one is outlined. A plain click, or `selection = control`, selects one alone
  again. `select(list)` selects them together, the last one being the main one; `toggleSelected(control)` is
  Ctrl+click. The others follow the main one only while the desktop is edited; a control inside another one
  selected with it moves and goes with that one, not twice (`Desktop.outermost(list)`). A removed control leaves
  the selection, the others stay. `Core.apart(action)` runs action while they do not follow: each one moves on its
  own.
- In use (`editing` false), the mouse selects nothing: that is how a screen is tried.
- A click does not bring a control in front of the others: their order is part of the design.
- `Core.shortcut = keys => …` gives the program its own shortcuts (undo, copy): a function that returns what to do
  for a key, or null. It is asked for the keys that the control with the focus and the menus do not use.

### The screen editor

`Editor/screeneditor.js` is a screen editor built on this, to open in a program. The engine does not import it:
a program that does not use it does not load it.

```js
import { ScreenEditor } from './Editor/screeneditor.js';

Controls.register(FactoryGauge);                       // your own controls, before the editor is created
Actions.register('startGame', control => game.start()); // your actions: the editor offers their names
const editor = new ScreenEditor({ storageKey: 'my-game-menu' });
```

- Options, all optional: `desktop`, `storageKey`, `storage` (an object with `get` and `set`; the browser by
  default), `files` (an object with `save` and `open`; the browser by default), `types` (those of the palette), `starts` (what a new control of a type starts with), `screen` (a
  function that gives the window of the first visit), `windowFactory`, `dialogFactory`, `screenActions` (the names of the actions whose value is a screen: `openScreen` and `openOver` by default).
- What the program can call: `newScreen()`, `open()`, `save()`, `load(json)`, `exportFile(name)`, `importFile()`, `undo()`, `redo()`, `copy()`, `paste()`,
  `duplicate()`, `order(front)`, `align(how)`, `add(type, x, y)`, `written()` (the JSON of the screen), `contentText(control)`,
  `setContentText(text, control)`, `editContent(control)`, `dispose()`; for the project: `addScreen(name, json)`,
  `showScreen(name)`, `openScreen(name)`, `openOver(name)`, `closeScreen()`, `renameScreen(to, name)`, `removeScreen(name)`,
  `moveScreen(by, name)`, `writtenProject()`; and
  read: `screen`, `selection`, `selected`, `trying`, `canUndo`, `canRedo`, `contentWindow`, `screens`, `currentScreen`.
- `examples/editor.js` is what a program writes: a gauge of its own, six actions, the editor, and three screens
  for the first visit.

| Part | What it does | What it relies on |
|---|---|---|
| Palette | lists every type; a type is dragged onto the screen, or added by a button | `Controls.types`, `list.dragRows`, `Controls.fromJSON` |
| Screen | the window being designed | `selecting`, `Core.selection` |
| Properties | one line for each value of the selected control: text, number, check box, list of texts; a drop-down list for what is chosen among a few texts (`imageMode`) | `writeState()` to show, `readState()` to apply, `stateChoices()` for the lists |
| Actions | a line "on click", "on change"… for each event of the control: a list of the declared actions; under it, a line "its value": the text given to the action | `control.actions`, `Actions.names` |
| Shows | a line "shows", for a control that can show a value of the program: a list of the names known (those the controls of every screen show, and those the program has given), then "Type a name…" for a new one | `control.shows`, `desktop.values`, `editor.valueNames` |
| Content | a button "Edit…" for what holds more than a value: it opens as a text in a window "Content" | `Editor/content.js`, `readState()` |
| Screens | a list of the screens of the project, to choose the one being designed; "Add", "Rename", "Remove", "Move up", "Move down" | `screens.js`, `Dialog` |
| Save, Open | the project, all its screens, in the browser; opened again when the page comes back | `Controls.toJSON`, `storage` |
| Try the screen | the controls work instead of being selected | `Core.editing = false` |
| Snap | a control that is moved or resized sticks to its neighbours; a line shows to what | `Editor/snap.js`, `desktop.snap` |

- **Placing a control along the others.** While the mouse moves a control of the screen, its edges and its middle
  stick to those of the other controls of the same parent, and to the edges and the middle of the inside of that
  parent, when they come within 6 pixels. A pink line, the guide, runs along what it is stuck to, until the
  button is released. The edge that is pulled to resize sticks in the same way.

| To | Do |
|---|---|
| place it freely, once | hold Alt down while moving |
| place it freely, always | uncheck "Snap" in the tools, or `editor.snap.enabled = false` |
| stick from farther | `editor.snap.distance = 10` |
| move it by one pixel, or by ten | the arrows, or Shift and the arrows |

  Only what is being designed sticks: neither a window, nor the controls of a program in use. Without the
  editor: `new Snap(desktop)` (`Editor/snap.js`) sets it on a desktop, `dispose()` takes it away.
  Equal gaps between three controls or more: "Spread across" or "Spread down" in "Align…", below. Not there
  yet: sticking to the controls of another parent; with a finger, it is not tried.
- **Your own controls enter it by themselves**: once `Controls.register(FactoryGauge)` is called, the type is in the
  palette, the panel shows what its `writeState()` gives, and a line appears for each event its class has a
  method for (`onChange`). Nothing in the editor names a type; the gauge of the demo is tested that way.
  For a value chosen among a few texts, the class says which: `stateChoices(){ return { ...super.stateChoices(), shape: ['round', 'square'] }; }`.
- A value the control refuses (a text where a number is expected) changes nothing.
- The three actions of the demo (`showMessage`, `showInTitle`, `emptyTitle`) are examples: a game declares its own.
  `showMessage` shows the text typed in "its value". A value typed while no action is chosen is not kept.
- Undo and redo (Ctrl+Z, Ctrl+Y) keep up to 50 states of the screen, as JSON; copy, paste and duplicate (Ctrl+C,
  Ctrl+V, Ctrl+D) go through the JSON of the control; "To front" and "To back" change the order. On a Mac, Cmd
  does what Ctrl does.
- **Several controls at once**: Ctrl+click adds a control to the selection (Cmd+click on a Mac). The panel then
  says how many are selected, and shows the values they all have: one that differs is an empty field marked
  "(several)" (a check box unchecked, a list with nothing chosen). A value typed, checked or chosen there is set in
  each one, in one state to undo; a field left as it was changes nothing, and a value one control refuses is refused
  by it alone. The id, the image, "shows", the content and the events are not there: each control has its own. The arrows, the right button, Delete, copy, paste, duplicate
  and the order act on all of them, each gesture being one state to undo; undo and redo keep them selected. Pasted,
  they keep their distances, in the parent of the main one; duplicated, each copy stays in the parent of its
  control. A rectangle drawn from an empty place of the screen selects the controls it touches, with the mouse or a
  finger; with Ctrl, it adds them. Drawn from an empty place of a panel or a page of tabs, it selects the controls
  placed there. Not there yet: the image and the events of them all in the panel; with a finger, Ctrl+click does not exist: the rectangle, or one control at a time.
- **Lining them up**: the list "Align…" of the tools, or `editor.align(how)` (`Editor/align.js`). The reference is
  an end of the group, never one control of it: one state to undo, and they stay selected. Ctrl+Shift and an arrow
  (Cmd+Shift on a Mac) line them up on that side; the list shows these keys. Not while a field of the panel has the keys.

| In the list | `how` | What it does |
|---|---|---|
| Left, Centre, Right | `left`, `centre`, `right` | the left edge furthest to the left, the middle of the rectangle around them all, the right edge furthest to the right |
| Top, Middle, Bottom | `top`, `middle`, `bottom` | the same, up and down |
| Same width, Same height, Same size | `width`, `height`, `size` | the largest, within the limits of each control (`minWidth`, `maxWidth`…) |
| Spread across, Spread down | `across`, `down` | equal gaps between neighbours; the first and the last stay. Three controls or more |

  Controls of different parents line up in the window, each one staying inside its parent. Those placed by
  docking (`dock`) are left alone. With one control, the status line says "Select two controls or more.".

- **The content is typed as a text**, one line for each element; "Apply" sets it, and it is one state to undo:

| Control | The text | Example |
|---|---|---|
| Tree | one line for each node; two spaces more at the start put it under the line above | `Weapons` then `  Sword` |
| Menu bar | the same: a menu, then its items. An item is `Text = action : value \| shortcut`, the action, the value and the shortcut being optional; a line of `-` is a separator; lines under an item are its sub-menu | `  Options = openScreen : options \| Ctrl+O` |
| Tabs | one line for each page: its title. A line more adds an empty page, a line less removes the last one | `Sound` |
| Table | the first line is the titles of the columns, then one line for each row, with `\|` between the cells | `Sword \| 12` |

- The pages of tabs take the types dropped on them, like the window. While the screen is edited, a click on a
  title selects the tabs and shows that page, to fill it; `onChange()` and the actions are not called. It is the
  one case where a click does more than select: a part `Mouse` says what with `designDown()`, empty by default.
- In a table, a column keeps its width and its key when its title changes; a cell that is a number is kept as a
  number. To write `|` in a cell, or `=` and `|` in the text of a menu item: `\|` and `\=`.
- What is not there: choosing a page by a click while editing; icons, check
  marks and faded items in the menus; the width of a column, typed.

### A project: several screens

A game has a menu, its options, its credits. The editor keeps them together, each under its name:

- The list at the top of the tools shows the screen being designed and chooses another. "Add" adds an empty
  screen (`screen2`, `screen3`…), "Rename" asks for its name, "Remove" asks before removing it. The first screen
  of a project is named `main`. "Move up" and "Move down" change the order: the first screen of the list is the
  one a program opens first.
- Each screen has its own states to undo: Ctrl+Z never changes a screen that is not shown. "New" empties the
  screen being designed only.
- **Adding, renaming, moving and removing a screen are undone too**, by Ctrl+Z or "Undo", and redone by Ctrl+Y.
  Such a change is undone from the screen shown just after it (the one added, renamed or moved, or the one shown
  after a removal), if nothing was drawn in it since; elsewhere, Ctrl+Z goes back in the screen shown. A screen
  removed comes back at its place, shown, with what was drawn in it and its states to undo. The last 50 changes
  of the list are kept; "Open", "Import" of a project and `load(json)` start again from the list they give.
  During a trial, nothing of the list is undone.
- A button leads to another screen with one action and a value: `{ click: { action: 'openScreen', value: 'options' } }`,
  that is "on click: openScreen" and "its screen: options" in the panel. The program declares what the action
  does; in the editor: `Actions.register('openScreen', (control, value) => editor.openScreen(value))`.
- For such an action, the line under it is "its screen": a list of the screens of the project, so that a name
  is not mistyped. A name no screen has is shown as "(not found)". The option `screenActions` says which
  actions these are.
- Renaming a screen rewrites the actions that open it, in every screen, in the menus and in the states to undo.
- "Try the screen" then goes from screen to screen; unchecked, it comes back to the screen that was designed.
  A screen the trial leaves comes back as it was drawn, and so does the screen that was tried: what the trial
  changed in it (a box checked, a text typed) is not kept in the drawing.
- **A screen over another**: a pause, a question before leaving. The action `openOver` shows a screen in front
  of the one that is used, which waits behind it, shaded; `closeScreen` closes it. In the editor:
  `Actions.register('openOver', (control, value) => editor.openOver(value))` and
  `Actions.register('closeScreen', () => editor.closeScreen())`. Tried, the tools stay within reach to end the trial.
- "Save", "Open", "Export" and "Import" take all the screens together:
  `{ project: 1, screens: [{ name: 'main', screen: { version: 1, control: … } }, …] }`. A screen saved alone by an
  earlier version is still opened. Importing a file that holds one screen alone adds it to the project, under
  the name of the file.
- **The images of the project.** In the panel, the line "image" is a list: "(none)", the images of the project,
  "Choose a file…" and "Type an address…". "Choose a file…" asks for an image on the computer, puts it in
  the project under the name of its file and gives it to the selected control. The project carries it:
  `{ project: 1, screens: […], images: { 'logo.png': 'data:image/png;base64,…' } }`, so the file given by
  "Export" is whole, and a program that reads it has nothing else to fetch. When the selected control shows an
  image of the project, the list ends with "Remove the image…": the editor asks first, saying how many
  controls show it, then takes it out. These controls, in every screen, show none any more; "Undo" gives each
  screen its image name back, but not the image.

| To | Do |
|---|---|
| add an image without the panel | `editor.addImage(name, source, size)`, or `await editor.chooseImage(control)` |
| take one out of the project | `editor.removeImage(name)`; the controls that showed it, in every screen, show none any more |
| know which controls show it | `editor.imageUses(name)`: `{ controls, screens }`, two numbers |
| list them | `editor.images` |
| accept heavier images | `new ScreenEditor({ maxImageSize: 2000000 })`; 500 000 bytes each by default |

  An image written in the project weighs a third more than its file, and a browser keeps about 5 MB for a
  page: when "Save" is refused, the editor says so, and "Export" still gives the file. An image of the same
  name replaces the one before. Undoing takes the image from the control, not from the project. Not there
  yet: removing from the panel an image that no longer serves; a larger store in the browser.
- Opening a project over another: a screen with the same name gets one more state, which Ctrl+Z takes back; the
  screens the opened project does not name are removed.
- Limits: in the text of a menu bar, the name of a screen is typed, not chosen.

### From the editor to the game

A project leaves the editor as a file, and a program uses it without the editor:

| Who | Does what | With |
|---|---|---|
| The one who draws | composes the screens, names the action of each button, presses "Export" | the editor; a file `game.json` comes out |
| The program | registers its controls, declares its actions, reads the file, shows a screen | `Controls.register`, `Actions.register`, `Screens` (`screens.js`) |

```js
import { Screens } from './screens.js';

Core.editing = false;                                    // in use: nothing is moved or selected
Controls.register(FactoryGauge);                         // the controls the screens may hold
Actions.register('startGame', control => game.start());  // what their buttons do, decided here and not in the file
const screens = new Screens();
screens.load(await (await fetch('./game.json')).json()); // the names of the screens: ['main', 'options', …]
Actions.register('openScreen', (control, value) => screens.open(value));   // a button of a screen opens another
Actions.register('openOver', (control, value) => screens.openOver(value)); // … or shows it over this one
Actions.register('closeScreen', () => screens.close());                    // … which this closes
screens.open(screens.names[0]);                          // its window is created; the one before is closed
```

- `Screens`: `load(json)` (a project, or one screen alone, then named `main`; the images the project carries get
  their names, `ThemeImages.define`), `names`, `images`, `has(name)`,
  `open(name)` (the window, or null if no screen has this name), `openOver(name)`, `close()` (the screen in
  front), `closeAll()`, `current`, `window`, `stack` (the names of the screens shown, from behind to the front),
  and `onOpen(name, window)` to override.
- `openOver(name)` shows a screen over the one that is shown: its window is modal, so the windows behind it are
  shaded and receive neither the mouse nor the keyboard until `close()`. `open(name)` replaces them all.
- A screen is created again each time it is opened, as it was drawn; the one that waits behind another keeps
  what was done in it. What the user changed in it (a check box) is kept by the values of the program, below.
- One screen alone still opens without `Screens`: `Controls.fromJSON(project.screens[0].screen)`.
- `examples/screen.js` is that program: it reads what the editor saved in the browser, or a file given by "Export".
- The file holds names, not functions: the same screens serve another program, which gives its own functions to
  the same names. A name the program does not declare does nothing; `Actions.has(name)` finds them.
- "Import" in the editor opens a file again, to go on with it. A file that is neither a project nor a screen is
  refused, and what is being drawn is kept.
- Not there yet: hiding the screen behind instead of shading it.

### What the program keeps: the values

A screen is created again each time it is opened: the box "Music" would come back as it was drawn. The values
of the program keep what the user set, by names, and a control says which one it shows:

| Who | Does what | With |
|---|---|---|
| The one who draws | chooses `music` in the line "shows" of the check box, `volume` in that of the gauge ("Type a name…" the first time) | the editor; `control.shows` in the file |
| The control | takes the value when its screen opens, gives it when the user changes it | nothing to write |
| The program | reads the values, listens to them, keeps them from one visit to the next | `Core.values` (`values.js`) |

```js
Core.values.set('volume', 60);                           // before the screens open: where the game starts
Core.values.on((name, value, before) => { if(name === 'volume') sound.volume = value / 100; });
Core.values.get('music');                                // true, false, or undefined while nobody gave it
Core.values.keep(storage, 'my-game-values');             // kept in the browser, read again at the next visit
```

- `Values` (each desktop has its own: `desktop.values`): `get(name)`, `set(name, value)`, `has(name)`, `names`,
  `remove(name)`, `clear()`, `on(listener)` (returns the function that removes the listener), `toJSON()`,
  `load(json)`, `keep(storage, key)` (returns the function that stops it).
- A value is a text, a number or a boolean; `set` refuses anything else. Setting the same value again tells nothing.
- What each control shows:

| Control | Shows | Kind |
|---|---|---|
| Check box | `checked` | boolean |
| Scroll bar | `value` | number |
| List, drop-down list, tabs | `selectedIndex` | number |
| Text box | `text` | text |
| Label | `text`; it only shows: any value is written as a text, and it gives none | text |
| Button, tree, table, rich text, window | nothing | |

- Two controls that name the same value follow each other, in the same screen or not: a label that shows
  `volume` writes the number the gauge beside it holds.
- When a screen opens, the value wins if there is one; otherwise the control gives what was drawn, which is so
  the value the game starts with. A value of another kind than the control's (a text for a check box) is not taken.
- The control and the value are compared once per frame, in `update()`: one follows the other at the next frame.
  A value taken that way raises no `change` event: actions answer the user, not the program.
- A screen opened by `Screens` does not wait for its first frame: its controls take and give their values at
  once, so `onOpen` already finds them, and a screen left at once has given its own. For a window created
  otherwise: `window.followValues()`.
- A control of yours takes part by saying which of its properties is its value:
  `valueKey = 'value'` in its class (the gauge of the demo). `shownValue()` and `showValue(value)` are to
  override for more than a property.
- In the editor, nothing follows while a screen is drawn: it keeps what was drawn. "Try the screen" starts from
  no value, as a first visit would, and the values the program had come back when it ends.
- `keep` takes the storage it writes in (`storage` of `browser.js`, or any object with `get(key)` and
  `set(key, value)`), so the engine itself asks nothing of the browser.
- Not there yet: renaming a value everywhere at once; a value shown by a tree, a table or a rich text; a text made of several values ("Volume: 60 %").

## How it is organised

- A control is assembled by a factory (`factory.js`) from parts that can be replaced:
  mouse, keyboard, drawing, moving, theme… They are read from the control: `control.mouse`, `control.size`,
  `control.drawing`, `control.paint`.
- `dispatcher.js` holds the logic and knows nothing about the browser.
- `core.js` holds the desktops: what the windows share.
- `events.js` holds the listeners of a control; `actions.js` the actions a saved screen calls by their names;
  `screens.js` the screens of a project, one shown at a time; `values.js` the values of a program, which the
  controls show and the screens share.
- `browser.js` (events), `paint.js` (canvas) and `theme.js` (images) talk to the browser.
- `Controls/` holds the ready-made controls, `Editor/` the screen editor, `examples/` the demos, `tests/` the tests.
- A window is only repainted if its image changes: the painter (`Paint`) records the drawing orders of each
  frame and compares them with those of the previous one. There is nothing to call after a change. Code that
  paints on `paint.context` itself is painted on every frame.
- The drawing is sharp on high-density screens (Retina, Windows at 125 % or more): the canvas gets
  as many pixels as the screen has, up to `PaintCanvas.maxDensity` (2 by default, adjustable).

## Test

`npm test` checks the logic in a few seconds, without a browser and without installing anything. It needs
Node 22 or later (`engines` in `package.json`): the versions of Node still maintained.

`npm run test:browser` opens Control in Chromium, Firefox and WebKit (the engine of Safari), with
[Playwright](https://playwright.dev). The tool and its browsers have to be
installed once (more than a gigabyte):

```
npm install
npx playwright install
```

GitHub runs both on every push: `npm test` on Windows and Linux with Node 22, 24 and 26, the browsers on Linux with
Node 26, kept from one push to the next. macOS is checked with Node 26 once a week, on Monday morning, and on demand ("Run workflow"
on the Actions page, `.github/workflows/macos.yml`): its machines are few, and GitHub cancels a check that waited 15
minutes for one, which on every push showed as cancelled without saying anything of the code. A newer push stops the checks of the one before, which then show as cancelled.

## Status

Alpha version: names and behaviour may still change.
