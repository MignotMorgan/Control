import { Control } from '../control.js';
import { Draw } from '../draw.js';
import { Mouse, Keyboard } from '../input.js';
import { Resize, Scale } from '../transformation.js';
import { Factory } from '../factory.js';

/**
 * ControlText: an editable text field, on one or several lines.
 *
 * SETTINGS (public fields):
 *   - multiline (true)      : several lines; when false, Enter does nothing and pasted text loses its line breaks.
 *   - wrap (true)           : with several lines, lines that are too long are wrapped; when false, the text scrolls sideways.
 *   - readonly (false)      : the user cannot change the text; they can select and copy it.
 *   - maxLength (-1)        : maximum length of the text; -1: no limit. What goes past it is cut.
 *   - placeholder ("")      : grey text shown when the field is empty.
 *   - tabText ("    ")      : what the Tab key inserts.
 *   - acceptsTab (true)     : Tab inserts tabText; when false, Tab goes to the next control (a form to fill in).
 *   - lineSpacing (1.1)     : height of a line, as a multiple of the font size (1.2 is airier).
 *   - selectionColor, selectionAlpha, placeholderColor, scrollbarColor: colours of this field.
 *   The font, the margins and the cursor come from the theme (Theme.text).
 *
 * POSITIONS: a number from 0 to text.length, between two characters.
 *   - cursor.position      : the cursor;
 *   - selection.anchor     : the other end of the selection; equal to the cursor when nothing is selected;
 *   - selection.start, end : both ends in order.
 *
 * THE TEXT:
 *   - text (get/set): read or replace the whole text. Replacing it this way empties the undo history.
 *   - setText(text), clear()
 *   - insertText(text, position), deleteText(start, end), replaceText(start, end, text)
 *     These methods are for the program: they ignore readonly, and can be undone with undo().
 *
 * WHAT THE USER DOES (these respect readonly):
 *   - insertAtCursor(text), deleteAtCursor(forward, word)
 *   - copy(), cut(), paste(text): through the clipboard ControlText.clipboard
 *   - undo(), redo(), canUndo(), canRedo()
 *   - select(anchor, focus), selectAll(), getSelectedText()
 *   - moveColumn(n, extend, word), moveLine(n, extend), moveHome(extend, whole), moveEnd(extend, whole)
 *   - scrollBy(rows)
 *   - onChange(): to override; called after each change made by these methods (not by text = ...).
 *
 * FOR THE DISPATCHER (dispatcher.js), which reads them if they exist:
 *   - mouseCursor()    : the mouse cursor to show, 'text' over the text, even when read-only.
 *   - acceptsKey(keys) : true if the field uses the key; the host must then not use it as well.
 *
 * KEYBOARD: arrows, Home, End, Page Up/Down; with Shift to select, with Ctrl to go from word to word
 * or to the end of the text; Backspace and Delete (with Ctrl: a word); Enter, Tab, Escape;
 * Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z.
 * MOUSE: click, Shift+click, drag to select, double click (word), triple click (paragraph), wheel,
 * scroll bar.
 *
 * THE CLIPBOARD is internal to Control (ClipboardText): this file does not talk to the browser. An adapter
 * can replace it (ControlText.clipboard = ...) with an object that has the same methods read() and write(text).
 */

const UNDO_LIMIT = 200;          // number of states kept for undo
const MERGE_DELAY = 1000;        // ms: keystrokes closer than this are undone together
const MULTI_CLICK_DELAY = 400;   // ms between two clicks of a double or triple click
const MULTI_CLICK_DISTANCE = 4;  // px
const BLINK = 530;               // ms: half of the cursor's blinking period
const WHEEL_ROW = 100 / 3;       // one wheel notch (100) scrolls 3 lines
const AUTOSCROLL_DELAY = 50;     // ms between two lines when dragging outside the field
const SCROLLBAR_WIDTH = 4;
const SCROLLBAR_ZONE = 10;       // px, from the right edge of the background: the area where the bar is grabbed
const SCROLLBAR_MIN = 16;        // minimum height of the thumb

export class CursorText {
    #position = 0;
    #line = 0;
    #column = 0;
    #x = 0;
    #y = 0;
    #lastX = 0;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get position(){ return this.#position; }
    set position(value){ this.#position = value; }
    get line(){ return this.#line; }
    set line(value){ this.#line = value; }
    get column(){ return this.#column; }
    set column(value){ this.#column = value; }
    get x(){ return this.#x; }
    set x(value){ this.#x = value; }
    get y(){ return this.#y; }
    set y(value){ this.#y = value; }
    get lastX(){ return this.#lastX; }
    set lastX(value){ this.#lastX = value; }

    get color(){ return this.control.theme.text.cursor.color; }
    get lineWidth(){ return this.control.theme.text.cursor.lineWidth; }
}

/** The selection: from anchor to the cursor. Empty when both are equal. */
export class SelectionText {
    #anchor = 0;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get anchor(){ return this.#anchor; }
    set anchor(value){ this.#anchor = value; }
    get start(){ return Math.min(this.#anchor, this.control.cursor.position); }
    get end(){ return Math.max(this.#anchor, this.control.cursor.position); }
    get empty(){ return this.#anchor === this.control.cursor.position; }
}

/** The clipboard internal to Control, shared by all text fields. */
export class ClipboardText {
    #text = "";
    read(){ return this.#text; }
    write(text){ this.#text = text; }
}

export class ControlText extends Control {
    static #clipboard = new ClipboardText();
    static get clipboard(){ return ControlText.#clipboard; }
    static set clipboard(value){ ControlText.#clipboard = value; }

    #text = "";
    #known = "";            // the text as the editor left it; if it differs from #text, the program replaced it
    #rows = [{ start: 0, end: 0 }];   // the displayed lines: [start, end[ in #text, without the line break
    #lines = [""];          // the text of each displayed line
    #cursor = null;
    #selection = null;
    #modified = false;
    #scroll = 0;            // first displayed line
    #scrollX = 0;           // horizontal scrolling in pixels, when the lines are not wrapped
    #layoutKey = null;      // what the line layout depends on, besides the text
    #layoutText = null;     // the text of the last line layout
    #contentWidth = 0;      // width of the longest line, when the lines are not wrapped
    #rowEnd = false;        // the cursor is at the end of a wrapped line, and not at the start of the next one
    #reveal = false;        // bring the cursor into view at the next line layout
    #undo = [];
    #redo = [];
    #lastEdit = null;       // { kind, time, caret } of the last change, to group keystrokes
    #drag = null;           // a drag in progress: { mode: 'char' | 'word' | 'line' | 'scrollbar', ... }
    #click = { time: 0, x: 0, y: 0, count: 0 };
    #blink = 0;
    #autoScroll = 0;
    #wheel = 0;

    constructor() {
        super();
        this.valueKey = 'text';

        // Configuration
        this.multiline = true;
        this.wrap = true;
        this.readonly = false;
        this.maxLength = -1;
        this.placeholder = "";
        this.tabText = "    ";
        this.acceptsTab = true;
        this.tabStop = true;
        this.lineSpacing = 1.1;
        this.selectionColor = "#2979ff";
        this.selectionAlpha = 0.35;
        this.placeholderColor = "#888888";
        this.scrollbarColor = "#000000";
    }
    get text(){ return this.#text; }
    set text(value){ this.#text = value; }
    get lines(){ return this.#lines; }
    get rows(){ return this.#rows; }
    get cursor(){ return this.#cursor; }
    set cursor(value){ this.#cursor = value; }
    get selection(){ return this.#selection; }
    set selection(value){ this.#selection = value; }
    /** Asks for a new line layout at the next drawing, even if nothing changed. */
    invalidate(){ this.#modified = true; }

    get font(){ return this.theme.text.font; }
    get margin(){ return this.theme.text.margin; }
    get scroll(){ return this.#scroll; }
    set scroll(value){ this.#scroll = value; }
    get scrollX(){ return this.#scrollX; }
    set scrollX(value){ this.#scrollX = value; }

    tick(){
        super.tick();
        this.mouseDrag();
    }
    /** To override: called after each change of the text made by the editor. */
    onChange(){}

    // === MEASURES ===

    rectangleText(){
        const size = this.size;
        const border = this.border;
        return {
            x: this.absolute.x + border.left + this.margin.left,
            y: this.absolute.y + border.top + this.margin.top,
            width: size.width - border.left - border.right - this.margin.left - this.margin.right,
            height: size.height - border.top - border.bottom - this.margin.top - this.margin.bottom
        };
    }
    lineHeight(){ return Math.max(1, Math.round(this.font.size * this.lineSpacing)); }
    /** Number of whole lines visible. */
    maxLine(){ return Math.max(1, Math.floor(this.rectangleText().height / this.lineHeight())); }
    maxScroll(){ return Math.max(0, this.#rows.length - this.maxLine()); }
    /** Width of a text in the font of the field; 0 while the field has no surface. */
    textWidth(text){
        const paint = this.paint;
        if(paint === null || text.length === 0) return 0;
        const metrics = paint.measureText(text, this.font);
        return metrics ? metrics.width : 0;
    }
    /** Is the cursor in the visible phase of its blinking? */
    caretVisible(){ return (Date.now() - this.#blink) % (2 * BLINK) < BLINK; }
    /**
     * The scroll bar, in control coordinates, or null if the whole text is visible:
     * { x, y, width, height } for the track, thumbY and thumbHeight for the thumb.
     */
    scrollbarRectangle(){
        const rows = this.#rows.length;
        const visible = this.maxLine();
        if(rows <= visible) return null;
        const size = this.size;
        const border = this.border;
        const height = size.height - border.top - border.bottom - 4;
        if(height <= 0) return null;
        const thumbHeight = Math.min(height, Math.max(SCROLLBAR_MIN, Math.round(height * visible / rows)));
        const y = border.top + 2;
        return {
            x: size.width - border.right - SCROLLBAR_WIDTH - 2, y, width: SCROLLBAR_WIDTH, height,
            thumbY: y + (height - thumbHeight) * this.#scroll / this.maxScroll(), thumbHeight
        };
    }

    // === LINE LAYOUT ===

    /**
     * Updates the displayed lines, the scrolling and the cursor position.
     * The lines are only computed again if the text, the width, the font or a setting changed.
     */
    layout(){
        this.#sync();
        const paint = this.paint;
        const font = this.font;
        const width = this.rectangleText().width;
        const key = `${paint !== null}|${width}|${font.style}|${font.size}|${font.family}|${this.multiline}|${this.wrap}`;
        if(this.#modified || key !== this.#layoutKey || this.#text !== this.#layoutText){
            this.#buildRows(width);
            this.#layoutKey = key;
            this.#layoutText = this.#text;
            this.#modified = false;
        }
        this.#clampScroll();
        this.#locate();
        if(this.#reveal){
            this.#reveal = false;
            this.#revealCaret();
            this.#locate();
        }
    }
    /** The program replaced the text (text = ...): the history no longer holds, the cursor stays in the text. */
    #sync(){
        if(this.#text === this.#known) return;
        this.#known = this.#text;
        this.#undo.length = 0;
        this.#redo.length = 0;
        this.#lastEdit = null;
        const length = this.#text.length;
        if(this.#cursor.position > length) this.#cursor.position = length;
        if(this.#selection.anchor > length) this.#selection.anchor = length;
    }
    #wrapping(){ return this.multiline && this.wrap; }
    #buildRows(width){
        const text = this.#text;
        const rows = [];
        if(!this.multiline){
            rows.push({ start: 0, end: text.length });
        } else {
            const wrap = this.wrap && this.paint !== null && width > 0;
            let start = 0;
            while(true){
                let end = text.indexOf('\n', start);
                if(end === -1) end = text.length;
                if(wrap) this.#wrapParagraph(start, end, width, rows);
                else rows.push({ start, end });
                if(end === text.length) break;
                start = end + 1;
            }
        }
        this.#rows = rows;
        this.#lines = rows.map(row => text.slice(row.start, row.end));
        this.#contentWidth = 0;
        if(!this.#wrapping())
            for(const line of this.#lines)
                this.#contentWidth = Math.max(this.#contentWidth, this.textWidth(line));
    }
    /**
     * Wraps a paragraph [start, end[ into lines. Every character stays in a line: it is cut after
     * the spaces (which stay at the end of the line), and within a word only if it is wider than the field.
     */
    #wrapParagraph(start, end, maxWidth, rows){
        const text = this.#text;
        let rowStart = start;
        while(true){
            const rest = text.slice(rowStart, end);
            const fit = this.#fit(rest, maxWidth);
            if(fit >= rest.length){ rows.push({ start: rowStart, end }); return; }
            let cut = fit;
            while(cut < rest.length && rest[cut] === ' ') cut++;
            if(cut === fit){
                const space = rest.lastIndexOf(' ', fit - 1);
                if(space >= 0) cut = space + 1;
            }
            if(cut >= rest.length){ rows.push({ start: rowStart, end }); return; }
            rows.push({ start: rowStart, end: rowStart + cut });
            rowStart += cut;
        }
    }
    /** The largest number of characters from the start of text that fits in maxWidth; at least one. */
    #fit(text, maxWidth){
        let low = 1;
        let high = text.length;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(this.textWidth(text.slice(0, middle)) <= maxWidth) low = middle;
            else high = middle - 1;
        }
        // Do not cut a character encoded on two units (emoji).
        if(low < text.length && this.#isHigh(text.charCodeAt(low - 1))) low = low > 1 ? low - 1 : low + 1;
        return low;
    }
    #clampScroll(){
        const max = this.maxScroll();
        if(!(this.#scroll >= 0)) this.#scroll = 0;
        this.#scroll = Math.min(Math.round(this.#scroll), max);
        if(this.#wrapping()){ this.#scrollX = 0; return; }
        const maxX = Math.max(0, this.#contentWidth - this.rectangleText().width + 2);
        if(!(this.#scrollX >= 0)) this.#scrollX = 0;
        this.#scrollX = Math.min(this.#scrollX, maxX);
    }
    /** The displayed line that contains a position. */
    #rowOf(position){
        const rows = this.#rows;
        let low = 0;
        let high = rows.length - 1;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(rows[middle].start <= position) low = middle;
            else high = middle - 1;
        }
        // Between two wrapped lines, the same position is the end of one and the start of the other.
        if(this.#rowEnd && low > 0 && rows[low].start === position && rows[low - 1].end === position) low--;
        return low;
    }
    /** Computes the line, the column and the screen position of the cursor. */
    #locate(){
        const cursor = this.#cursor;
        const line = this.#rowOf(cursor.position);
        const row = this.#rows[line];
        cursor.line = line;
        cursor.column = cursor.position - row.start;
        cursor.x = this.textWidth(this.#text.slice(row.start, cursor.position)) - this.#scrollX;
        cursor.y = (line - this.#scroll) * this.lineHeight();
    }
    #revealCaret(){
        const cursor = this.#cursor;
        const visible = this.maxLine();
        if(cursor.line < this.#scroll) this.#scroll = cursor.line;
        else if(cursor.line >= this.#scroll + visible) this.#scroll = cursor.line - visible + 1;
        if(!this.#wrapping()){
            const width = this.rectangleText().width;
            const x = cursor.x + this.#scrollX;
            if(x < this.#scrollX) this.#scrollX = x;
            else if(x > this.#scrollX + width - 2) this.#scrollX = x - width + 2;
        }
        this.#clampScroll();
    }
    /** The position closest to x (in pixels from the start of the line) in a displayed line. */
    #positionInRow(line, x){
        const rows = this.#rows;
        const row = rows[line];
        const text = this.#lines[line];
        let low = 0;
        let high = text.length;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(this.textWidth(text.slice(0, middle)) <= x) low = middle;
            else high = middle - 1;
        }
        let position = row.start + low;
        if(low > 0 && this.#isHigh(text.charCodeAt(low - 1)) && low < text.length) position = this.#prev(position + 1);
        if(position < row.end){
            const next = this.#next(position);
            const before = this.textWidth(text.slice(0, position - row.start));
            const after = this.textWidth(text.slice(0, next - row.start));
            if(x - before > after - x) position = next;
        }
        const rowEnd = position === row.end && position > row.start && line + 1 < rows.length && rows[line + 1].start === row.end;
        return { position, rowEnd };
    }
    /**
     * The position under a point given from the corner of the text rectangle.
     * partial: the bottom line, partly visible, can be reached (a click); otherwise stop
     * at the last whole line (a drag, which would otherwise scroll the field on its own).
     */
    #hit(x, y, partial = true){
        let line = Math.floor(y / this.lineHeight());
        line = Math.max(0, Math.min(line, this.maxLine() - (partial ? 0 : 1))) + this.#scroll;
        line = Math.min(line, this.#rows.length - 1);
        return this.#positionInRow(line, x + this.#scrollX);
    }
    /** The position in the text under a point given from the corner of the text rectangle. */
    positionInside(insideX, insideY){
        this.layout();
        return this.#hit(insideX, insideY).position;
    }

    // === CHARACTERS AND WORDS ===

    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    #isLow(code){ return code >= 0xDC00 && code <= 0xDFFF; }
    /** The previous position, without stopping in the middle of a character encoded on two units. */
    #prev(position){
        const text = this.#text;
        if(position <= 0) return 0;
        position--;
        if(position > 0 && this.#isLow(text.charCodeAt(position)) && this.#isHigh(text.charCodeAt(position - 1))) position--;
        return position;
    }
    #next(position){
        const text = this.#text;
        if(position >= text.length) return text.length;
        position++;
        if(position < text.length && this.#isHigh(text.charCodeAt(position - 1)) && this.#isLow(text.charCodeAt(position))) position++;
        return position;
    }
    /** 0: space; 1: letter, digit or _; 2: punctuation; 3: line break. */
    #kind(character){
        if(character === '\n') return 3;
        if(/\s/.test(character)) return 0;
        if(/[\p{L}\p{N}_]/u.test(character)) return 1;
        return 2;
    }
    /** The start of the word on the left (Ctrl+Left). */
    #wordLeft(position){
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
    #wordRight(position){
        const text = this.#text;
        const length = text.length;
        if(position >= length) return length;
        const kind = this.#kind(text[position]);
        if(kind === 3) return position + 1;
        if(kind !== 0) while(position < length && this.#kind(text[position]) === kind) position++;
        while(position < length && this.#kind(text[position]) === 0) position++;
        return position;
    }
    /** The word (or the run of spaces, or of punctuation) touching a position: [start, end]. */
    #wordAt(position){
        const text = this.#text;
        let index = -1;
        if(position < text.length && text[position] !== '\n') index = position;
        else if(position > 0 && text[position - 1] !== '\n') index = position - 1;
        if(index === -1) return [position, position];
        const kind = this.#kind(text[index]);
        let start = index;
        let end = index + 1;
        while(start > 0 && this.#kind(text[start - 1]) === kind) start--;
        while(end < text.length && this.#kind(text[end]) === kind) end++;
        return [start, end];
    }
    /** The paragraph that contains a position, without its line break: [start, end]. */
    #paragraphAt(position){
        const text = this.#text;
        const start = position > 0 ? text.lastIndexOf('\n', position - 1) + 1 : 0;
        let end = text.indexOf('\n', position);
        if(end === -1) end = text.length;
        return [start, end];
    }
    #clamp(position){
        if(!Number.isFinite(position)) return 0;
        return Math.max(0, Math.min(Math.trunc(position), this.#text.length));
    }

    // === CURSOR AND SELECTION ===

    /**
     * Places the cursor. extend: keep the other end of the selection; rowEnd: at the end of a wrapped line;
     * keepX: keep the column aimed at by vertical moves; reveal: scroll to the cursor.
     */
    #moveTo(position, extend, rowEnd = false, keepX = false, reveal = true){
        this.#cursor.position = position;
        if(!extend) this.#selection.anchor = position;
        this.#rowEnd = rowEnd;
        if(reveal) this.#reveal = true;
        this.#blink = Date.now();
        this.#lastEdit = null;
        this.layout();
        if(!keepX) this.#cursor.lastX = this.#cursor.x + this.#scrollX;
    }
    /** Selects from anchor to focus; the cursor is at focus. */
    select(anchor, focus = anchor){
        this.#sync();
        this.#selection.anchor = this.#clamp(anchor);
        this.#moveTo(this.#clamp(focus), true);
    }
    /** Selects everything, without scrolling. */
    selectAll(){
        this.#sync();
        this.#selection.anchor = 0;
        this.#moveTo(this.#text.length, true, false, false, false);
    }
    getSelectedText(){
        this.#sync();
        return this.#text.slice(this.#selection.start, this.#selection.end);
    }
    /** Moves the cursor by n characters (or n words); extend: extending the selection. */
    moveColumn(n, extend = false, word = false){
        this.#sync();
        const selection = this.#selection;
        // Without Shift, an arrow first brings the cursor to the end of the selection.
        if(!extend && !word && !selection.empty){
            this.#moveTo(n < 0 ? selection.start : selection.end, false);
            return;
        }
        let position = this.#cursor.position;
        for(let i = Math.abs(n); i > 0; i--){
            if(n < 0) position = word ? this.#wordLeft(position) : this.#prev(position);
            else position = word ? this.#wordRight(position) : this.#next(position);
        }
        this.#moveTo(position, extend);
    }
    /** Moves the cursor by n displayed lines, keeping its column on the screen. */
    moveLine(n, extend = false){
        this.layout();
        const target = this.#cursor.line + n;
        if(target < 0){ this.#moveTo(0, extend, false, true); return; }
        if(target > this.#rows.length - 1){ this.#moveTo(this.#text.length, extend, false, true); return; }
        const hit = this.#positionInRow(target, this.#cursor.lastX);
        this.#moveTo(hit.position, extend, hit.rowEnd, true);
    }
    /** To the start of the displayed line; whole: to the start of the text. */
    moveHome(extend = false, whole = false){
        this.layout();
        this.#moveTo(whole ? 0 : this.#rows[this.#cursor.line].start, extend);
    }
    /** To the end of the displayed line; whole: to the end of the text. */
    moveEnd(extend = false, whole = false){
        this.layout();
        if(whole){ this.#moveTo(this.#text.length, extend); return; }
        const rows = this.#rows;
        const line = this.#cursor.line;
        const end = rows[line].end;
        const folded = end > rows[line].start && line + 1 < rows.length && rows[line + 1].start === end;
        this.#moveTo(end, extend, folded);
    }
    /** Scrolls by n lines. Returns true if the scrolling changed. */
    scrollBy(rows){
        this.layout();
        const before = this.#scroll;
        this.#scroll += rows;
        this.#clampScroll();
        this.#locate();
        return this.#scroll !== before;
    }

    // === CHANGES ===

    /**
     * The only way in for changes: replaces [start, end[ with insert.
     * kind names the gesture, to group keystrokes in the history. Returns true if the text changed.
     */
    #edit(start, end, insert, kind){
        this.#sync();
        const text = this.#text;
        start = this.#clamp(start);
        end = this.#clamp(end);
        if(start > end){ const swap = start; start = end; end = swap; }
        insert = String(insert);
        insert = this.multiline ? insert.replace(/\r\n?/g, '\n') : insert.replace(/[\r\n]+/g, ' ');
        if(this.maxLength > 0){
            const room = this.maxLength - (text.length - (end - start));
            if(insert.length > room) insert = insert.slice(0, Math.max(0, room));
        }
        if(text.slice(start, end) === insert) return false;

        this.#record(kind);
        this.#text = text.slice(0, start) + insert + text.slice(end);
        this.#known = this.#text;
        const caret = start + insert.length;
        this.#cursor.position = caret;
        this.#selection.anchor = caret;
        this.#rowEnd = false;
        this.#reveal = true;
        this.#blink = Date.now();
        this.#lastEdit = { kind, time: Date.now(), caret };
        this.layout();
        this.#cursor.lastX = this.#cursor.x + this.#scrollX;
        this.notify('change');
        return true;
    }
    #snapshot(){ return { text: this.#text, anchor: this.#selection.anchor, focus: this.#cursor.position }; }
    /** Keeps the state before a change, unless it continues the previous typing. */
    #record(kind){
        const last = this.#lastEdit;
        const merge = last !== null && last.kind === kind
            && (kind === 'type' || kind === 'backspace' || kind === 'delete')
            && this.#selection.empty && last.caret === this.#cursor.position
            && Date.now() - last.time < MERGE_DELAY;
        if(!merge){
            this.#undo.push(this.#snapshot());
            if(this.#undo.length > UNDO_LIMIT) this.#undo.shift();
        }
        this.#redo.length = 0;
    }
    #restore(state){
        this.#text = state.text;
        this.#known = state.text;
        this.#selection.anchor = state.anchor;
        this.#moveTo(state.focus, true);
        this.notify('change');
    }
    canUndo(){ this.#sync(); return this.#undo.length > 0; }
    canRedo(){ this.#sync(); return this.#redo.length > 0; }
    /** Undoes the last change. Returns true if something was undone. */
    undo(){
        if(this.readonly || !this.canUndo()) return false;
        this.#redo.push(this.#snapshot());
        this.#restore(this.#undo.pop());
        return true;
    }
    /** Redoes the last undone change. */
    redo(){
        if(this.readonly || !this.canRedo()) return false;
        this.#undo.push(this.#snapshot());
        this.#restore(this.#redo.pop());
        return true;
    }

    // For the program: readonly is ignored.
    setText(text){ return this.#edit(0, this.#text.length, text, 'set'); }
    writeState(){
        return { ...super.writeState(), multiline: this.multiline, wrap: this.wrap, readonly: this.readonly, maxLength: this.maxLength,
            placeholder: this.placeholder, tabText: this.tabText, acceptsTab: this.acceptsTab, lineSpacing: this.lineSpacing,
            selectionColor: this.selectionColor, selectionAlpha: this.selectionAlpha, placeholderColor: this.placeholderColor,
            scrollbarColor: this.scrollbarColor, text: this.text };
    }
    readState(state, create){
        const { text, ...rest } = state;
        super.readState(rest, create);
        if(text !== undefined){
            if(typeof text !== 'string') throw new TypeError('ControlText.readState: "text" must be a string');
            this.setText(text);
        }
    }
    clear(){ return this.#edit(0, this.#text.length, "", 'set'); }
    /** Inserts text at position; without a position: at the cursor, without touching the selection. */
    insertText(text, position = this.#cursor.position){ return this.#edit(position, position, text, 'insert'); }
    deleteText(start, end){ return this.#edit(start, end, "", 'remove'); }
    replaceText(start, end, text){ return this.#edit(start, end, text, 'replace'); }

    // What the user does: nothing when read-only.
    /** Inserts text at the cursor, in place of the selection if there is one. */
    insertAtCursor(text){
        if(this.readonly) return false;
        this.#sync();
        text = String(text);
        const kind = text !== '\n' && [...text].length === 1 ? 'type' : 'insert';
        return this.#edit(this.#selection.start, this.#selection.end, text, kind);
    }
    /** Deletes the selection, or otherwise a character (word: a word) before the cursor, or after it if forward. */
    deleteAtCursor(forward = false, word = false){
        if(this.readonly) return false;
        this.#sync();
        const selection = this.#selection;
        if(!selection.empty) return this.#edit(selection.start, selection.end, "", 'remove');
        const position = this.#cursor.position;
        if(forward){
            const end = word ? this.#wordRight(position) : this.#next(position);
            return this.#edit(position, end, "", word ? 'remove' : 'delete');
        }
        const start = word ? this.#wordLeft(position) : this.#prev(position);
        return this.#edit(start, position, "", word ? 'remove' : 'backspace');
    }
    /** Copies the selection to the clipboard. Returns the copied text ("": nothing to copy). */
    copy(){
        const text = this.getSelectedText();
        if(text !== "") ControlText.clipboard.write(text);
        return text;
    }
    /** Cuts the selection. Returns the cut text. */
    cut(){
        if(this.readonly) return "";
        const text = this.copy();
        if(text !== "") this.#edit(this.#selection.start, this.#selection.end, "", 'cut');
        return text;
    }
    /** Pastes text (by default: the clipboard) in place of the selection. */
    paste(text = ControlText.clipboard.read()){
        if(this.readonly) return false;
        this.#sync();
        return this.#edit(this.#selection.start, this.#selection.end, text, 'paste');
    }

    // === KEYBOARD ===

    /**
     * Does the field use this key? keys: { key, shift, ctrl, alt, meta }. The dispatcher asks it
     * so that the host does not do something else with it (Tab leaving the page, Space scrolling it).
     * It mirrors KeyboardText.keyDown: a shortcut added there must be added here.
     *   - Copy, cut and paste answer false: the host sends them through its clipboard.
     *   - Alt alone answers false: the host keeps its shortcuts, and the field does nothing with the key.
     *   - When read-only, only moves, Escape and Ctrl+A are used.
     */
    acceptsKey(keys){
        const key = keys.key;
        if(typeof key !== 'string' || key.length === 0) return false;
        const edits = !this.readonly;
        const moves = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];
        if((keys.ctrl || keys.meta) && !keys.alt){
            const letter = key.toLowerCase();
            if(letter === 'a') return true;
            if(letter === 'z' || letter === 'y' || key === 'Backspace' || key === 'Delete') return edits;
            return moves.includes(key) || key === 'Escape';
        }
        if(keys.alt && !keys.ctrl) return false;
        if(moves.includes(key) || key === 'Escape') return true;
        // Shift+Delete cuts: it is the clipboard.
        if(key === 'Delete') return edits && !keys.shift;
        if(key === 'Tab') return edits && this.acceptsTab;
        if(key === 'Backspace') return edits;
        if(key === 'Enter') return edits && this.multiline;
        return edits && [...key].length === 1;
    }

    // === MOUSE ===

    /** The mouse from the corner of the text rectangle. */
    #mouseText(){
        const inside = this.mouse.position();
        return {
            x: inside.x - this.border.left - this.margin.left,
            y: inside.y - this.border.top - this.margin.top
        };
    }
    /** Is the mouse in the area where the scroll bar is grabbed? inside: the mouse in the control. */
    #overScrollbar(inside){
        const bar = this.scrollbarRectangle();
        return bar !== null && inside.x >= this.size.width - this.border.right - SCROLLBAR_ZONE && inside.x <= this.size.width - this.border.right
            && inside.y >= bar.y && inside.y <= bar.y + bar.height;
    }
    /**
     * The mouse cursor to show: the text bar over the text, the arrow over the border, the margin
     * and the scroll bar. When read-only too: the text can be selected and copied.
     */
    mouseCursor(){
        if(this.form === null) return "default";
        this.layout();
        const inside = this.mouse.position();
        if(this.#overScrollbar(inside)) return "default";
        const point = this.#mouseText();
        const rect = this.rectangleText();
        return point.x >= 0 && point.y >= 0 && point.x <= rect.width && point.y <= rect.height ? "text" : "default";
    }
    /** Press of the left button: places the cursor, or grabs the scroll bar. */
    mouseDown(){
        this.layout();
        const mouse = this.desktop.mouse;
        const inside = this.mouse.position();
        const bar = this.scrollbarRectangle();
        if(this.#overScrollbar(inside)){
            const onThumb = inside.y >= bar.thumbY && inside.y <= bar.thumbY + bar.thumbHeight;
            this.#drag = { mode: 'scrollbar', grab: onThumb ? inside.y - bar.thumbY : bar.thumbHeight / 2 };
            this.mouseDrag();
            return;
        }

        const now = Date.now();
        const click = this.#click;
        const repeated = now - click.time < MULTI_CLICK_DELAY
            && Math.abs(mouse.x - click.x) < MULTI_CLICK_DISTANCE && Math.abs(mouse.y - click.y) < MULTI_CLICK_DISTANCE;
        click.count = repeated ? click.count % 3 + 1 : 1;
        click.time = now;
        click.x = mouse.x;
        click.y = mouse.y;

        const point = this.#mouseText();
        const hit = this.#hit(point.x, point.y);
        if(click.count === 1){
            this.#moveTo(hit.position, this.desktop.modifiers.shift, hit.rowEnd);
            this.#drag = { mode: 'char', start: this.#selection.anchor, end: this.#selection.anchor };
        } else {
            const range = click.count === 2 ? this.#wordAt(hit.position) : this.#paragraphAt(hit.position);
            this.#selection.anchor = range[0];
            this.#moveTo(range[1], true);
            this.#drag = { mode: click.count === 2 ? 'word' : 'line', start: range[0], end: range[1] };
        }
    }
    mouseUp(){
        this.#drag = null;
    }
    /**
     * Follows a drag in progress: extends the selection, by character, word or paragraph depending on the
     * initial click, or moves the scroll bar. Called on every move and on every frame, to
     * go on outside the field; the drag stops as soon as the left button is no longer held.
     */
    mouseDrag(){
        const drag = this.#drag;
        if(drag === null) return;
        if(this.desktop === null || !this.desktop.mouse.left){ this.#drag = null; return; }
        this.layout();

        if(drag.mode === 'scrollbar'){
            const bar = this.scrollbarRectangle();
            if(bar === null){ this.#drag = null; return; }
            const span = bar.height - bar.thumbHeight;
            this.#scroll = span > 0 ? (this.mouse.position().y - drag.grab - bar.y) / span * this.maxScroll() : 0;
            this.#clampScroll();
            this.#locate();
            return;
        }

        const point = this.#mouseText();
        // Above or below the text: the field scrolls, one line at a time.
        if(point.y < 0 || point.y > this.rectangleText().height){
            const now = Date.now();
            if(now - this.#autoScroll >= AUTOSCROLL_DELAY){
                this.#autoScroll = now;
                this.#scroll += point.y < 0 ? -1 : 1;
                this.#clampScroll();
            }
        }
        const hit = this.#hit(point.x, point.y, false);
        let anchor = drag.start;
        let focus = hit.position;
        let rowEnd = hit.rowEnd;
        if(drag.mode !== 'char'){
            const range = drag.mode === 'word' ? this.#wordAt(hit.position) : this.#paragraphAt(hit.position);
            if(hit.position < drag.start){ anchor = drag.end; focus = range[0]; }
            else { anchor = drag.start; focus = Math.max(range[1], drag.end); }
            rowEnd = false;
        }
        if(focus === this.#cursor.position && anchor === this.#selection.anchor){ this.#locate(); return; }
        this.#selection.anchor = anchor;
        this.#moveTo(focus, true, rowEnd);
    }
    /** The wheel: scrolls. Returns true if the field used it (otherwise the page scrolls). */
    wheelScroll(deltaY){
        this.layout();
        const max = this.maxScroll();
        if(deltaY === 0) return false;
        // At the end (or with nothing to scroll): the wheel is not taken.
        if((deltaY < 0 && this.#scroll <= 0) || (deltaY > 0 && this.#scroll >= max)){ this.#wheel = 0; return false; }
        this.#wheel += deltaY;
        const rows = Math.trunc(this.#wheel / WHEEL_ROW);
        this.#wheel -= rows * WHEEL_ROW;
        this.#scroll += rows;
        this.#clampScroll();
        this.#locate();
        return true;
    }
}

// ================================================
// CLASS DRAWTEXT - Drawing
// ================================================

export class DrawText extends Draw {
    /** Draws the background and the children, then the text: selection, visible lines, cursor, scroll bar. */
    draw() {
        super.draw();
        const control = this.control;
        const paint = control.paint;
        if (!paint) return;
        control.layout();
        const rect = control.rectangleText();
        const font = control.font;
        const lineHeight = control.lineHeight();
        const lines = control.lines;
        const scroll = control.scroll;
        const baseline = Math.round(lineHeight / 2 + font.size * 0.35);
        // One line more than the whole lines: the bottom one may be partly visible.
        const count = Math.min(lines.length - scroll, control.maxLine() + 1);

        // The text never leaves its rectangle (slightly enlarged, for the cursor at the edge of the field and the accents).
        paint.clipRectangle(rect.x - 1, rect.y - 2, rect.width + 2, rect.height + 4, () => {
            if(control.text.length === 0 && control.placeholder !== "")
                paint.drawText(rect.x, rect.y + baseline, control.placeholder, { family: font.family, size: font.size, style: font.style, color: control.placeholderColor });
            this.drawSelection(rect, lineHeight, count);
            for(let i = 0; i < count; i++)
                paint.drawText(rect.x - control.scrollX, rect.y + i * lineHeight + baseline, lines[i + scroll], font);
            this.drawCursor(rect, lineHeight);
        });
        this.drawScrollbar();
    }
    /** The background of the selected characters, line by line; paler when the field does not have the focus. */
    drawSelection(rect, lineHeight, count){
        const control = this.control;
        const selection = control.selection;
        if(selection.empty) return;
        const paint = control.paint;
        const text = control.text;
        const rows = control.rows;
        const scroll = control.scroll;
        const alpha = control === this.control.desktop.focus ? control.selectionAlpha : control.selectionAlpha / 2;
        paint.withAlpha(alpha, () => {
            for(let i = 0; i < count; i++){
                const row = rows[i + scroll];
                if(selection.start > row.end || selection.end < row.start) continue;
                const from = Math.max(selection.start, row.start);
                const to = Math.min(selection.end, row.end);
                const left = control.textWidth(text.slice(row.start, from));
                let right = control.textWidth(text.slice(row.start, to));
                // The selected line break shows as a small block at the end of the line.
                if(selection.end > row.end && text[row.end] === '\n') right += Math.round(control.font.size * 0.4);
                if(right > left)
                    paint.fillRectangle(rect.x + left - control.scrollX, rect.y + i * lineHeight, right - left, lineHeight, control.selectionColor);
            }
        });
    }
    /** The blinking cursor: only if the field has the focus and can be changed. */
    drawCursor(rect, lineHeight){
        const control = this.control;
        if (control.readonly) return;
        if (control !== this.control.desktop.focus) return;
        if (!control.caretVisible()) return;

        const paint = control.paint;
        const cursor = control.cursor;
        const x = Math.round(rect.x + cursor.x) + 0.5;
        paint.drawLine(
            x, rect.y + cursor.y + 1,
            x, rect.y + cursor.y + lineHeight - 1,
            cursor.color,
            cursor.lineWidth
        );
    }
    /** The thumb of the scroll bar, when the whole text does not fit. */
    drawScrollbar(){
        const control = this.control;
        const bar = control.scrollbarRectangle();
        if(bar === null) return;
        const paint = control.paint;
        paint.withAlpha(0.35, () => {
            paint.fillRectangle(control.absolute.x + bar.x, control.absolute.y + bar.thumbY, bar.width, bar.thumbHeight, control.scrollbarColor);
        });
    }
}

// ================================================
// CLASS MOUSETEXT - Mouse handling
// ================================================

export class MouseText extends Mouse {
    /** Places the cursor (Shift: extends the selection); double click: the word; triple click: the paragraph. */
    leftDown() {
        super.leftDown();
        this.control.mouseDown();
    }
    leftUp() {
        super.leftUp();
        this.control.mouseUp();
    }
    /** During a drag, extends the selection up to the mouse. */
    hover() {
        super.hover();
        this.control.mouseDrag();
    }
    wheel(deltaX, deltaY){
        return this.control.wheelScroll(deltaY);
    }
}

// ================================================
// CLASS KEYBOARDTEXT - Keyboard handling
// ================================================

export class KeyboardText extends Keyboard {
    /** Shortcuts, moves, deletions, then typing. When read-only, only moves and copying work. */
    keyDown() {
        super.keyDown();
        const control = this.control;
        const modifiers = this.control.desktop.modifiers;
        const key = modifiers.key;
        if(typeof key !== 'string' || key.length === 0) return;

        const shift = modifiers.shift;
        // Ctrl+Alt is AltGr on a Windows keyboard: it types characters (@, €), it is not a shortcut.
        const command = (modifiers.ctrl || modifiers.meta) && !modifiers.alt;
        // Alt alone: the key is a shortcut of the host (Alt+Left: the previous page), not for the field.
        if(modifiers.alt && !modifiers.ctrl) return;

        if (command) {
            switch (key.toLowerCase()) {
                case 'a': control.selectAll(); return;
                case 'c': control.copy(); return;
                case 'insert': control.copy(); return;
                case 'x': control.cut(); return;
                case 'v': control.paste(); return;
                case 'z': if(shift) control.redo(); else control.undo(); return;
                case 'y': control.redo(); return;
            }
        }

        switch (key) {
            case 'ArrowLeft': control.moveColumn(-1, shift, command); return;
            case 'ArrowRight': control.moveColumn(1, shift, command); return;
            case 'ArrowUp': control.moveLine(-1, shift); return;
            case 'ArrowDown': control.moveLine(1, shift); return;
            case 'PageUp': control.moveLine(-control.maxLine(), shift); return;
            case 'PageDown': control.moveLine(control.maxLine(), shift); return;
            case 'Home': control.moveHome(shift, command); return;
            case 'End': control.moveEnd(shift, command); return;
            case 'Escape': control.select(control.cursor.position); return;
            case 'Backspace': control.deleteAtCursor(false, command); return;
            case 'Delete':
                if(shift && !command) control.cut();
                else control.deleteAtCursor(true, command);
                return;
            case 'Insert': if(shift) control.paste(); return;
            case 'Enter': if(control.multiline) control.insertAtCursor('\n'); return;
            case 'Tab': if(!command && !modifiers.alt && control.acceptsTab) control.insertAtCursor(control.tabText); return;
        }

        // A character: the key itself. Alt alone and shortcuts type nothing.
        const altGr = modifiers.ctrl && modifiers.alt;
        if(!command && (!modifiers.alt || altGr) && [...key].length === 1) control.insertAtCursor(key);
    }
}

export class ResizeText extends Resize {
    to(width, height){
        super.to(width, height);
        this.control.invalidate();
    }
}

export class ScaleText extends Scale {
    to(ratioWidth, ratioHeight){
        super.to(ratioWidth, ratioHeight);
        this.control.invalidate();
    }
}

export class FactoryText extends Factory{
    static type = 'text';
    create(x, y, width, height=width, top=10, right=top, bottom=top, left=right){
        const control = super.create(x, y, width, height, top, right, bottom, left);
        control.cursor = this.createCursor(control);
        control.selection = this.createSelection(control);
        return control;
    }
    createControl(){ return new ControlText(); }
    createCursor(control){ return new CursorText(control); }
    createSelection(control){ return new SelectionText(control); }
    createDraw(control){ return new DrawText(control); }
    createKeyboard(control){ return new KeyboardText(control); }
    createMouse(control){ return new MouseText(control); }
    createResize(control){ return new ResizeText(control); }
    createScale(control){ return new ScaleText(control); }
}
