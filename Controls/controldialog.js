import { ControlWindow, FactoryWindow } from './controlwindow.js';
import { FactoryLabel } from './controllabel.js';
import { ControlButton, FactoryButton } from './controlbutton.js';
import { FactoryText } from './controltext.js';

const PADDING = 16;      // around the content
const GAP = 8;           // between two buttons, and above the input field
const BUTTON = 30;       // the height of a button
const BUTTON_MIN = 84;   // its smallest width
const INPUT = 32;        // the height of the input field
const TEXT_MAX = 420;    // the text is wrapped beyond this width
const WIDTH_MIN = 260;   // the smallest width of the content

/**
 * ControlDialog: a dialogue box. A standard window, modal: while it is open, the rest waits behind it.
 *   - title (""), text ("") : its title bar and its message; the message keeps its line breaks and is wrapped.
 *   - buttons               : [{ text, value, default, cancel }], from left to right. default: the one Enter
 *                             chooses; cancel: the one Escape and the close button choose. By default, one "OK".
 *   - prompt (false)        : shows a text field of one line under the message; value ("") is its text.
 *   - show()                : sizes it for its content, centres it in the area given by the host, opens it.
 *   - answer(value)         : closes it with this answer, as a button would.
 *   - onAnswer(value)       : to override; called once it is closed, with the value of the chosen button. With an
 *                             input field, a button other than cancel answers the text typed. Closed without
 *                             a button and without a cancel button: null.
 *   - shown (read-only).
 * Listeners: dialog.events.on('answer', (dialog, value) => …). Its window cannot be resized or maximised.
 * Create it with new FactoryDialog(desktop).create(): it is created closed. For the three usual cases, see Dialog.
 */
export class ControlDialog extends ControlWindow {
    #previous = null;   // the control that had the focus before it opened
    #asked = false;     // opened by show(), and not answered yet
    #answer = null;     // { value }: what answer() was given, until the window is closed
    #field = null;
    #parts = [];        // the controls built by show()
    constructor(desktop){
        super(desktop);
        this.modal = true;
        this.maximizable = false;
        this.text = "";
        this.buttons = [{ text: Dialog.labels.ok, value: true, default: true, cancel: true }];
        this.prompt = false;
        this.value = "";
        // Its own listener, so that an application may still replace onClosed.
        this.events.on('closed', () => this.#closed());
    }
    initialize(){
        super.initialize();
        this.canResize = false;
    }
    /** To override. */
    onAnswer(value){}
    get shown(){ return this.desktop.controls.includes(this); }
    /** The input field, once the box was shown with prompt = true; otherwise null. */
    get field(){ return this.#field; }

    show(){
        const desktop = this.desktop;
        if(!this.shown) this.#previous = desktop.focus;
        this.#build();
        // In the middle of what the host shows; without that, over the window that had the focus.
        const area = desktop.area() ?? this.#over();
        const x = area === null ? 20 : Math.round(area.x + (area.width - this.size.width) / 2);
        const y = area === null ? 20 : Math.round(area.y + (area.height - this.size.height) / 2);
        this.move.to(Math.max(x, area === null ? 0 : area.x), Math.max(y, area === null ? 0 : area.y));
        this.open();
        this.toFront();
        this.#asked = true;
        this.#answer = null;
        this.#first().focus();
    }
    answer(value){
        if(!this.shown) return;
        this.#answer = { value };
        if(!this.close()) this.#answer = null;
    }
    #over(){
        const form = this.#previous === null ? null : this.#previous.form;
        if(form === null || form === this || !this.desktop.controls.includes(form)) return null;
        return { x: form.inside.x, y: form.inside.y, width: form.size.width, height: form.size.height };
    }
    /** The control that takes the focus when the box opens: the input field, or the default button. */
    #first(){
        if(this.#field !== null) return this.#field;
        const buttons = this.#parts.filter(part => part instanceof ControlButton);
        const index = this.buttons.findIndex(button => button.default === true);
        return buttons[index] ?? buttons[0] ?? this;
    }
    /** The message cut into lines no wider than max. */
    #wrap(max){
        const font = this.theme.text.font;
        const wide = text => this.paint.measureText(text, font).width;
        const lines = [];
        for(const paragraph of String(this.text).split('\n')){
            let line = "";
            for(const word of paragraph.split(' ')){
                const longer = line === "" ? word : line + ' ' + word;
                if(line !== "" && wide(longer) > max){ lines.push(line); line = word; }
                else line = longer;
            }
            lines.push(line);
        }
        return { lines, width: Math.ceil(Math.max(0, ...lines.map(wide))) };
    }
    /** Builds the message, the input field and the buttons, and gives the window the size they need. */
    #build(){
        for(const part of this.#parts) part.dispose();
        this.#parts = [];
        this.#field = null;
        const font = this.theme.text.font;
        const border = this.border;
        const area = this.desktop.area();
        const room = area === null ? TEXT_MAX : Math.max(120, Math.min(TEXT_MAX, area.width - 2 * PADDING - border.left - border.right));
        const { lines, width: textWidth } = this.#wrap(room);
        const widths = this.buttons.map(button => Math.max(BUTTON_MIN, Math.ceil(this.paint.measureText(String(button.text), font).width) + 28));
        const buttonsWidth = widths.reduce((sum, width) => sum + width, 0) + GAP * Math.max(0, widths.length - 1);
        const width = Math.max(Math.min(WIDTH_MIN, room), textWidth, buttonsWidth);
        const textHeight = lines.length * Math.round(font.size * 1.2);
        // The window takes its size first: its controls are then placed in it without being pushed back.
        const height = PADDING + textHeight + (this.prompt ? GAP + INPUT : 0) + PADDING + (this.buttons.length > 0 ? BUTTON + PADDING : 0);
        this.resize.to(width + 2 * PADDING + border.left + border.right, height + border.top + border.bottom);

        let y = PADDING;
        const label = new FactoryLabel().create(PADDING, y, width, textHeight);
        label.text = lines.join('\n');
        this.#put(label);
        y += textHeight;
        if(this.prompt){
            y += GAP;
            const field = new FactoryText().create(PADDING, y, width, INPUT, 1);
            // One line: thin margins, so that the text has the height of the field.
            Object.assign(field.customTheme().text.margin, { top: 5, right: 6, bottom: 5, left: 6 });
            Object.assign(field, { multiline: false, acceptsTab: false, tabStop: true, text: String(this.value) });
            this.#put(field);
            field.selectAll();
            this.#field = field;
            y += INPUT;
        }
        y += PADDING;
        let x = PADDING + width - buttonsWidth;
        this.buttons.forEach((button, i) => {
            const control = new FactoryButton().create(x, y, widths[i], BUTTON);
            control.text = String(button.text);
            control.events.on('click', () => this.#choose(button));
            this.#put(control);
            x += widths[i] + GAP;
        });
    }
    #put(control){
        // Enter and Escape answer from anywhere in the box.
        control.events.on('keyDown', (part, keys) => this.#key(part, keys));
        this.add(control);
        this.#parts.push(control);
    }
    #key(control, keys){
        if(keys.ctrl || keys.alt || keys.meta || keys.repeat) return;
        if(keys.key === 'Escape') this.close();
        // A button that has the focus is clicked by Enter itself.
        else if(keys.key === 'Enter' && !(control instanceof ControlButton)){
            const button = this.buttons.find(button => button.default === true);
            if(button !== undefined) this.#choose(button);
        }
    }
    #choose(button){
        this.answer(this.prompt && button.cancel !== true ? this.#field.text : button.value);
    }
    #closed(){
        if(!this.#asked) return;
        this.#asked = false;
        const answer = this.#answer;
        this.#answer = null;
        const cancel = this.buttons.find(button => button.cancel === true);
        // Closed by Escape or by the close button: the cancel button answers, and an input is dropped.
        const value = answer !== null ? answer.value : cancel === undefined || this.prompt ? null : cancel.value;
        if(this.#field !== null) this.value = this.#field.text;
        const desktop = this.desktop;
        const previous = this.#previous;
        this.#previous = null;
        // The focus goes back where it was, if that control is still shown.
        if(desktop.focus === null && previous !== null && previous.form !== null && desktop.controls.includes(previous.form)) desktop.focus = previous;
        this.notify('answer', value);
    }
}

export class FactoryDialog extends FactoryWindow {
    static type = null;
    /** Created closed; show() sizes and centres it. */
    create(){
        const control = super.create(0, 0, WIDTH_MIN, 120);
        control.close();
        return control;
    }
    createControl(){ return new ControlDialog(this.desktop); }
}

/**
 * The three usual dialogue boxes, each in one line. They return a promise, resolved when the box is closed:
 *
 *     await Dialog.message("Saved.");
 *     if(await Dialog.confirm("Delete this file?", { title: "Delete" })) …     // true or false
 *     const name = await Dialog.prompt("Its name:", { value: "New file" });    // the text, or null if cancelled
 *
 * options: { title, value (prompt), factory }. factory: the FactoryDialog to use, for another desktop, another
 * theme or another kind of box. The texts of the buttons are in Dialog.labels: change them for another language.
 */
export const Dialog = {
    labels: { ok: "OK", cancel: "Cancel", yes: "Yes", no: "No" },
    message(text, options = {}){
        return ask(text, options, {}).then(() => undefined);
    },
    confirm(text, options = {}){
        const { yes, no } = Dialog.labels;
        return ask(text, options, { buttons: [{ text: yes, value: true, default: true }, { text: no, value: false, cancel: true }] });
    },
    prompt(text, options = {}){
        const { ok, cancel } = Dialog.labels;
        return ask(text, options, { prompt: true, value: options.value ?? "",
            buttons: [{ text: ok, value: true, default: true }, { text: cancel, value: null, cancel: true }] });
    }
};

/** Shows a box made for one question, and destroys it once answered. */
function ask(text, options, settings){
    const dialog = (options.factory ?? new FactoryDialog()).create();
    Object.assign(dialog, { title: options.title ?? "", text }, settings);
    return new Promise(resolve => {
        dialog.events.on('answer', (control, value) => {
            dialog.dispose();
            resolve(value);
        });
        dialog.show();
    });
}
