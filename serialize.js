import { Core } from './core.js';
import { Themes } from './theme.js';
import { Factory } from './factory.js';
import { FactoryForm } from './form.js';
import { FactoryLabel } from './Controls/controllabel.js';
import { FactoryButton } from './Controls/controlbutton.js';
import { FactoryImage } from './Controls/controlimage.js';
import { FactoryCheckBox } from './Controls/controlcheckbox.js';
import { FactoryScrollBar } from './Controls/controlscrollbar.js';
import { FactoryList } from './Controls/controllist.js';
import { FactoryTree } from './Controls/controltree.js';
import { FactoryTable } from './Controls/controltable.js';
import { FactorySplitter } from './Controls/controlsplitter.js';
import { FactoryDropDown } from './Controls/controldropdown.js';
import { FactoryTabs } from './Controls/controltabs.js';
import { FactoryText } from './Controls/controltext.js';
import { FactoryRichText } from './Controls/RichText/factoryrichtext.js';
import { FactoryMenuBar } from './Controls/controlmenu.js';
import { FactoryWindow } from './Controls/controlwindow.js';

const VERSION = 1;
const factories = new Map(); // type → factory class

/**
 * Controls: writes a control and what it contains in JSON, and creates them again from it.
 *
 *     const json = Controls.toJSON(window);              // { version: 1, control: { type: 'window', … } }
 *     localStorage.setItem('screen', JSON.stringify(json));
 *     const again = Controls.fromJSON(JSON.parse(localStorage.getItem('screen')));
 *     again.find('save').onClick = save;                 // functions are not written: connect them again by id
 *
 * What is written: the type of each control, its place, its size, its borders, the settings that changed since
 * its creation, its theme if it is not the default one, and its children. What is not: the functions, the
 * listeners, the data of the program (the rows of a table, the nodes of a tree, items that are not plain texts),
 * the focus, and the menus and dialogue boxes, which the program opens itself.
 *
 * The type is the name its factory gives (Factory.type). The ready-made controls are registered here. For a
 * control of your own: static type = 'gauge' on its factory, Controls.register(FactoryGauge), and on its class
 * writeState() and, if needed, readState() (control.js).
 */
export class Controls {
    /** The version of the format written by toJSON. */
    static get version(){ return VERSION; }
    /** Registers a factory under its type (static type). The same type again replaces the factory. */
    static register(FactoryClass){
        const type = typeof FactoryClass === 'function' ? FactoryClass.type : undefined;
        if(typeof type !== 'string' || type === '') throw new Error('Controls.register(Factory): the factory needs a name: static type = "…"');
        factories.set(type, FactoryClass);
    }
    static has(type){ return factories.has(type); }
    /** The registered types, in the order they were registered. */
    static get types(){ return [...factories.keys()]; }

    /** The control and what it contains: { version, control }. Refused if one of them has an unknown type. */
    static toJSON(control){
        const json = control.write();
        Controls.#check(json, 'control');
        return { version: VERSION, control: json };
    }
    /**
     * Creates the control written by toJSON, and what it contains. A window opens in desktop; any other control
     * is returned alone, to be added to a parent. The whole JSON is checked first, and if anything fails while
     * creating, what was created is destroyed: an error leaves nothing behind.
     * Also takes the JSON of a control alone (control.write()), without its version.
     */
    static fromJSON(json, desktop = Core){
        if(json === null || typeof json !== 'object') throw new TypeError('Controls.fromJSON(json): not an object');
        let root = json;
        if('version' in json || !('type' in json)){
            if(json.version !== VERSION) throw new TypeError('Controls.fromJSON(json): unknown version ' + JSON.stringify(json.version) + '; this one reads version ' + VERSION);
            root = json.control;
        }
        Controls.#check(root, 'control');
        return Controls.#create(root, desktop, 'control');
    }

    /** Checks what every control has: a known type, a place, a size, borders, children. */
    static #check(json, path){
        if(json === null || typeof json !== 'object' || Array.isArray(json)) throw new TypeError(`Controls: ${path} is not an object`);
        if(typeof json.type !== 'string') throw new TypeError(`Controls: ${path} has no type`);
        if(!factories.has(json.type)) throw new TypeError(`Controls: ${path} has the unknown type "${json.type}". Known: ${[...factories.keys()].join(', ')}. For your own, Controls.register(Factory)`);
        for(const name of ['x', 'y', 'width', 'height'])
            if(!Number.isFinite(json[name])) throw new TypeError(`Controls: ${path}.${name} must be a number`);
        if(json.width < 0 || json.height < 0) throw new TypeError(`Controls: ${path} has a negative size`);
        if(json.border !== undefined && !(Array.isArray(json.border) && json.border.length === 4 && json.border.every(side => Number.isFinite(side) && side >= 0)))
            throw new TypeError(`Controls: ${path}.border must be four numbers: top, right, bottom, left`);
        if(json.themeName !== undefined && Themes.get(json.themeName) === null) throw new TypeError(`Controls: ${path} has the unknown theme "${json.themeName}"`);
        if(json.children !== undefined){
            if(!Array.isArray(json.children)) throw new TypeError(`Controls: ${path}.children must be an array`);
            json.children.forEach((child, i) => Controls.#check(child, `${path}.children[${i}]`));
        }
    }
    static #create(json, desktop, path){
        const FactoryClass = factories.get(json.type);
        const border = json.border;
        const factory = new FactoryClass(desktop);
        // Without borders in the JSON, the factory gives its own.
        const control = border === undefined ? factory.create(json.x, json.y, json.width, json.height)
            : factory.create(json.x, json.y, json.width, json.height, border[0], border[1], border[2], border[3]);
        try{
            if(json.themeName !== undefined) control.setTheme(Themes.get(json.themeName));
            if(json.theme !== undefined) control.customTheme().fromJSON(json.theme);
            // A control kept elsewhere than in the children (the page of tabs) is checked when it is created.
            control.readState(json, (child, name = 'a control') => {
                Controls.#check(child, `${path}: ${name}`);
                return Controls.#create(child, desktop, `${path}: ${name}`);
            });
            (json.children ?? []).forEach((child, i) => {
                const created = Controls.#create(child, desktop, `${path}.children[${i}]`);
                if(!control.add(created)){
                    created.dispose();
                    throw new Error(`Controls: ${path}.children[${i}] cannot be added to its parent`);
                }
            });
        } catch(error){
            control.dispose();
            throw error;
        }
        return control;
    }
}

for(const FactoryClass of [Factory, FactoryForm, FactoryWindow, FactoryLabel, FactoryButton, FactoryCheckBox, FactoryScrollBar, FactoryList, FactoryTree,
    FactoryTable, FactorySplitter, FactoryDropDown, FactoryTabs, FactoryText, FactoryRichText, FactoryMenuBar, FactoryImage]) Controls.register(FactoryClass);
