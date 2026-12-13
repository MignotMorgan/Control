/**
 * Two standard windows. The first is laid out by docking, like a file explorer: a menu bar and a toolbar at the
 * top, a status bar at the bottom, a tree of folders on the left, a splitter to drag, and a table of files that
 * fills what is left. Resize it: everything follows. A drop-down list chooses the type of files shown, and
 * dialogue boxes ask for the name of a new file and before deleting one. The second window holds tabs.
 *
 * The menus show their shortcuts, which work (Alt+N, Del, Alt+M), and "View" has a sub-menu.
 * The toolbar can be saved in the browser ("View", "Save the toolbar"): arranged in edit mode, it comes back as it
 * was when the page is loaded again.
 * A file of the table can be dragged onto a folder of the tree: it moves there.
 *
 * The desktop is in use, not edited: the right button opens the menu of the table of files. Check "Edit mode": the
 * right button then moves the controls of the toolbar instead.
 */
import '../runtime.js';
import { Core } from '../core.js';
import { storage } from '../browser.js';
import { Controls } from '../serialize.js';
import { Factory } from '../factory.js';
import { FactoryWindow } from '../Controls/controlwindow.js';
import { FactoryLabel } from '../Controls/controllabel.js';
import { FactoryButton } from '../Controls/controlbutton.js';
import { FactoryText } from '../Controls/controltext.js';
import { FactoryTree } from '../Controls/controltree.js';
import { FactoryTable } from '../Controls/controltable.js';
import { FactorySplitter } from '../Controls/controlsplitter.js';
import { FactoryMenuBar, FactoryMenu } from '../Controls/controlmenu.js';
import { FactoryCheckBox } from '../Controls/controlcheckbox.js';
import { FactoryDropDown } from '../Controls/controldropdown.js';
import { Dialog } from '../Controls/controldialog.js';
import { FactoryTabs } from '../Controls/controltabs.js';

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

// In use: the right button moves nothing, and opens the menus.
Core.editing = false;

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
// What the toolbar holds: two buttons, a drop-down list that chooses which files the table shows, and the check
// box of the two modes. They are written in the browser by "Save the toolbar", and created again from there.
const SAVED = 'control-demo-toolbar';
let add, remove, kinds, edit;
/** Fills the toolbar from what was saved (the JSON of its controls), or with its controls of the start (null). */
function fillToolbar(saved){
    for(const child of toolbar.children.slice()) child.dispose();
    if(saved === null){
        put(toolbar, new FactoryButton(), [8, 6, 90, 32], { id: 'add', text: "New file" });
        put(toolbar, new FactoryButton(), [106, 6, 90, 32], { id: 'remove', text: "Delete" });
        put(toolbar, new FactoryDropDown(), [212, 7, 130], { id: 'kinds', items: ["All types", "TXT", "PDF", "PNG", "MP3"], selectedIndex: 0 });
        put(toolbar, new FactoryCheckBox(), [358, 7, 110, 30], { id: 'edit', text: "Edit mode" });
    }
    else for(const json of saved) toolbar.add(Controls.fromJSON(json));
    // Functions are not written in JSON: each control is found by its id and connected again.
    [add, remove, kinds, edit] = ['add', 'remove', 'kinds', 'edit'].map(id => toolbar.find(id));
    add.onClick = newFile;
    remove.onClick = deleteFile;
    kinds.onChange = show;
    // The two modes: edited, the right button moves the controls of the toolbar; in use, it opens the menus.
    edit.onChange = () => {
        Core.editing = edit.checked;
        for(const control of [add, remove, kinds, edit]) control.canMove = edit.checked;
    };
    Core.editing = edit.checked;
}
try{
    const saved = storage.get(SAVED);
    fillToolbar(saved === null ? null : saved.control.children);
} catch {
    // What was saved cannot be read any more: the toolbar of the start, and nothing is kept.
    storage.remove(SAVED);
    fillToolbar(null);
}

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
    // With every type, the table shows the files of the folder themselves; otherwise, those of the chosen type.
    const all = current === null ? [] : current.files;
    const chosen = files.selectedItem;
    files.items = kinds.selectedIndex <= 0 ? all : all.filter(item => item.type === kinds.selectedItem);
    files.selectedIndex = files.items.indexOf(chosen);
    if(files.sortColumn !== null) files.onSort(files.sortColumn);
    if(files.selectedIndex >= files.items.length) files.selectedIndex = -1;
    remove.enabled = files.selectedIndex !== -1;
    add.enabled = current !== null;
    // The menu follows what can be done: "Delete" is faded when no file is chosen.
    if(menuBar.menus.length > 0) menuBar.menus[0].items[1].enabled = remove.enabled;
    status.text = current === null ? "Choose a folder" : current.text + ": " + files.items.length + " file(s)";
}
// A dialogue box asks for the name; while it is open, the explorer waits behind it.
async function newFile(){
    const target = folders.selectedNode;
    if(target === null) return;
    const name = await Dialog.prompt("Name of the new file:", { title: "New file", value: "New file " + (created + 1) + ".txt" });
    if(name === null || name.trim() === "") return;
    created++;
    target.files.push(file(name.trim(), 0));
    show();
}
// Another one asks before deleting.
async function deleteFile(){
    const target = folders.selectedNode, item = files.selectedItem;
    if(target === null || item === null) return;
    if(!await Dialog.confirm('Delete "' + item.name + '"?', { title: "Delete" })) return;
    const index = target.files.indexOf(item);
    if(index !== -1) target.files.splice(index, 1);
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

// Drag and drop: a row of the table is carried as data, and a folder of the tree takes it. The tree refuses
// anything else, the folder the file is already in, and the room under its rows: the cursor then forbids.
files.dragRows = true;
folders.canDrop = true;
function folderForDrop(event){
    if(event.source !== files) return null;
    const row = folders.rowAtMouse();
    const node = row === -1 ? null : folders.items[row];
    return node === folders.selectedNode ? null : node;
}
folders.events.on('dragOver', (tree, event) => { event.cancel = folderForDrop(event) === null; });
folders.events.on('drop', (tree, event) => {
    const to = folderForDrop(event), from = folders.selectedNode;
    if(to === null || from === null) return;
    const index = from.files.indexOf(event.data);
    if(index === -1) return;
    from.files.splice(index, 1);
    to.files.push(event.data);
    files.selectedIndex = -1;
    show();
    status.text = '"' + event.data.name + '" moved to ' + to.text;
});

// The menu of the right click on the table. Before it opens, the row under the mouse is chosen and the menu says
// what can be done with it. With the Menu key, it serves the row already chosen.
files.contextMenu = new FactoryMenu().create();
files.contextMenu.id = 'fileMenu';
files.events.on('contextMenu', (table, event) => {
    if(!event.keyboard && event.target === files && !files.headerAtMouse()){
        const row = files.rowAtMouse();
        if(row === -1) files.selectedIndex = -1;
        else files.select(row);
        show();
    }
    const item = files.selectedItem;
    event.menu.items = [
        { text: item === null ? "Delete" : 'Delete "' + item.name + '"', enabled: item !== null, onClick: deleteFile },
        { separator: true },
        { text: "New file", onClick: newFile }
    ];
});

menuBar.menus = [
    { text: "File", items: [
        { text: "New file", shortcut: "Alt+N", onClick: newFile },
        { text: "Delete", shortcut: "Del", onClick: deleteFile },
        { separator: true },
        { text: "Close", onClick: () => explorer.close() }
    ] },
    { text: "View", items: [
        { text: "Maximise or restore", shortcut: "Alt+M", onClick: () => explorer.toggleMaximize() },
        // A sub-menu: the item opens it beside the menu.
        { text: "Folders", items: [
            { text: "Open every folder", onClick: () => { const open = nodes => nodes.forEach(node => { folders.expand(node); open(node.children); }); open(ROOTS); } },
            { text: "Close every folder", onClick: () => { const shut = nodes => nodes.forEach(node => { shut(node.children); folders.collapse(node); }); shut(ROOTS); } }
        ] },
        { separator: true },
        // The toolbar is written in JSON with what it contains, and kept by the browser.
        { text: "Save the toolbar", onClick: () => {
            status.text = storage.set(SAVED, Controls.toJSON(toolbar)) ? "Toolbar saved: it will come back when the page is loaded again" : "The browser refused to save";
        } },
        { text: "Reset the toolbar", onClick: () => {
            storage.remove(SAVED);
            fillToolbar(null);
            show();
        } }
    ] }
];
folders.selectedNode = ROOTS[0];
show();

// A second window: a click brings it in front of the first.
const notes = new FactoryWindow().create(460, 300, 360, 240);
notes.id = 'notes';
notes.title = "Notes";
// Tabs fill it: each page is an ordinary control.
const tabs = put(notes, new FactoryTabs(), [0, 0, 100, 100], { dock: 'fill', id: 'tabs' });
const text = new FactoryText().create(0, 0, 100, 100, 0);
text.id = 'text';
tabs.addPage("Notes", text);
const help = new FactoryLabel().create(0, 0, 100, 100, 12);
help.text = "Left and Right change the tab\nwhen the bar has the focus.\n\nEscape cancels a move.";
tabs.addPage("Keyboard", help);
text.setText("Move a window by its title bar, resize it by its edges, with the left button.\n\nDouble click a title bar to maximise the window.\n\nRight click a file for its menu.\n\nDrag a file onto a folder to move it.");
