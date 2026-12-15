/**
 * Values: the values of a program, by their names: "music" is true, "volume" is 60, "player" is "Morgan".
 *
 * A screen is created again each time it is opened, as it was drawn (screens.js): what the user set in it is kept
 * here. A control names the value it shows (control.shows = 'music'): it takes it when its screen opens, gives it
 * when the user changes it, and two controls that name the same value follow each other. Nothing is to be written
 * for that; the program reads and writes the same values for its own needs.
 *
 *     Core.values.set('volume', 60);                    // each desktop has its values: desktop.values
 *     Core.values.get('music');                         // undefined while nobody gave it
 *     Core.values.on((name, value, before) => { if(name === 'volume') sound.volume = value / 100; });
 *     Core.values.keep(storage, 'my-game-values');      // kept in the browser (browser.js), read again now
 *
 *   - get(name)          : the value, or undefined.
 *   - set(name, value)   : a text, a number or a boolean; anything else is refused. The same value again tells nothing.
 *   - has(name), names   : the names, in the order they were given.
 *   - remove(name), clear() : forgets one, or all; the listeners are told undefined.
 *   - on(listener)       : listener(name, value, before) is called after each change. Returns the function that
 *                          removes it.
 *   - toJSON(), load(json) : all the values as { name: value }; load sets those it is given and keeps the others.
 *                          What is not a text, a number or a boolean is left out.
 *   - keep(storage, key) : reads what storage holds under key, then writes there after each change. storage: an
 *                          object with get(key) and set(key, value) (browser.js). Returns the function that stops it.
 */
const kept = value => typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));

export class Values {
    #values = new Map();
    #listeners = [];
    #tell(name, value, before){
        for(const listener of this.#listeners.slice()) listener(name, value, before);
    }
    get(name){ return this.#values.get(name); }
    has(name){ return this.#values.has(name); }
    get names(){ return [...this.#values.keys()]; }
    set(name, value){
        if(typeof name !== 'string' || name === '') throw new TypeError('Values.set(name, value): the name must be a text that is not empty');
        if(!kept(value)) throw new TypeError(`Values.set("${name}", value): the value must be a text, a number or a boolean`);
        const before = this.#values.get(name);
        if(Object.is(before, value)) return;
        this.#values.set(name, value);
        this.#tell(name, value, before);
    }
    /** Forgets this value. Returns true if there was one. */
    remove(name){
        if(!this.#values.has(name)) return false;
        const before = this.#values.get(name);
        this.#values.delete(name);
        this.#tell(name, undefined, before);
        return true;
    }
    clear(){
        for(const name of this.names) this.remove(name);
    }
    on(listener){
        if(typeof listener !== 'function') throw new TypeError('Values.on(listener): the listener must be a function');
        if(!this.#listeners.includes(listener)) this.#listeners.push(listener);
        return () => { this.#listeners = this.#listeners.filter(one => one !== listener); };
    }
    toJSON(){ return Object.fromEntries(this.#values); }
    load(json){
        if(json === null || typeof json !== 'object' || Array.isArray(json)) return;
        for(const [name, value] of Object.entries(json)) if(name !== '' && kept(value)) this.set(name, value);
    }
    keep(storage, key){
        this.load(storage.get(key));
        return this.on(() => { storage.set(key, this.toJSON()); });
    }
}
