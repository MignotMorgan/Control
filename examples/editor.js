/**
 * The start of a screen editor: the controls of the "Screen" window are designed, not used.
 *
 * The window has selecting = true, and the desktop is edited: a click on one of its controls selects it instead of
 * using it. The selected control is outlined. The arrows move it (ten pixels with Shift), the right button moves it
 * and resizes it by its edges, the Delete key removes it, Escape selects nothing. A second click uses the control.
 *
 * The "Selection" window is an ordinary window: it follows desktop.events ('select') and shows what is selected.
 */
import '../runtime.js';
import { Core } from '../core.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryList } from '../Controls/controllist.js';

Core.editing = true;

/** Creates a control with this factory, sets its properties and places it in its parent. */
function put(parent, factory, place, properties = {}){
    const control = Object.assign(factory.create(...place), properties);
    parent.add(control);
    return control;
}

// The screen being designed. Everything in it can be moved and resized.
const screen = new FactoryWindow().create(40, 40, 460, 340);
screen.id = 'screen';
screen.title = "Screen";
screen.selecting = true;
const designed = { canMove: true, canResize: true };
put(screen, new FactoryLabel(), [20, 20, 200, 24], { ...designed, id: 'title', text: "Name of the player" });
put(screen, new FactoryButton(), [20, 60, 120, 32], { ...designed, id: 'play', text: "Play" });
put(screen, new FactoryCheckBox(), [20, 110, 160, 24], { ...designed, id: 'sound', text: "Sound", checked: true });
put(screen, new FactoryList(), [240, 20, 180, 160], { ...designed, id: 'levels', items: ["Forest", "Desert", "Mountain", "Island"] });

// What is selected: an ordinary window, which is used and not designed.
const panel = new FactoryWindow().create(540, 40, 280, 220);
panel.id = 'selection';
panel.title = "Selection";
const details = put(panel, new FactoryLabel(), [0, 0, 100, 100, 12], { dock: 'fill', id: 'details' });

const HELP = "Click a control of the screen.";
function show(){
    const control = Core.selection;
    if(control === null){ details.text = "Nothing is selected.\n\n" + HELP; return; }
    details.text = [
        "id: " + (control.id ?? "(none)"),
        "type: " + (control.type ?? "(none)"),
        "x: " + control.inside.x + "   y: " + control.inside.y,
        "width: " + control.size.width + "   height: " + control.size.height,
        "",
        "Arrows move it, Delete removes it,",
        "Escape selects nothing."
    ].join("\n");
}
// The panel follows the selection, and the place of the selected control while it is moved or resized.
Core.events.on('select', (desktop, control, before) => {
    if(before !== null){ before.events.off('move', show); before.events.off('resize', show); }
    if(control !== null){ control.events.on('move', show); control.events.on('resize', show); }
    show();
});
show();
