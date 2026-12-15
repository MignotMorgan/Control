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
 *   - open(name)        : shows this screen in place of those that are shown. Returns its window; null, and
 *                         nothing changes, if no screen has this name. A screen that cannot be read (an unknown
 *                         type) throws, and what was shown stays.
 *   - openOver(name)    : shows this screen over the one that is shown, which stays behind it and waits: a pause
 *                         over the game, a question before leaving. Its window is modal (form.modal): the mouse
 *                         and the keyboard do not reach the windows behind it, which are shaded.
 *   - close()           : closes the screen in front: the one behind it, if any, is used again.
 *   - closeAll()        : closes every screen.
 *   - current, window   : the name of the screen in front and its window; null when there is none.
 *   - stack (read-only) : the names of the screens that are shown, from the one behind to the one in front.
 *   - onOpen(name, window) : to override; called when a screen has just been opened, once its controls have
 *                         taken and given the values of the program they show (values.js). Fill it with
 *                         the rest of the game here.
 *
 *     Actions.register('openOver', (control, value) => screens.openOver(value));   // "Pause", "Quit?"
 *     Actions.register('closeScreen', () => screens.close());                      // "Resume", "No"
 *
 * A screen is created again each time it is opened, as it was drawn: what the user changed in it (a check box)
 * is for the program to keep, in its actions, and to give back in onOpen.
 */
import { Core } from './core.js';
import { Controls } from './serialize.js';
import { ThemeImages } from './theme.js';

/** The format of a project written by the editor. */
const PROJECT = 1;

export class Screens {
    #desktop;
    #screens = new Map();   // name → { version, control }
    #shown = [];            // [{ name, window }], from the one behind to the one in front
    #images = [];           // the names of the images the project carries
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

    /**
     * The images this JSON carries with it, checked: { name: address }, the address being the image itself
     * ("data:image/png;base64,…"). A screen alone, or a project without images, gives none. Throws a TypeError if
     * "images" is not names and texts.
     */
    static images(json){
        if(!Screens.isProject(json) || json.images === undefined || json.images === null) return {};
        const images = json.images;
        if(typeof images !== 'object' || Array.isArray(images)) throw new TypeError('Screens.images(json): "images" must be an object { name: address }');
        for(const [name, source] of Object.entries(images))
            if(name === '' || typeof source !== 'string' || source === '') throw new TypeError('Screens.images(json): the image "' + name + '" must have a name and an address');
        return { ...images };
    }

    /** Reads the screens, and gives their names to the images the project carries (ThemeImages): a control then shows one by its name. */
    load(json){
        const screens = Screens.read(json);
        const images = Screens.images(json);
        this.#screens = new Map(screens.map(({ name, screen }) => [name, screen]));
        for(const [name, source] of Object.entries(images)) ThemeImages.define(name, source);
        this.#images = Object.keys(images);
        return this.names;
    }
    /** The names of the images the project carries. */
    get images(){ return this.#images.slice(); }
    get names(){ return [...this.#screens.keys()]; }
    has(name){ return this.#screens.has(name); }
    /** The screens that are shown and still open: a window closed by the user is no longer one of them. */
    #open(){
        this.#shown = this.#shown.filter(one => this.#desktop.controls.includes(one.window));
        return this.#shown;
    }
    get stack(){ return this.#open().map(one => one.name); }
    /** The name of the screen in front, or null. */
    get current(){ return this.#open().at(-1)?.name ?? null; }
    /** The window of the screen in front; null when there is none, or once it was closed. */
    get window(){ return this.#open().at(-1)?.window ?? null; }
    /** To override. */
    onOpen(name, window){}

    /** The window of this screen, created; null if no screen has this name. */
    #create(name, method){
        const json = this.#screens.get(name);
        if(json === undefined) return null;
        const window = Controls.fromJSON(json, this.#desktop);
        if(!window.isForm()){
            window.dispose();
            throw new TypeError('Screens.' + method + '("' + name + '"): this screen is not a window');
        }
        // Its controls take the values of the program they show, or give what was drawn, before onOpen and the first frame.
        window.followValues();
        return window;
    }
    open(name){
        const window = this.#create(name, 'open');
        if(window === null) return null;
        this.closeAll();
        this.#shown.push({ name, window });
        this.onOpen(name, window);
        return window;
    }
    openOver(name){
        const window = this.#create(name, 'openOver');
        if(window === null) return null;
        window.modal = true;
        this.#open().push({ name, window });
        this.onOpen(name, window);
        return window;
    }
    /** Closes the screen in front. Returns false if none is shown. */
    close(){
        const front = this.#open().pop();
        if(front === undefined) return false;
        front.window.dispose();
        return true;
    }
    closeAll(){
        const shown = this.#open();
        this.#shown = [];
        for(const one of shown.reverse()) one.window.dispose();
    }
}
