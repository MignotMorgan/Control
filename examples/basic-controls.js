/** Les contrôles de base dans une fenêtre : un compteur, et une case qui désactive les boutons. */
import '../runtime.js';
import { FactoryForm } from '../form.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';

const form = new FactoryForm().create(20, 20, 340, 400, 1);
form.canMove = true;
const look = form.customTheme().background;
look.border.color = "#8a8a8a";
look.border.rectangle.lineWidth = 0;
look.rectangle.lineWidth = 0;

/** Crée un contrôle avec cette fabrique, règle ses propriétés et le pose dans la fenêtre. */
function put(factory, x, y, width, height, properties = {}){
    const control = Object.assign(factory.create(x, y, width, height), properties);
    form.add(control);
    return control;
}

let count = 0;
const title = put(new FactoryLabel(), 20, 15, 300, 30, { text: "Compteur : 0" });
const less = put(new FactoryButton(), 20, 55, 90, 36, { text: "−1" });
const more = put(new FactoryButton(), 120, 55, 90, 36, { text: "+1" });
const enabled = put(new FactoryCheckBox(), 20, 105, 300, 30, { text: "Boutons utilisables", checked: true });

function add(step){
    count += step;
    title.text = "Compteur : " + count;
}
less.onClick = () => add(-1);
more.onClick = () => add(1);
enabled.onChange = () => { less.enabled = more.enabled = enabled.checked; };
