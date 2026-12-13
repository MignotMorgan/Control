/**
 * Two standard windows. The first is laid out by docking, like a file explorer: a menu bar and a toolbar at the
 * top, a status bar at the bottom, a tree of folders on the left, a splitter to drag, and a table of files that
 * fills what is left. Resize it: everything follows.
 */
import '../runtime.js';
import { Factory } from '../factory.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryTree } from '../Controls/controltree.js';
import { FactoryTable } from '../Controls/controltable.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { FactoryMenuBar } from '../Controls/controlmenu.js';

const file = (name, size) => ({ name, size, type: name.slice(name.lastIndexOf('.') + 1).toUpperCase() });
const folder = (text, files = [], children = []) => ({ text, files, children, expanded: false });
const ROOTS = [
    folder("Documents", [file("Letter.txt", 2), file("Report.txt", 48), file("Budget.txt", 7)], [
        folder("Invoices", [file("January.pdf", 120), file("February.pdf", 133)]),
        folder("Projects", [file("Plan.txt", 12)], [folder("Archive")])
    ]),
    folder("Pictures", [file("Holiday.png", 2048), file("Garden.png", 1536)]),
    folder("Music", [file("Song.mp3", 4096)])
];
ROOTS[0].expanded = true;

const explorer = new FactoryWindow().create(40, 40, 680, 440);
explorer.id = 'explorer';
explorer.title = "Explorer";

/** Creates a control with this factory, sets its properties and places it in its parent. */
function put(parent, factory, place, properties = {}){
    const control = Object.assign(factory.create(...place), properties);
    parent.add(control);
    return control;
}

const menuBar = put(explorer, new FactoryMenuBar(), [], { dock: 'top', id: 'menu' });

// The toolbar: a plain control, without a border, docked at the top. Its buttons are placed by hand;
// clip cuts them when the window is too narrow, instead of pushing them back inside.
const toolbar = put(explorer, new Factory(), [0, 0, 680, 44, 0], { dock: 'top', id: 'toolbar', canFocus: false, clip: true });
toolbar.customTheme().background.color = "#f6f7f9";
toolbar.customTheme().background.rectangle.lineWidth = 0;
const add = put(toolbar, new FactoryButton(), [8, 6, 90, 32], { text: "New file" });
const remove = put(toolbar, new FactoryButton(), [106, 6, 90, 32], { text: "Delete" });

const status = put(explorer, new FactoryLabel(), [0, 0, 100, 28, 0, 10], { dock: 'bottom', id: 'status' });
const folders = put(explorer, new FactoryTree(), [0, 0, 190, 100], { dock: 'left', id: 'folders', roots: ROOTS });
put(explorer, new FactorySplitter(), [], { dock: 'left', id: 'splitter', min: 80 });
const files = put(explorer, new FactoryTable(), [0, 0, 100, 100], { dock: 'fill', id: 'files', columns: [
    { title: "Name", key: 'name', width: 220 },
    { title: "Type", key: 'type', width: 80 },
    { title: "Size", text: item => item.size + " KB", key: 'size', width: 90, align: 'right' }
] });

let created = 0;
function show(){
    const current = folders.selectedNode;
    files.items = current === null ? [] : current.files;
    if(files.selectedIndex >= files.items.length) files.selectedIndex = -1;
    remove.enabled = files.selectedIndex !== -1;
    add.enabled = current !== null;
    // The menu follows what can be done: "Delete" is faded when no file is chosen.
    if(menuBar.menus.length > 0) menuBar.menus[0].items[1].enabled = remove.enabled;
    status.text = current === null ? "Choose a folder" : current.text + ": " + files.items.length + " file(s)";
}
function newFile(){
    if(folders.selectedNode === null) return;
    folders.selectedNode.files.push(file("New file " + (++created) + ".txt", 0));
    show();
}
function deleteFile(){
    if(files.selectedIndex === -1) return;
    folders.selectedNode.files.splice(files.selectedIndex, 1);
    files.selectedIndex = -1;
    show();
}
folders.onChange = () => { files.selectedIndex = -1; show(); };
files.onChange = show;
// The table does not sort by itself: the items are sorted here, by the value of the clicked column.
files.onSort = column => {
    const order = files.sortDescending ? -1 : 1;
    const chosen = files.selectedItem;
    files.items.sort((a, b) => order * (typeof a[column.key] === 'number' ? a[column.key] - b[column.key] : String(a[column.key]).localeCompare(b[column.key])));
    files.selectedIndex = files.items.indexOf(chosen);
};
add.onClick = newFile;
remove.onClick = deleteFile;

menuBar.menus = [
    { text: "File", items: [
        { text: "New file", onClick: newFile },
        { text: "Delete", onClick: deleteFile },
        { separator: true },
        { text: "Close", onClick: () => explorer.close() }
    ] },
    { text: "View", items: [
        { text: "Maximise or restore", onClick: () => explorer.toggleMaximize() },
        { text: "Open every folder", onClick: () => { const open = nodes => nodes.forEach(node => { folders.expand(node); open(node.children); }); open(ROOTS); } },
        { text: "Close every folder", onClick: () => { const shut = nodes => nodes.forEach(node => { shut(node.children); folders.collapse(node); }); shut(ROOTS); } }
    ] }
];
folders.selectedNode = ROOTS[0];
show();

// A second window: a click brings it in front of the first. Its text field fills it.
const notes = new FactoryWindow().create(460, 300, 360, 240);
notes.id = 'notes';
notes.title = "Notes";
const text = put(notes, new FactoryText(), [0, 0, 100, 100, 0], { dock: 'fill', id: 'text' });
text.setText("Move a window by its title bar, resize it by its edges, with the left button.\n\nDouble click a title bar to maximise the window.");
