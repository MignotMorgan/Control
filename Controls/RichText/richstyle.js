/**
 * The styles of the rich text.
 *
 * A style is immutable and shared: a thousand characters in bold red point to the same object
 * (the Flyweight pattern). A style is never created with new: it is asked from get(), which always
 * returns the same object for the same values. Two equal styles are therefore the same object (===).
 */

// The checks of the values of a character style.
function checkFlag(value, name){
    if(value === undefined || value === null) return false;
    if(typeof value !== 'boolean') throw new TypeError(`CharStyle: ${name} must be a boolean`);
    return value;
}
function checkText(value, name){
    if(value === undefined || value === null) return null;
    if(typeof value !== 'string' || value === '') throw new TypeError(`CharStyle: ${name} must be a non-empty string or null`);
    return value;
}
function checkSize(value){
    if(value === undefined || value === null) return null;
    if(typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new TypeError('CharStyle: size must be a positive number or null');
    return value;
}

/** The style of a character. A null value means: the one of the control's theme. */
export class CharStyle {
    static #cache = new Map();
    #bold;
    #italic;
    #underline;
    #strike;
    #color;
    #size;
    #family;
    #key;

    constructor(values, key){
        this.#bold = values.bold;
        this.#italic = values.italic;
        this.#underline = values.underline;
        this.#strike = values.strike;
        this.#color = values.color;
        this.#size = values.size;
        this.#family = values.family;
        this.#key = key;
    }
    get bold(){ return this.#bold; }
    get italic(){ return this.#italic; }
    get underline(){ return this.#underline; }
    get strike(){ return this.#strike; }
    get color(){ return this.#color; }
    get size(){ return this.#size; }
    get family(){ return this.#family; }
    /** A string that identifies the style: two equal styles have the same one. */
    get key(){ return this.#key; }

    /** The default style: nothing special, everything comes from the theme. */
    static get default(){ return CharStyle.get({}); }

    /**
     * The style that has these values. Missing values take their default; an invalid value throws an error.
     * values: { bold, italic, underline, strike: booleans; color, family: texts or null; size: number > 0 or null }.
     */
    static get(values){
        const clean = {
            bold: checkFlag(values.bold, 'bold'),
            italic: checkFlag(values.italic, 'italic'),
            underline: checkFlag(values.underline, 'underline'),
            strike: checkFlag(values.strike, 'strike'),
            color: checkText(values.color, 'color'),
            size: checkSize(values.size),
            family: checkText(values.family, 'family')
        };
        const key = JSON.stringify(clean);
        let style = CharStyle.#cache.get(key);
        if(style === undefined){
            style = new CharStyle(clean, key);
            CharStyle.#cache.set(key, style);
        }
        return style;
    }
    /** The same style with a few values changed: style.with({ bold: true }). */
    with(patch){
        return CharStyle.get({ ...this.toJSON(), ...patch });
    }
    /** Only what differs from the default. */
    toJSON(){
        const json = {};
        if(this.#bold) json.bold = true;
        if(this.#italic) json.italic = true;
        if(this.#underline) json.underline = true;
        if(this.#strike) json.strike = true;
        if(this.#color !== null) json.color = this.#color;
        if(this.#size !== null) json.size = this.#size;
        if(this.#family !== null) json.family = this.#family;
        return json;
    }
}

const ALIGNS = ['left', 'center', 'right'];
const LISTS = ['none', 'bullet', 'number'];
export const MAX_HEADING = 3;
export const MAX_INDENT = 8;

// The checks of the values of a paragraph style.
function checkChoice(value, choices, name){
    if(value === undefined || value === null) return choices[0];
    if(!choices.includes(value)) throw new TypeError(`ParagraphStyle: ${name} must be one of ${choices.join(', ')}`);
    return value;
}
function checkLevel(value, max, name){
    if(value === undefined || value === null) return 0;
    if(!Number.isInteger(value) || value < 0 || value > max) throw new TypeError(`ParagraphStyle: ${name} must be an integer from 0 to ${max}`);
    return value;
}

/** The style of a paragraph: alignment, list, heading level (0: normal text), indent. */
export class ParagraphStyle {
    static #cache = new Map();
    #align;
    #list;
    #heading;
    #indent;
    #key;

    constructor(values, key){
        this.#align = values.align;
        this.#list = values.list;
        this.#heading = values.heading;
        this.#indent = values.indent;
        this.#key = key;
    }
    get align(){ return this.#align; }
    get list(){ return this.#list; }
    get heading(){ return this.#heading; }
    get indent(){ return this.#indent; }
    get key(){ return this.#key; }

    static get default(){ return ParagraphStyle.get({}); }

    /** values: { align: 'left' | 'center' | 'right'; list: 'none' | 'bullet' | 'number'; heading: 0 to 3; indent: 0 to 8 }. */
    static get(values){
        const clean = {
            align: checkChoice(values.align, ALIGNS, 'align'),
            list: checkChoice(values.list, LISTS, 'list'),
            heading: checkLevel(values.heading, MAX_HEADING, 'heading'),
            indent: checkLevel(values.indent, MAX_INDENT, 'indent')
        };
        const key = JSON.stringify(clean);
        let style = ParagraphStyle.#cache.get(key);
        if(style === undefined){
            style = new ParagraphStyle(clean, key);
            ParagraphStyle.#cache.set(key, style);
        }
        return style;
    }
    with(patch){
        return ParagraphStyle.get({ ...this.toJSON(), ...patch });
    }
    toJSON(){
        const json = {};
        if(this.#align !== 'left') json.align = this.#align;
        if(this.#list !== 'none') json.list = this.#list;
        if(this.#heading !== 0) json.heading = this.#heading;
        if(this.#indent !== 0) json.indent = this.#indent;
        return json;
    }
}
