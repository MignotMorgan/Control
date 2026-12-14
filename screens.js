/**
 * Screens: the screens of a program, by their names, one shown at a time.
 *
 * A game has more than one screen: a menu, the options, the credits. The screen editor (Editor/screeneditor.js)
 * keeps them together in one project, a plain JSON value:
 *
 *     { project: 1, screens: [{ name: 'main', screen: { version: 1, control: { type: 'window', … } } }, …] }
 *
 * The program gives it to Screens, then asks for a screen by its name: its window is created, and the one that
 * was shown is closed.
 *
 *     import { Screens } from './screens.js';
 *     const screens = new Screens();
 *     screens.load(await (await fetch('./game.json')).json());
 *     Actions.register('openScreen', (control, value) => screens.open(value));   // a button of a screen opens another
 *     screens.open(screens.names[0]);
 *
 *   - load(json)        : takes a project, or one screen alone ({ version, control }, named 'main'). Returns the
 *                         names. What is not one of them is refused, and the screens there were are kept. The
 *                         screen that is shown stays until another is opened.
 *   - names (read-only) : the names, in the order of the project. has(name).
 *   - open(name)        : shows this screen in place of the one before. Returns its window; null, and nothing
 *                         changes, if no screen has this name. A screen that cannot be read (an unknown type)
 *                         throws, and the one before stays.
 *   - close()           : closes the screen that is shown.
 *   - current, window   : the name of the screen that is shown and its window; null when there is none.
 *   - onOpen(name, window) : to override; called when a screen has just been opened: fill it with the values of
 *                         the game here.
 * A screen is created again each time it is opened, as it was drawn: what the user changed in it (a check box)
 * is for the program to keep, in its actions, and to give back in onOpen.
 */
import { Core } from './core.js';
import { Controls } from './serialize.js';

/** The format of a project written by the editor. */
const PROJECT = 1;

export class Screens {
    #desktop;
    #screens = new Map();   // name → { version, control }
    #current = null;
    #window = null;
    constructor(desktop = Core){
        this.#desktop = desktop;
    }
    /** The version of the format of a project. */
    static get version(){ return PROJECT; }
    /** Is this JSON a project, and not one screen alone? */
    static isProject(json){ return json !== null && typeof json === 'object' && !Array.isArray(json) && 'screens' in json; }
    /**
     * The screens of this JSON, checked: [{ name, screen }]. A project gives its own; a screen alone gives one,
     * under this name. Throws a TypeError for what is neither.
     */
    static read(json, alone = 'main'){
        if(json === null || typeof json !== 'object' || Array.isArray(json)) throw new TypeError('Screens.read(json): an object is expected: a project { project, screens }, or a screen { version, control }');
        if(!Screens.isProject(json)) return [{ name: alone, screen: json }];
        if(json.project !== PROJECT) throw new TypeError('Screens.read(json): unknown project version ' + JSON.stringify(json.project) + '; this one reads version ' + PROJECT);
        if(!Array.isArray(json.screens) || json.screens.length === 0) throw new TypeError('Screens.read(json): "screens" must be a list of at least one screen');
        const names = new Set();
        return json.screens.map((entry, index) => {
            if(entry === null || typeof entry !== 'object' || typeof entry.name !== 'string' || entry.name.trim() === '')
                throw new TypeError('Screens.read(json): the screen ' + (index + 1) + ' has no name');
            if(names.has(entry.name)) throw new TypeError('Screens.read(json): two screens are named "' + entry.name + '"');
            if(entry.screen === null || typeof entry.screen !== 'object') throw new TypeError('Screens.read(json): the screen "' + entry.name + '" has no "screen"');
            names.add(entry.name);
            return { name: entry.name, screen: entry.screen };
        });
    }

    load(json){
        const screens = Screens.read(json);
        this.#screens = new Map(screens.map(({ name, screen }) => [name, screen]));
        return this.names;
    }
    get names(){ return [...this.#screens.keys()]; }
    has(name){ return this.#screens.has(name); }
    /** The name of the screen that is shown, or null. */
    get current(){ return this.window === null ? null : this.#current; }
    /** The window of the screen that is shown; null when there is none, or once it was closed. */
    get window(){ return this.#window !== null && this.#desktop.controls.includes(this.#window) ? this.#window : null; }
    /** To override. */
    onOpen(name, window){}

    open(name){
        const json = this.#screens.get(name);
        if(json === undefined) return null;
        const window = Controls.fromJSON(json, this.#desktop);
        if(!window.isForm()){
            window.dispose();
            throw new TypeError('Screens.open("' + name + '"): this screen is not a window');
        }
        this.close();
        this.#window = window;
        this.#current = name;
        this.onOpen(name, window);
        return window;
    }
    close(){
        const window = this.window;
        this.#window = null;
        this.#current = null;
        if(window !== null) window.dispose();
    }
}
