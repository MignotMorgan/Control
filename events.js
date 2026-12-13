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
 * What every control tells, beside the events of each kind of control (click, change, sort…):
 *   - mouseEnter, mouseLeave                  : the mouse comes over the control, or leaves it.
 *   - mouseMove { x, y }                      : it moves over it; x and y are in the control.
 *   - mouseDown, mouseUp { button, x, y }     : 'left', 'right' or 'middle'. The release goes to the control under
 *                                               the mouse; for the middle button, to the control of the press.
 *   - mouseClick { button: 'left', x, y }     : pressed then released on the same control.
 *   - mouseWheel { deltaX, deltaY, x, y, used }: used: did the control scroll with it?
 *   - keyDown, keyUp { key, keyCode, shift, ctrl, alt, meta, capslock, repeat }: for the control that has the focus.
 *   - focus, blur                             : it takes or loses the focus.
 * They come after the control did its own work (its Mouse and Keyboard parts), and change nothing to it.
 *
 * One event can refuse: closing, asked before a window closes. Its listeners receive { cancel: false }, and any of
 * them refuses with event.cancel = true: form.events.on('closing', (form, event) => { event.cancel = unsaved; }).
 *
 * Another can refuse and answer: contextMenu, asked before the menu of a right click opens (desktop.editing false).
 * It is told to the control that has the menu (control.contextMenu), or to the first one, from the control under the
 * mouse up to its window, that hears the event. Its listeners receive
 * { menu, target, x, y, keyboard, cancel: false }: menu, the menu about to open, which a listener fills or replaces;
 * target, the control under the mouse; x and y, where it opens, in the control, which a listener can change;
 * keyboard, true if a key asked for it (the Menu key, Shift+F10). event.cancel = true: no menu.
 *
 * The drag and drop tells six events, with { source, target, data, text, x, y, cancel: false }: source, the control
 * dragged or the one the data comes from (null for a drop coming from the host); target, the control that would
 * receive the drop; data, what is carried; x and y, the mouse in the control that is told.
 *   - dragStart, to the source: the drag begins. A listener gives event.data and event.text: the control then stays
 *     in place and a label with this text follows the mouse. event.cancel = true: no drag.
 *   - dragEnter, dragOver, dragLeave, to the target. event.cancel = true in dragEnter or dragOver refuses the drop.
 *   - drop, to the target: for a drop coming from the host, data is { text, files }.
 *   - dragEnd, to the source, with result: 'dropped', 'refused' or 'cancelled'.
 *
 * The control selected to be designed (desktop.selection) tells select when it takes the selection and deselect when
 * it loses it. Before the Delete key removes it, it tells remove with { cancel: false }: event.cancel = true keeps it.
 * The desktop has listeners too, for a program that follows every control at once:
 * desktop.events.on('select', (desktop, control, before) => …) and on('remove', (desktop, control, event) => …).
 *
 * The names are known: an unknown one is refused, so that a typing mistake does not stay silent. A control of
 * your own declares its events once: Events.register('launch'), then this.notify('launch') calls onLaunch()
 * and the listeners.
 */
const names = new Set(['click', 'change', 'move', 'resize', 'sort', 'expand', 'collapse', 'hide', 'answer', 'closing', 'closed', 'contextMenu',
    'select', 'deselect', 'remove',
    'dragStart', 'dragEnter', 'dragOver', 'dragLeave', 'drop', 'dragEnd',
    'mouseEnter', 'mouseLeave', 'mouseMove', 'mouseDown', 'mouseUp', 'mouseClick', 'mouseWheel', 'keyDown', 'keyUp', 'focus', 'blur']);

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
