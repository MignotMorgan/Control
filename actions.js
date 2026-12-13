/**
 * The actions: what a program can do, under a name.
 *
 * A function is not written in JSON, so a screen that was saved comes back with buttons that do nothing. A name is
 * written: the program declares its actions once, and a control says which one each of its events calls.
 *
 *     Actions.register('startGame', (control, ...values) => game.start());
 *     button.actions = { click: 'startGame' };          // written in JSON with the control
 *
 * When the button tells click, its method is called (onClick), then its listeners, then the action, with the
 * control and what the event tells. A name that is not declared does nothing: a screen drawn before the program
 * that will use it still opens, and Actions.has(name) says what is missing.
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
