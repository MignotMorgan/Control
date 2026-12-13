/** The basic controls in a window: a counter, a check box that disables the buttons, a scroll bar and a list. */
import '../runtime.js';
import { FactoryForm } from '../form.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryScrollBar } from '../Controls/controlscrollbar.js';
import { FactoryList } from '../Controls/controllist.js';

const form = new FactoryForm().create(20, 20, 340, 400, 1);
form.canMove = true;
const look = form.customTheme().background;
look.border.color = "#8a8a8a";
look.border.rectangle.lineWidth = 0;
look.rectangle.lineWidth = 0;

/** Creates a control with this factory, sets its properties and places it in the window. */
function put(factory, x, y, width, height, properties = {}){
    const control = Object.assign(factory.create(x, y, width, height), properties);
    form.add(control);
    return control;
}

let count = 0;
const title = put(new FactoryLabel(), 20, 15, 300, 30, { text: "Counter: 0" });
const less = put(new FactoryButton(), 20, 55, 90, 36, { text: "−1" });
const more = put(new FactoryButton(), 120, 55, 90, 36, { text: "+1" });
const enabled = put(new FactoryCheckBox(), 20, 105, 300, 30, { text: "Buttons enabled", checked: true });

function add(step){
    count += step;
    title.text = "Counter: " + count;
}
less.onClick = () => add(-1);
more.onClick = () => add(1);
enabled.onChange = () => { less.enabled = more.enabled = enabled.checked; };

const volume = put(new FactoryLabel(), 20, 145, 120, 24);
const slider = put(new FactoryScrollBar(), 150, 149, 170, 16, { horizontal: true, value: 30 });
slider.onChange = () => { volume.text = "Volume: " + Math.round(slider.value); };
slider.onChange();

const list = put(new FactoryList(), 20, 185, 300, 160, { items: Array.from({ length: 1000 }, (_, i) => "Row " + (i + 1)) });
const chosen = put(new FactoryLabel(), 20, 355, 300, 24, { text: "No row chosen" });
list.onChange = () => { chosen.text = "Chosen: " + list.selectedItem; };
