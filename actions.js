/**
 * The actions: what a program can do, under a name.
 *
 * A function is not written in JSON, so a screen that was saved comes back with buttons that do nothing. A name is
 * written: the program declares its actions once, and a control says which one each of its events calls.
 *
 *     Actions.register('startGame', (control, ...values) => game.start());
 *     button.actions = { click: 'startGame' };          // written in JSON with the control
 *
 * When the button tells click, its method is called (onClick), then its listeners, then the action. A name that is
 * not declared does nothing: a screen drawn before the program that will use it still opens, and Actions.has(name)
 * says what is missing.
 *
 * THE VALUE THE SCREEN GIVES
 * One action serves many controls when the screen says what each one means: a text, written with the name.
 *
 *     Actions.register('openScreen', (control, value) => game.open(value));
 *     options.actions = { click: { action: 'openScreen', value: 'options' } };
 *     credits.actions = { click: { action: 'openScreen', value: 'credits' } };
 *
 * An action is always called with the control, then this value (undefined when the screen gives none), then what
 * the event tells: (control, value, ...values).
 */
const actions = new Map();

export class Actions {
    /** Declares an action under this name. The same name again replaces the function. */
    static register(name, action){
        if(typeof name !== 'string' || name === '') throw new TypeError('Actions.register(name, action): the name must be a text that is not empty');
        if(typeof action !== 'function') throw new TypeError(`Actions.register("${name}", action): the action must be a function`);
        actions.set(name, action);
    }
    static has(name){ return actions.has(name); }
    /** The declared names, in the order they were declared. */
    static get names(){ return [...actions.keys()]; }
    /** Forgets this action. Returns true if it was declared. */
    static remove(name){ return actions.delete(name); }
    /**
     * What an event names, read: { action, value }, or null if it names nothing. An event names an action by its name
     * alone ("save"), or with a value: { action: "openScreen", value: "options" }. value is undefined when there is
     * none, or when it is an empty text.
     */
    static named(entry){
        if(typeof entry === 'string') return entry === '' ? null : { action: entry, value: undefined };
        if(entry === null || typeof entry !== 'object' || typeof entry.action !== 'string' || entry.action === '') return null;
        return { action: entry.action, value: typeof entry.value === 'string' && entry.value !== '' ? entry.value : undefined };
    }
    /** Forgets every action. */
    static clear(){ actions.clear(); }
    /** Calls the action of this name with the control and these values. Returns false, and does nothing, if it is not declared. */
    static run(name, control, ...values){
        const action = actions.get(name);
        if(action === undefined) return false;
        action(control, ...values);
        return true;
    }
}
