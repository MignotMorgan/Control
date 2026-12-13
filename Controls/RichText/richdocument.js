import { CharStyle, ParagraphStyle } from './richstyle.js';

/** The character that stands for an image in the text. */
export const OBJECT = '￼';

/**
 * The rich text document: a text, and its formatting.
 *
 * THE MODEL (an "attributed text", like Quill's Delta format):
 *   - text       : the whole text. '\n' ends a paragraph; OBJECT stands for an image.
 *   - runs       : the formatting of the characters, in consecutive runs: { length, style, image }.
 *                  The lengths add up to text.length. An image is a run of length 1.
 *   - paragraphs : the style of each paragraph; there is always one more than there are '\n'.
 *
 * A position is a number from 0 to text.length, between two characters: an image counts as one character.
 *
 * The runs and paragraphs arrays are never changed in place: each change builds new
 * ones. A state of the document (snapshot) is therefore free to keep, which serves undo and redo.
 *
 * A FRAGMENT is a piece of document, to insert, copy or paste: { text, runs, paragraphs },
 * with one paragraph style per '\n' of the fragment (the style of the paragraph that '\n' ends).
 */
export class RichDocument {
    #text = "";
    #runs = [];
    #paragraphs = [ParagraphStyle.default];
    #starts = [0];          // the position of the start of each paragraph

    get text(){ return this.#text; }
    get length(){ return this.#text.length; }
    get runs(){ return this.#runs; }
    get paragraphs(){ return this.#paragraphs; }
    get paragraphCount(){ return this.#paragraphs.length; }

    // === READING ===

    /** The number of the paragraph that contains a position. */
    paragraphAt(position){
        const starts = this.#starts;
        let low = 0;
        let high = starts.length - 1;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(starts[middle] <= position) low = middle;
            else high = middle - 1;
        }
        return low;
    }
    paragraphStart(index){ return this.#starts[index]; }
    /** The end of the paragraph, before its '\n'. */
    paragraphEnd(index){ return index + 1 < this.#starts.length ? this.#starts[index + 1] - 1 : this.#text.length; }
    /** The run that contains the character at index: { style, image }, or null outside the text. */
    runAt(index){
        if(index < 0 || index >= this.#text.length) return null;
        let position = 0;
        for(const run of this.#runs){
            position += run.length;
            if(index < position) return run;
        }
        return null;
    }
    /**
     * The style a character typed at this position would have: the one of the character before it in the same
     * paragraph; at the start of a paragraph, the one of the character after it (the '\n' of an empty paragraph
     * thus keeps the style one was writing in).
     */
    styleAt(position){
        const start = this.#starts[this.paragraphAt(position)];
        let run = position > start ? this.runAt(position - 1) : this.runAt(position);
        if(run === null) run = this.runAt(position - 1);
        return run === null ? CharStyle.default : run.style;
    }
    /** The image at index ({ url, width, height }), or null. */
    imageAt(index){
        const run = this.runAt(index);
        return run === null ? null : run.image;
    }
    /** The fragment [start, end[. */
    slice(start, end){
        start = this.clamp(start);
        end = this.clamp(end);
        if(start > end){ const swap = start; start = end; end = swap; }
        const afterStart = this.#split(this.#runs, start)[1];
        const runs = this.#split(afterStart, end - start)[0];
        return {
            text: this.#text.slice(start, end),
            runs,
            paragraphs: this.#paragraphs.slice(this.paragraphAt(start), this.paragraphAt(end))
        };
    }
    clamp(position){
        if(!Number.isFinite(position)) return 0;
        return Math.max(0, Math.min(Math.trunc(position), this.#text.length));
    }

    // === CHANGES ===

    /**
     * The only way in for changes of the text: replaces [start, end[ with a fragment.
     * Merged paragraphs take the style of the last one (the one whose '\n' remains), as in Word.
     */
    splice(start, end, fragment){
        start = this.clamp(start);
        end = this.clamp(end);
        if(start > end){ const swap = start; start = end; end = swap; }
        this.#checkFragment(fragment);
        const first = this.paragraphAt(start);
        const last = this.paragraphAt(end);
        const left = this.#split(this.#runs, start)[0];
        const right = this.#split(this.#runs, end)[1];
        this.#text = this.#text.slice(0, start) + fragment.text + this.#text.slice(end);
        this.#runs = this.#normalize([...left, ...fragment.runs, ...right]);
        this.#paragraphs = [...this.#paragraphs.slice(0, first), ...fragment.paragraphs, ...this.#paragraphs.slice(last)];
        this.#index();
    }
    /**
     * Replaces [start, end[ with plain text, in a character style. The new paragraphs
     * take the style of the paragraph they are inserted in. An OBJECT in the text is removed: it would have no image.
     */
    replace(start, end, text, style = CharStyle.default){
        text = String(text).replace(/\r\n?/g, '\n').split(OBJECT).join('');
        this.splice(start, end, this.fragment(text, style, this.#paragraphs[this.paragraphAt(this.clamp(Math.min(start, end)))]));
    }
    /** A fragment of plain text: a character style, and a style for the paragraphs it ends. */
    fragment(text, style = CharStyle.default, paragraph = ParagraphStyle.default){
        const count = text.split('\n').length - 1;
        return {
            text,
            runs: text.length > 0 ? [{ length: text.length, style, image: null }] : [],
            paragraphs: new Array(count).fill(paragraph)
        };
    }
    /** Inserts an image at a position. It counts as one character. */
    insertImage(position, url, width, height, style = CharStyle.default){
        const image = RichDocument.image({ url, width, height });
        this.splice(position, position, { text: OBJECT, runs: [{ length: 1, style, image }], paragraphs: [] });
    }
    /** Changes the style of the characters of [start, end[: change receives each style and returns the new one. */
    setCharStyle(start, end, change){
        start = this.clamp(start);
        end = this.clamp(end);
        if(start > end){ const swap = start; start = end; end = swap; }
        if(start === end) return;
        const [left, rest] = this.#split(this.#runs, start);
        const [middle, right] = this.#split(rest, end - start);
        this.#runs = this.#normalize([...left, ...middle.map(run => ({ length: run.length, style: change(run.style), image: run.image })), ...right]);
    }
    /** Changes the style of the paragraphs numbered first to last included. */
    setParagraphStyle(first, last, change){
        const paragraphs = this.#paragraphs.slice();
        for(let i = Math.max(0, first); i <= Math.min(last, paragraphs.length - 1); i++) paragraphs[i] = change(paragraphs[i]);
        this.#paragraphs = paragraphs;
    }

    // === STATES AND SAVING ===

    /** The state of the document, to give back later to restore(). Free: the arrays are never changed in place. */
    snapshot(){ return { text: this.#text, runs: this.#runs, paragraphs: this.#paragraphs }; }
    restore(snapshot){
        this.#text = snapshot.text;
        this.#runs = snapshot.runs;
        this.#paragraphs = snapshot.paragraphs;
        this.#index();
    }
    toJSON(){
        return {
            version: 1,
            text: this.#text,
            runs: this.#runs.map(run => {
                const json = { length: run.length };
                const style = run.style.toJSON();
                if(Object.keys(style).length > 0) json.style = style;
                if(run.image !== null) json.image = { url: run.image.url, width: run.image.width, height: run.image.height };
                return json;
            }),
            paragraphs: this.#paragraphs.map(paragraph => paragraph.toJSON())
        };
    }
    /** Loads a document saved by toJSON. All or nothing: an error leaves the document as it was. */
    fromJSON(json){
        if(json === null || typeof json !== 'object') throw new TypeError('RichDocument.fromJSON: an object is expected');
        if(json.version !== 1) throw new TypeError('RichDocument.fromJSON: unknown version');
        if(typeof json.text !== 'string') throw new TypeError('RichDocument.fromJSON: text must be a string');
        if(!Array.isArray(json.runs) || !Array.isArray(json.paragraphs)) throw new TypeError('RichDocument.fromJSON: runs and paragraphs must be arrays');
        const text = json.text.replace(/\r\n?/g, '\n');
        const runs = json.runs.map(run => {
            if(run === null || typeof run !== 'object' || !Number.isInteger(run.length) || run.length <= 0) throw new TypeError('RichDocument.fromJSON: a run needs a positive integer length');
            return {
                length: run.length,
                style: run.style != null ? CharStyle.get(run.style) : CharStyle.default,
                image: run.image != null ? RichDocument.image(run.image) : null
            };
        });
        const paragraphs = json.paragraphs.map(paragraph => ParagraphStyle.get(paragraph === null || typeof paragraph !== 'object' ? {} : paragraph));
        if(paragraphs.length !== text.split('\n').length) throw new TypeError('RichDocument.fromJSON: one paragraph style is expected per paragraph');
        this.#checkRuns(text, runs);
        this.#text = text;
        this.#runs = this.#normalize(runs);
        this.#paragraphs = paragraphs;
        this.#index();
    }
    /** Checks and freezes the description of an image: { url, width, height }. */
    static image(values){
        if(values === null || typeof values !== 'object') throw new TypeError('RichDocument: an image is { url, width, height }');
        if(typeof values.url !== 'string' || values.url === '') throw new TypeError('RichDocument: image url must be a non-empty string');
        for(const name of ['width', 'height'])
            if(typeof values[name] !== 'number' || !Number.isFinite(values[name]) || values[name] <= 0) throw new TypeError(`RichDocument: image ${name} must be a positive number`);
        return Object.freeze({ url: values.url, width: values.width, height: values.height });
    }

    // === CHARACTERS AND WORDS ===

    /** The previous position, without stopping in the middle of a character encoded on two units (emoji). */
    prev(position){
        const text = this.#text;
        if(position <= 0) return 0;
        position--;
        if(position > 0 && this.#isLow(text.charCodeAt(position)) && this.#isHigh(text.charCodeAt(position - 1))) position--;
        return position;
    }
    next(position){
        const text = this.#text;
        if(position >= text.length) return text.length;
        position++;
        if(position < text.length && this.#isHigh(text.charCodeAt(position - 1)) && this.#isLow(text.charCodeAt(position))) position++;
        return position;
    }
    /** The start of the word on the left (Ctrl+Left). */
    wordLeft(position){
        const text = this.#text;
        const from = position;
        while(position > 0 && this.#kind(text[position - 1]) === 0) position--;
        if(position === 0) return 0;
        const kind = this.#kind(text[position - 1]);
        if(kind === 3) return position === from ? position - 1 : position;
        while(position > 0 && this.#kind(text[position - 1]) === kind) position--;
        return position;
    }
    /** The start of the next word (Ctrl+Right). */
    wordRight(position){
        const text = this.#text;
        const length = text.length;
        if(position >= length) return length;
        const kind = this.#kind(text[position]);
        if(kind === 3) return position + 1;
        if(kind !== 0) while(position < length && this.#kind(text[position]) === kind) position++;
        while(position < length && this.#kind(text[position]) === 0) position++;
        return position;
    }
    /** The word (or the run of spaces, of punctuation, or the image) touching a position: [start, end]. */
    wordAt(position){
        const text = this.#text;
        let index = -1;
        if(position < text.length && text[position] !== '\n') index = position;
        else if(position > 0 && text[position - 1] !== '\n') index = position - 1;
        if(index === -1) return [position, position];
        const kind = this.#kind(text[index]);
        let start = index;
        let end = index + 1;
        if(kind !== 4){
            while(start > 0 && this.#kind(text[start - 1]) === kind) start--;
            while(end < text.length && this.#kind(text[end]) === kind) end++;
        }
        return [start, end];
    }
    /** The paragraph that contains a position, without its '\n': [start, end]. */
    paragraphRange(position){
        const index = this.paragraphAt(position);
        return [this.paragraphStart(index), this.paragraphEnd(index)];
    }

    // === INTERNAL ===

    /** 0: space; 1: letter, digit or _; 2: punctuation; 3: line break; 4: image. */
    #kind(character){
        if(character === '\n') return 3;
        if(character === OBJECT) return 4;
        if(/\s/.test(character)) return 0;
        if(/[\p{L}\p{N}_]/u.test(character)) return 1;
        return 2;
    }
    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    #isLow(code){ return code >= 0xDC00 && code <= 0xDFFF; }
    /** Computes the start of each paragraph again. */
    #index(){
        const starts = [0];
        const text = this.#text;
        for(let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
        this.#starts = starts;
    }
    /** Cuts a list of runs at a position: [before, after]. */
    #split(runs, position){
        const left = [];
        const right = [];
        let offset = 0;
        for(const run of runs){
            if(offset + run.length <= position) left.push(run);
            else if(offset >= position) right.push(run);
            else {
                const cut = position - offset;
                left.push({ length: cut, style: run.style, image: null });
                right.push({ length: run.length - cut, style: run.style, image: null });
            }
            offset += run.length;
        }
        return [left, right];
    }
    /** Joins neighbouring runs of the same style; an image stays a run of its own. */
    #normalize(runs){
        const result = [];
        for(const run of runs){
            if(run.length === 0) continue;
            const last = result.length > 0 ? result[result.length - 1] : null;
            if(last !== null && last.style === run.style && last.image === null && run.image === null)
                result[result.length - 1] = { length: last.length + run.length, style: run.style, image: null };
            else result.push(run);
        }
        return result;
    }
    #checkFragment(fragment){
        if(fragment === null || typeof fragment !== 'object' || typeof fragment.text !== 'string' || !Array.isArray(fragment.runs) || !Array.isArray(fragment.paragraphs))
            throw new TypeError('RichDocument: a fragment is { text, runs, paragraphs }');
        if(fragment.paragraphs.length !== fragment.text.split('\n').length - 1) throw new TypeError('RichDocument: a fragment needs one paragraph style per line break');
        for(const paragraph of fragment.paragraphs)
            if(!(paragraph instanceof ParagraphStyle)) throw new TypeError('RichDocument: a paragraph style is expected');
        this.#checkRuns(fragment.text, fragment.runs);
    }
    /** The runs cover the whole text, and the images are exactly where the text has an OBJECT. */
    #checkRuns(text, runs){
        let position = 0;
        for(const run of runs){
            if(!(run.style instanceof CharStyle)) throw new TypeError('RichDocument: a character style is expected');
            if(run.image !== null && (run.length !== 1 || text[position] !== OBJECT)) throw new TypeError('RichDocument: an image run must cover exactly one object character');
            if(run.image === null && text.slice(position, position + run.length).includes(OBJECT)) throw new TypeError('RichDocument: an object character needs an image');
            position += run.length;
        }
        if(position !== text.length) throw new TypeError('RichDocument: the runs must cover the whole text');
    }
}
