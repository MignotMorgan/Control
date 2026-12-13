/**
 * Two standard windows. The first is laid out by docking, like a file explorer: a toolbar at the top, a status
 * bar at the bottom, a list on the left, and another list that fills what is left. Resize it: everything follows.
 */
import '../runtime.js';
import { Factory } from '../factory.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryList } from '../Controls/controllist.js';
import { FactoryText } from '../Controls/controltext.js';

const FOLDERS = {
    Documents: ["Letter.txt", "Report.txt", "Budget.txt"],
    Pictures: ["Holiday.png", "Garden.png"],
    Music: ["Song.mp3"],
    Empty: []
};

const explorer = new FactoryWindow().create(40, 40, 640, 420);
explorer.id = 'explorer';
explorer.title = "Explorer";

/** Creates a control with this factory, sets its properties and places it in its parent. */
function put(parent, factory, place, properties = {}){
    const control = Object.assign(factory.create(...place), properties);
    parent.add(control);
    return control;
}

// The toolbar: a plain control, without a border, docked at the top. Its buttons are placed by hand;
// clip cuts them when the window is too narrow, instead of pushing them back inside.
const toolbar = put(explorer, new Factory(), [0, 0, 640, 44, 0], { dock: 'top', id: 'toolbar', canFocus: false, clip: true });
toolbar.customTheme().background.color = "#f6f7f9";
toolbar.customTheme().background.rectangle.lineWidth = 0;
const add = put(toolbar, new FactoryButton(), [8, 6, 90, 32], { text: "New file" });
const remove = put(toolbar, new FactoryButton(), [106, 6, 90, 32], { text: "Delete" });

const status = put(explorer, new FactoryLabel(), [0, 0, 100, 28, 0, 10], { dock: 'bottom', id: 'status' });
const folders = put(explorer, new FactoryList(), [0, 0, 170, 100], { dock: 'left', id: 'folders', items: Object.keys(FOLDERS) });
const files = put(explorer, new FactoryList(), [0, 0, 100, 100], { dock: 'fill', id: 'files' });

let created = 0;
function show(){
    const folder = folders.selectedItem;
    files.items = folder === null ? [] : FOLDERS[folder];
    if(files.selectedIndex >= files.items.length) files.selectedIndex = -1;
    remove.enabled = files.selectedIndex !== -1;
    add.enabled = folder !== null;
    status.text = folder === null ? "Choose a folder" : folder + ": " + files.items.length + " file(s)";
}
folders.onChange = () => { files.selectedIndex = -1; show(); };
files.onChange = show;
add.onClick = () => {
    FOLDERS[folders.selectedItem].push("New file " + (++created) + ".txt");
    show();
};
remove.onClick = () => {
    FOLDERS[folders.selectedItem].splice(files.selectedIndex, 1);
    files.selectedIndex = -1;
    show();
};
folders.selectedIndex = 0;
show();

// A second window: a click brings it in front of the first. Its text field fills it.
const notes = new FactoryWindow().create(420, 260, 360, 240);
notes.id = 'notes';
notes.title = "Notes";
const text = put(notes, new FactoryText(), [0, 0, 100, 100, 0], { dock: 'fill', id: 'text' });
text.setText("Move a window by its title bar, resize it by its edges, with the left button.\n\nDouble click a title bar to maximise the window.");
