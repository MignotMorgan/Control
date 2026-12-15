/**
 * The images, loaded once each. An image is asked by its address, or by a name the program gave to an address
 * with define(): the images a project carries with it (screens.js) have names, "logo.png", and no file.
 *   - get(url)             : the image of this name if one is defined, of this address otherwise.
 *   - define(name, source) : this name now stands for this address (a "data:" address holds the image itself).
 *   - defined(name)        : the address this name stands for, or null.
 *   - names                : the names that are defined.
 *   - forget(name)         : the name is an address again. Returns true if it was defined.
 */
export class ThemeImages {
    static #images = new Map();
    static #named = new Map();
    static get(url){ return this.add(url); }
    static add(url){
        const source = this.#named.get(url) ?? url;
        if(this.#images.has(source)){return this.#images.get(source);}
        const image = new Image();
        image.src = source;
        this.#images.set(source, image);
        return image;
    }
    static define(name, source){
        if(typeof name !== 'string' || name === '') throw new TypeError('ThemeImages.define(name, source): the name must be a text that is not empty');
        if(typeof source !== 'string' || source === '') throw new TypeError('ThemeImages.define("' + name + '", source): the source must be an address, a text that is not empty');
        this.#named.set(name, source);
    }
    static defined(name){ return this.#named.get(name) ?? null; }
    static get names(){ return [...this.#named.keys()]; }
    static forget(name){ return this.#named.delete(name); }
}

export class Themes {
    static #themes = new Map();
    static #default = null;
    static get default(){
        if(this.#default === null){
            const theme = new Theme();
            this.#default = this.has(theme.name) ? this.get(theme.name) : this.add(theme);
        }
        return this.#default;
    }
    /** The shared theme of this name, or null if there is none. */
    static get(name){
        return this.#themes.has(name) ? this.#themes.get(name) : null;
    }
    static has(name){ return this.#themes.has(name); }
    /** Shares a theme under its name. A name already taken throws an error: to replace it, remove() first. */
    static add(theme){
        if(theme.base !== null) throw new Error('Themes.add(theme): a theme laid on another one cannot be shared, use clone()');
        if(this.#themes.has(theme.name)) throw new Error('Themes.add(theme): a theme named "' + theme.name + '" already exists');
        this.#themes.set(theme.name, theme);
        return theme;
    }
    /**
     * Removes a shared theme. Returns true if it existed. The controls that use it keep it.
     * The default theme cannot be removed.
     */
    static remove(name){
        if(name === this.default.name) throw new Error('Themes.remove(name): the default theme cannot be removed');
        return this.#themes.delete(name);
    }
    /** Every shared theme, the default one first (created here if it has not been used yet). */
    static toJSON(){
        const themes = new Set([this.default, ...this.#themes.values()]);
        return { version: 1, themes: [...themes].map(theme => theme.toJSON()) };
    }
    /**
     * Reads shared themes back. A theme already there is changed in place: the controls that use it
     * change at once. All or nothing: an error changes no theme.
     */
    static fromJSON(json){
        if(json === null || typeof json !== 'object' || json.version !== 1) throw new TypeError('Themes.fromJSON(json): unknown version');
        if(!Array.isArray(json.themes)) throw new TypeError('Themes.fromJSON(json): themes must be an array');
        const loaded = json.themes.map(item => {
            if(item === null || typeof item !== 'object' || typeof item.name !== 'string') throw new TypeError('Themes.fromJSON(json): each theme must have a name');
            const theme = new Theme(item.name);
            theme.fromJSON(item);
            return theme;
        });
        loaded.forEach((theme, i) => {
            if(this.has(theme.name)) this.get(theme.name).fromJSON(json.themes[i]);
            else this.add(theme);
        });
    }
}

export class Theme {
    #name;
    #customized = false;
    #base = null; // the theme this one is laid on (derive), or null
    #background = {
        color: "#ffffff", 
        image:{url: "", mode: 'stretch'}, 
        rectangle:{ color: "#9aa0a6", lineWidth: 1 },
        border: { color: "#e4e7eb", rectangle:{ color: "#9aa0a6", lineWidth: 1} }
    };
    #drag = { color: "#2979ff", alpha: 0.5 };
    // The basic controls (button, check box…), drawn flat: they use neither background nor the border.
    #control = {
        color: "#f0f0f0", // the background of a button
        field: "#ffffff", // the background of what can be filled in: the check box, the list
        rectangle: { color: "#8a8a8a", lineWidth: 1 },
        accent: "#1a66d6", // what is chosen: the check mark, the selected row
        accentText: "#ffffff", // the text placed over accent
        danger: "#d93025", // what closes or deletes: the close button of a window, when hovered
        hover: { color: "#000000", alpha: 0.08 },
        pressed: { color: "#000000", alpha: 0.2 },
        focus: { color: "#1a66d6", lineWidth: 2 },
        disabled: { alpha: 0.4 },
        shade: { color: "#000000", alpha: 0.25 } // over a window that waits behind a modal one
    };
    #text = { 
        font : { family: "Arial", size: 16, style: "normal", color: "#000" },
        cursor:{ color: "#000", lineWidth: 1 },
        margin: {top: 10, right: 10, bottom: 10, left: 10}
    };
    
    constructor(name = "default"){
        this.#name = name;
        this.#lock(this.#background);
        this.#lock(this.#drag);
        this.#lock(this.#control);
        this.#lock(this.#text);
    }
    
    get name(){ return this.#name;}
    get base(){ return this.#base; }
    get background(){ return this.#background;}
    get drag(){ return this.#drag;}
    get control(){ return this.#control; }
    get text(){ return this.#text;}

    get customized(){ return this.#customized; }
    set customized(value){ this.#customized = value; }
    /**
     * A blank theme laid on this one: it only keeps what is written in it, and answers
     * for the rest with the values of this one, even if they change later.
     * Deleting a value (delete) brings back the one of the base.
     */
    derive(name = this.name){
        const theme = new Theme(name);
        theme.#base = this;
        theme.#background = this.#layer(this.#background);
        theme.#drag = this.#layer(this.#drag);
        theme.#control = this.#layer(this.#control);
        theme.#text = this.#layer(this.#text);
        return theme;
    }
    /** Lays this theme on another base, keeping its changes. Only for a theme created by derive(). */
    setBase(base){
        if(this.#base === null) throw new Error('Theme.setBase(base): this theme has no base');
        this.#attach(this.#background, base.#background);
        this.#attach(this.#drag, base.#drag);
        this.#attach(this.#control, base.#control);
        this.#attach(this.#text, base.#text);
        this.#base = base;
    }
    /** Links a group and its subgroups to those of the new base. Its own values do not move. */
    #attach(layer, base){
        Object.setPrototypeOf(layer, base);
        for(const key in base)
            if(typeof base[key] === 'object') this.#attach(layer[key], base[key]);
    }
    /** A blank group laid on base, with its subgroups, blank as well. */
    #layer(base){
        const layer = Object.create(base);
        for(const key in base)
            if(typeof base[key] === 'object')
                Object.defineProperty(layer, key, { value: this.#layer(base[key]), enumerable: true });
        return layer;
    }
    /** Forbids replacing a whole subgroup (text.font = {…}): the themes laid on it would lose their link. */
    #lock(group){
        for(const key in group)
            if(typeof group[key] === 'object'){
                Object.defineProperty(group, key, { writable: false });
                this.#lock(group[key]);
            }
    }
    /** An independent theme, with the same values, including those that come from the base. */
    clone(name = this.name){
        const theme = new Theme(name);
        this.#copy(theme.#background, this.#background);
        this.#copy(theme.#drag, this.#drag);
        this.#copy(theme.#control, this.#control);
        this.#copy(theme.#text, this.#text);
        return theme;
    }
    /** A shared theme: its name and all its values. A theme laid on another: the name of its base and its changes. */
    toJSON(){
        const json = { version: 1 };
        if(this.#base === null) json.name = this.name;
        else json.base = this.#base.name;
        json.background = structuredClone(this.#background);
        json.drag = structuredClone(this.#drag);
        json.control = structuredClone(this.#control);
        json.text = structuredClone(this.#text);
        return json;
    }
    /**
     * Reads back what toJSON gave; an error changes nothing. The name does not change. Shared theme: a missing
     * value stays as it is. Theme laid on another: it takes its base back and only the changes read.
     */
    fromJSON(json){
        this.#check(json);
        if(this.#base !== null){
            if( json.base != null ){
                const base = Themes.get(json.base);
                if(base === null) throw new TypeError('Theme.fromJSON(json): unknown base "' + json.base + '"');
                this.setBase(base);
            }
            this.#clear(this.#background);
            this.#clear(this.#drag);
            this.#clear(this.#control);
            this.#clear(this.#text);
        }
        this.#copy(this.#background, json.background);
        this.#copy(this.#drag, json.drag);
        this.#copy(this.#control, json.control);
        this.#copy(this.#text, json.text);
    }
    #check(json){
        if(json === null || typeof json !== 'object' || json.version !== 1) throw new TypeError('Theme.fromJSON(json): unknown version');
        this.#checkGroup(this.#background, json.background, 'background');
        this.#checkGroup(this.#drag, json.drag, 'drag');
        this.#checkGroup(this.#control, json.control, 'control');
        this.#checkGroup(this.#text, json.text, 'text');
    }
    /** Each value present must be of the same type as the one of the theme: a text, a number or a group. */
    #checkGroup(group, source, label){
        if(source == null) return;
        if(typeof source !== 'object') throw new TypeError('Theme.fromJSON(json): ' + label + ' must be an object');
        for(const key in group){
            const value = source[key];
            const path = label + '.' + key;
            if(typeof group[key] === 'object') this.#checkGroup(group[key], value, path);
            else if(value != null && (typeof value !== typeof group[key] || Number.isNaN(value)))
                throw new TypeError('Theme.fromJSON(json): ' + path + ' must be a ' + typeof group[key]);
        }
    }
    /** Copies into group the values present in source; the others stay as they are. */
    #copy(group, source){
        if(source == null) return;
        for(const key in group){
            if(source[key] == null) continue;
            if(typeof group[key] === 'object') this.#copy(group[key], source[key]);
            else group[key] = source[key];
        }
    }
    /** Deletes the changes of a blank group: it only answers with the values of its base. */
    #clear(layer){
        for(const key of Object.keys(layer)){
            if(typeof layer[key] === 'object') this.#clear(layer[key]);
            else delete layer[key];
        }
    }
}
