/**
 * The events of a control: for each event, the functions to call. It is the multicast delegate of C#:
 * several parts of a program listen to the same control without replacing one another.
 *
 *     const stop = control.events.on('click', control => console.log(control.id));
 *     stop();                                   // or control.events.off('click', listener)
 *
 * A listener receives the control, then what the event tells: on('sort', (table, column) => …).
 * The method of the control (onClick, onChange…) is still called, first: it is the listener of the control itself,
 * which a class overrides and which an application can replace. The listeners come after it, in the order they
 * were added. They are all called even if one throws; the first error is thrown again at the end.
 *
 * The names are known: an unknown one is refused, so that a typing mistake does not stay silent. A control of
 * your own declares its events once: Events.register('launch'), then this.notify('launch') calls onLaunch()
 * and the listeners.
 */
const names = new Set(['click', 'change', 'move', 'resize', 'sort', 'expand', 'collapse', 'hide', 'closed']);

export class Events {
    #control;
    #listeners = new Map(); // name → [function, …]
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }

    /** Declares an event name. Declaring it again changes nothing. */
    static register(name){
        if(typeof name !== 'string' || !/^[a-z][A-Za-z0-9]*$/.test(name)) throw new Error(`Events: "${name}" is not an event name (a word starting with a lower case letter)`);
        names.add(name);
    }
    static has(name){ return names.has(name); }
    /** The known names, in the order they were declared. */
    static get names(){ return [...names]; }
    /** The method of the control called for this event: 'click' → 'onClick'. */
    static method(name){ return 'on' + name[0].toUpperCase() + name.slice(1); }
    static check(name){
        if(!names.has(name)) throw new Error(`Events: unknown event "${name}". Known: ${[...names].join(', ')}. For your own, call Events.register("${name}") first`);
    }

    /** Adds a listener; adding the same one twice changes nothing. Returns the function that removes it. */
    on(name, listener){
        Events.check(name);
        if(typeof listener !== 'function') throw new Error(`Events: the listener of "${name}" must be a function`);
        const list = this.#listeners.get(name);
        if(list === undefined) this.#listeners.set(name, [listener]);
        else if(!list.includes(listener)) list.push(listener);
        return () => this.off(name, listener);
    }
    /** Removes a listener. Returns false if it was not there. */
    off(name, listener){
        Events.check(name);
        const list = this.#listeners.get(name);
        if(list === undefined) return false;
        const i = list.indexOf(listener);
        if(i === -1) return false;
        // A new list: a call in progress goes on with the old one.
        if(list.length === 1) this.#listeners.delete(name);
        else this.#listeners.set(name, list.filter(other => other !== listener));
        return true;
    }
    /** The number of listeners of this event. */
    count(name){
        Events.check(name);
        const list = this.#listeners.get(name);
        return list === undefined ? 0 : list.length;
    }
    /** Removes every listener of this event, or of all of them without a name. */
    clear(name = null){
        if(name === null){ this.#listeners.clear(); return; }
        Events.check(name);
        this.#listeners.delete(name);
    }
    /**
     * Calls the listeners of this event with the control, then values. Those added or removed meanwhile do not
     * change this call. All are called; the first error is thrown again at the end. Control.notify() calls it.
     */
    emit(name, ...values){
        Events.check(name);
        const list = this.#listeners.get(name);
        if(list === undefined) return;
        let failed = false, error = null;
        for(const listener of [...list]){
            try{ listener(this.#control, ...values); }
            catch(caught){ if(!failed){ failed = true; error = caught; } }
        }
        if(failed) throw error;
    }
}
