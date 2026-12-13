import { Control } from '../../control.js';
import { ControlText } from '../controltext.js';
import { ParagraphStyle, MAX_INDENT } from './richstyle.js';
import { RichDocument, OBJECT } from './richdocument.js';
import { RichLayout } from './richlayout.js';

/**
 * ControlRichText: a rich text field (bold, colours, sizes, headings, lists, images).
 *
 * It does not extend ControlText: its text is not a plain string (see RichDocument), its lines
 * do not all have the same height (see RichLayout). It has the same gestures and method names.
 *
 * SETTINGS (public fields):
 *   - readonly (false)   : the user cannot change anything; they can select and copy.
 *   - placeholder ("")   : grey text shown when the document is empty.
 *   - tabText ("    ")   : what Tab inserts outside a list.
 *   - acceptsTab (true)  : when false, Tab goes to the next control, in a list too (a form to fill in).
 *   - lineSpacing (1.2)  : height of a line, as a multiple of the size of its largest font.
 *   - selectionColor, selectionAlpha, placeholderColor, scrollbarColor.
 *   The default font (family, size, colour) and the margins come from the theme (Theme.text). The bold
 *   of the theme is ignored: in a rich text, bold belongs to the document.
 *
 * POSITIONS: a number from 0 to text.length; an image counts as one character.
 *   position: the cursor; anchor: the other end of the selection; selectionStart, selectionEnd: in order.
 *
 * FOR THE PROGRAM (readonly is ignored):
 *   - text (read), setText(text), clear(), toJSON(), fromJSON(json), document (to be read only)
 *
 * WHAT THE USER DOES (these respect readonly, and can all be undone):
 *   - insertAtCursor(text), insertParagraph(), insertImage(url, width, height), deleteAtCursor(forward, word)
 *   - toggleBold(), toggleItalic(), toggleUnderline(), toggleStrike(), setColor(c), setSize(n), setFamily(f)
 *     Without a selection, they set the style of the next character typed.
 *   - setAlign('left' | 'center' | 'right'), setList('none' | 'bullet' | 'number'), setHeading(0 to 3), indent(), outdent()
 *   - copy(), cut(), paste(text), undo(), redo(), canUndo(), canRedo()
 *   - select(anchor, focus), selectAll(), getSelectedText(), currentStyle(), currentParagraphStyle()
 *   - moveColumn(n, extend, word), moveLine(n, extend), movePage(n, extend), moveHome(extend, whole), moveEnd(extend, whole)
 *   - onChange(): to override; called after each change.
 *
 * KEYBOARD: as for ControlText, plus Ctrl+B (bold), Ctrl+I (italic), Ctrl+U (underline); in a list,
 * Tab and Shift+Tab change the indent, Enter on an empty item leaves the list.
 *
 * CLIPBOARD: plain text goes through ControlText.clipboard, shared with the text fields. The
 * formatting and the images are kept aside, in Control: pasting the same text again brings them back.
 */

const UNDO_LIMIT = 200;
const MERGE_DELAY = 1000;        // ms: keystrokes closer than this are undone together
const MULTI_CLICK_DELAY = 400;
const MULTI_CLICK_DISTANCE = 4;
const BLINK = 530;
const AUTOSCROLL_DELAY = 50;
const AUTOSCROLL_STEP = 20;      // px per step when dragging outside the field
const SCROLLBAR_WIDTH = 4;
const SCROLLBAR_ZONE = 10;
const SCROLLBAR_MIN = 16;

export class ControlRichText extends Control {
    // The last piece copied with its formatting: { plain, fragment }, shared by all rich text fields.
    static #copied = null;

    #document = new RichDocument();
    #layout = null;
    #version = 0;           // grows with each change of the document
    #laidOut = -1;          // the version of the last layout
    #layoutKey = null;
    #surface = false;       // a surface was measuring the text at the last layout
    #position = 0;
    #anchor = 0;
    #rowEnd = false;        // the cursor is at the end of a wrapped line, and not at the start of the next one
    #lastX = 0;             // the column aimed at by vertical moves
    #typing = null;         // the style set for the next character, or null
    #scroll = 0;            // vertical scrolling, in pixels
    #reveal = false;
    #undo = [];
    #redo = [];
    #lastEdit = null;
    #drag = null;
    #click = { time: 0, x: 0, y: 0, count: 0 };
    #blink = 0;
    #autoScroll = 0;

    constructor(){
        super();
        this.readonly = false;
        this.placeholder = "";
        this.tabText = "    ";
        this.lineSpacing = 1.2;
        this.selectionColor = "#2979ff";
        this.selectionAlpha = 0.35;
        this.placeholderColor = "#888888";
        this.scrollbarColor = "#000000";
        this.acceptsTab = true;
        this.tabStop = true;
        this.#layout = new RichLayout((text, font) => this.#measure(text, font));
    }
    get document(){ return this.#document; }
    get layoutLines(){ return this.#layout.lines; }
    get text(){ return this.#document.text; }
    get position(){ return this.#position; }
    get anchor(){ return this.#anchor; }
    get selectionStart(){ return Math.min(this.#anchor, this.#position); }
    get selectionEnd(){ return Math.max(this.#anchor, this.#position); }
    get rowEnd(){ return this.#rowEnd; }
    get scroll(){ return this.#scroll; }
    set scroll(value){ this.#scroll = value; }
    get font(){ return this.theme.text.font; }
    get margin(){ return this.theme.text.margin; }

    tick(){
        super.tick();
        this.mouseDrag();
    }
    /** To override: called after each change of the document. */
    onChange(){}

    // === MEASURES AND LAYOUT ===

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
    #measure(text, font){
        const paint = this.paint;
        if(paint === null) return 0;
        const metrics = paint.measureText(text, font);
        return metrics ? metrics.width : 0;
    }
    maxScroll(){ return Math.max(0, this.#layout.height - this.rectangleText().height); }
    hasSelection(){ return this.#anchor !== this.#position; }
    caretVisible(){ return (Date.now() - this.#blink) % (2 * BLINK) < BLINK; }
    /** Where to draw the cursor, in the document: { line, x, top, height }. */
    caret(){
        this.layout();
        return this.#layout.caret(this.#position, this.#rowEnd);
    }
    /** The font of a character style in a paragraph (for drawing). */
    fontFor(style, paragraph){ return this.#layout.fontFor(style, paragraph); }
    /** The x coordinate of a position in a displayed line. */
    xOf(line, position){ return this.#layout.xOf(line, position); }
    /**
     * The scroll bar, in control coordinates, or null if the whole document is visible:
     * { x, y, width, height } for the track, thumbY and thumbHeight for the thumb.
     */
    scrollbarRectangle(){
        const max = this.maxScroll();
        if(max <= 0) return null;
        const size = this.size;
        const border = this.border;
        const height = size.height - border.top - border.bottom - 4;
        if(height <= 0) return null;
        const visible = this.rectangleText().height;
        const thumbHeight = Math.min(height, Math.max(SCROLLBAR_MIN, Math.round(height * visible / this.#layout.height)));
        const y = border.top + 2;
        return {
            x: size.width - border.right - SCROLLBAR_WIDTH - 2, y, width: SCROLLBAR_WIDTH, height,
            thumbY: y + (height - thumbHeight) * this.#scroll / max, thumbHeight
        };
    }
    /** Updates the layout if the document, the width, the font or the line spacing changed. */
    layout(){
        const font = this.font;
        const width = this.rectangleText().width;
        // Without a surface, every measured width is 0: they are not kept when the surface arrives.
        const surface = this.paint !== null;
        if(surface !== this.#surface){
            this.#layout.forget();
            this.#surface = surface;
        }
        const key = `${surface}|${width}|${font.family}|${font.size}|${font.color}|${this.lineSpacing}`;
        if(this.#laidOut !== this.#version || key !== this.#layoutKey){
            this.#layout.build(this.#document, width, font, this.lineSpacing);
            this.#laidOut = this.#version;
            this.#layoutKey = key;
        }
        this.#clampScroll();
        if(this.#reveal){
            this.#reveal = false;
            const caret = this.#layout.caret(this.#position, this.#rowEnd);
            const height = this.rectangleText().height;
            if(caret.top < this.#scroll) this.#scroll = caret.top;
            else if(caret.top + caret.height > this.#scroll + height) this.#scroll = caret.top + caret.height - height;
            this.#clampScroll();
        }
    }
    #clampScroll(){
        if(!(this.#scroll >= 0)) this.#scroll = 0;
        this.#scroll = Math.min(this.#scroll, this.maxScroll());
    }

    // === CURSOR AND SELECTION ===

    /**
     * Places the cursor. extend: keep the other end of the selection; rowEnd: at the end of a wrapped line;
     * keepX: keep the column aimed at; reveal: scroll to the cursor. The style set for the
     * next keystroke is forgotten: it only holds where it was set.
     */
    #moveTo(position, extend, rowEnd = false, keepX = false, reveal = true){
        this.#position = position;
        if(!extend) this.#anchor = position;
        this.#rowEnd = rowEnd;
        this.#typing = null;
        if(reveal) this.#reveal = true;
        this.#blink = Date.now();
        this.#lastEdit = null;
        this.layout();
        if(!keepX) this.#lastX = this.#layout.caret(this.#position, this.#rowEnd).x;
    }
    select(anchor, focus = anchor){
        this.#anchor = this.#document.clamp(anchor);
        this.#moveTo(this.#document.clamp(focus), true);
    }
    /** Selects everything, without scrolling. */
    selectAll(){
        this.#anchor = 0;
        this.#moveTo(this.#document.length, true, false, false, false);
    }
    /** The selected text, without formatting; each image counts as a space. */
    getSelectedText(){
        return this.#document.text.slice(this.selectionStart, this.selectionEnd).split(OBJECT).join(' ');
    }
    /** The style of the next character typed (or of the first character of the selection). */
    currentStyle(){
        if(this.#typing !== null) return this.#typing;
        if(this.hasSelection()) return this.#document.runAt(this.selectionStart).style;
        return this.#document.styleAt(this.#position);
    }
    /** The style of the paragraph of the cursor. */
    currentParagraphStyle(){
        return this.#document.paragraphs[this.#document.paragraphAt(this.#position)];
    }
    moveColumn(n, extend = false, word = false){
        const document = this.#document;
        if(!extend && !word && this.hasSelection()){
            this.#moveTo(n < 0 ? this.selectionStart : this.selectionEnd, false);
            return;
        }
        let position = this.#position;
        for(let i = Math.abs(n); i > 0; i--){
            if(n < 0) position = word ? document.wordLeft(position) : document.prev(position);
            else position = word ? document.wordRight(position) : document.next(position);
        }
        this.#moveTo(position, extend);
    }
    /** Moves the cursor by n displayed lines, keeping its column on the screen. */
    moveLine(n, extend = false){
        this.layout();
        const layout = this.#layout;
        const target = layout.lineOf(this.#position, this.#rowEnd) + n;
        if(target < 0){ this.#moveTo(0, extend, false, true); return; }
        if(target > layout.lines.length - 1){ this.#moveTo(this.#document.length, extend, false, true); return; }
        const hit = layout.positionInLine(target, this.#lastX);
        this.#moveTo(hit.position, extend, hit.rowEnd, true);
    }
    /** Moves the cursor by the height of the field, up (n < 0) or down. */
    movePage(n, extend = false){
        this.layout();
        const layout = this.#layout;
        const caret = layout.caret(this.#position, this.#rowEnd);
        const y = caret.top + caret.height / 2 + n * this.rectangleText().height;
        if(y < 0){ this.#moveTo(0, extend, false, true); return; }
        if(y >= layout.height){ this.#moveTo(this.#document.length, extend, false, true); return; }
        const hit = layout.positionInLine(layout.lineAtY(y), this.#lastX);
        this.#moveTo(hit.position, extend, hit.rowEnd, true);
    }
    moveHome(extend = false, whole = false){
        this.layout();
        const layout = this.#layout;
        this.#moveTo(whole ? 0 : layout.lines[layout.lineOf(this.#position, this.#rowEnd)].start, extend);
    }
    moveEnd(extend = false, whole = false){
        this.layout();
        if(whole){ this.#moveTo(this.#document.length, extend); return; }
        const lines = this.#layout.lines;
        const index = this.#layout.lineOf(this.#position, this.#rowEnd);
        const end = lines[index].end;
        const folded = end > lines[index].start && index + 1 < lines.length && lines[index + 1].start === end;
        this.#moveTo(end, extend, folded);
    }
    /** Scrolls by n pixels. Returns true if the scrolling changed. */
    scrollBy(pixels){
        this.layout();
        const before = this.#scroll;
        this.#scroll += pixels;
        this.#clampScroll();
        return this.#scroll !== before;
    }

    // === HISTORY ===

    #snapshot(){ return { document: this.#document.snapshot(), anchor: this.#anchor, position: this.#position }; }
    /** Keeps the state before a change, unless it continues the previous typing. */
    #record(kind){
        const last = this.#lastEdit;
        const merge = last !== null && last.kind === kind
            && (kind === 'type' || kind === 'backspace' || kind === 'delete')
            && !this.hasSelection() && last.caret === this.#position
            && Date.now() - last.time < MERGE_DELAY;
        if(!merge){
            this.#undo.push(this.#snapshot());
            if(this.#undo.length > UNDO_LIMIT) this.#undo.shift();
        }
        this.#redo.length = 0;
    }
    /**
     * The only way in for changes: keeps the state before, runs action (which changes the
     * document and returns the new cursor position, or null to keep the selection), then tells.
     * typing: the style to keep for the next keystroke.
     */
    #change(kind, action, typing = null){
        this.#record(kind);
        const caret = action();
        this.#version++;
        if(caret !== null){
            this.#position = caret;
            this.#anchor = caret;
        } else {
            this.#position = this.#document.clamp(this.#position);
            this.#anchor = this.#document.clamp(this.#anchor);
        }
        this.#rowEnd = false;
        this.#typing = typing;
        this.#reveal = true;
        this.#blink = Date.now();
        this.#lastEdit = { kind, time: Date.now(), caret: this.#position };
        this.layout();
        this.#lastX = this.#layout.caret(this.#position, this.#rowEnd).x;
        this.onChange();
        return true;
    }
    #restore(state){
        this.#document.restore(state.document);
        this.#version++;
        this.#anchor = state.anchor;
        this.#moveTo(state.position, true);
        this.onChange();
    }
    canUndo(){ return this.#undo.length > 0; }
    canRedo(){ return this.#redo.length > 0; }
    undo(){
        if(this.readonly || !this.canUndo()) return false;
        this.#redo.push(this.#snapshot());
        this.#restore(this.#undo.pop());
        return true;
    }
    redo(){
        if(this.readonly || !this.canRedo()) return false;
        this.#undo.push(this.#snapshot());
        this.#restore(this.#redo.pop());
        return true;
    }

    // === FOR THE PROGRAM ===

    /** Replaces the whole document with a plain text. Can be undone. */
    setText(text){
        return this.#change('set', () => {
            this.#document.splice(0, this.#document.length, this.#document.fragment(String(text).replace(/\r\n?/g, '\n').split(OBJECT).join('')));
            this.#document.setParagraphStyle(0, this.#document.paragraphCount - 1, () => ParagraphStyle.default);
            return this.#document.length;
        });
    }
    clear(){ return this.setText(""); }
    /** The document alone: its text, its styles, its images. The control itself, with its place and its settings: write(). */
    toJSON(){ return this.#document.toJSON(); }
    /** Written as a control (write, Controls.toJSON): its settings, and its document. */
    writeState(){
        return { ...super.writeState(), readonly: this.readonly, placeholder: this.placeholder, tabText: this.tabText, lineSpacing: this.lineSpacing,
            selectionColor: this.selectionColor, selectionAlpha: this.selectionAlpha, placeholderColor: this.placeholderColor,
            scrollbarColor: this.scrollbarColor, acceptsTab: this.acceptsTab, document: this.#document.toJSON() };
    }
    readState(state, create){
        const { document, ...rest } = state;
        super.readState(rest, create);
        if(document !== undefined) this.fromJSON(document);
    }
    /** Loads a document saved by toJSON. The history is emptied; an error leaves everything as before. */
    fromJSON(json){
        this.#document.fromJSON(json);
        this.#version++;
        this.#undo.length = 0;
        this.#redo.length = 0;
        this.#anchor = 0;
        this.#moveTo(0, false);
    }

    // === WHAT THE USER DOES: THE TEXT ===

    /** Replaces the selection with a fragment, and returns the position after it. */
    #replaceSelection(fragment){
        const start = this.selectionStart;
        this.#document.splice(start, this.selectionEnd, fragment);
        return start + fragment.text.length;
    }
    /** Inserts plain text at the cursor, in place of the selection, in the current style. */
    insertAtCursor(text){
        if(this.readonly) return false;
        text = String(text).replace(/\r\n?/g, '\n').split(OBJECT).join('');
        if(text === "" && !this.hasSelection()) return false;
        const document = this.#document;
        const style = this.currentStyle();
        const paragraph = document.paragraphs[document.paragraphAt(this.selectionStart)];
        const kind = text !== '\n' && [...text].length === 1 ? 'type' : 'insert';
        return this.#change(kind, () => this.#replaceSelection(document.fragment(text, style, paragraph)));
    }
    /**
     * Enter: starts a new paragraph. On an empty list item, leaves the list; at the end
     * of a heading, the next paragraph is normal text again.
     */
    insertParagraph(){
        if(this.readonly) return false;
        const document = this.#document;
        const index = document.paragraphAt(this.#position);
        const paragraph = document.paragraphs[index];
        if(!this.hasSelection() && paragraph.list !== 'none' && document.paragraphStart(index) === document.paragraphEnd(index))
            return this.#change('paragraph', () => { document.setParagraphStyle(index, index, style => style.with({ list: 'none' })); return null; });
        const style = this.currentStyle();
        const afterTitle = paragraph.heading > 0 && !this.hasSelection() && this.#position === document.paragraphEnd(index);
        return this.#change('paragraph', () => {
            const caret = this.#replaceSelection(document.fragment('\n', style, document.paragraphs[document.paragraphAt(this.selectionStart)]));
            if(afterTitle){
                const next = document.paragraphAt(caret);
                document.setParagraphStyle(next, next, current => current.with({ heading: 0 }));
            }
            return caret;
        }, style);
    }
    /** Inserts an image at the cursor, in place of the selection. */
    insertImage(url, width, height){
        if(this.readonly) return false;
        const image = RichDocument.image({ url, width, height });
        const style = this.currentStyle();
        return this.#change('image', () => this.#replaceSelection({ text: OBJECT, runs: [{ length: 1, style, image }], paragraphs: [] }));
    }
    /**
     * Deletes the selection, or otherwise a character (word: a word) before the cursor, or after it if forward.
     * Backspace at the start of a list item or of an indented paragraph first removes the list, then the indent.
     */
    deleteAtCursor(forward = false, word = false){
        if(this.readonly) return false;
        const document = this.#document;
        const empty = document.fragment("");
        if(this.hasSelection()) return this.#change('remove', () => this.#replaceSelection(empty));
        const position = this.#position;
        if(forward){
            const end = word ? document.wordRight(position) : document.next(position);
            if(end === position) return false;
            return this.#change(word ? 'remove' : 'delete', () => { document.splice(position, end, empty); return position; });
        }
        const index = document.paragraphAt(position);
        const paragraph = document.paragraphs[index];
        if(position === document.paragraphStart(index) && (paragraph.list !== 'none' || paragraph.indent > 0))
            return this.#change('paragraph', () => {
                document.setParagraphStyle(index, index, style => style.list !== 'none' ? style.with({ list: 'none' }) : style.with({ indent: style.indent - 1 }));
                return null;
            });
        const start = word ? document.wordLeft(position) : document.prev(position);
        if(start === position) return false;
        return this.#change(word ? 'remove' : 'backspace', () => { document.splice(start, position, empty); return start; });
    }

    // === WHAT THE USER DOES: THE FORMATTING ===

    /** Applies a style change to the selected characters; without a selection, to the next character typed. */
    #styleSelection(patch){
        if(this.readonly) return false;
        if(!this.hasSelection()){
            this.#typing = this.currentStyle().with(patch);
            this.#blink = Date.now();
            return true;
        }
        const start = this.selectionStart;
        const end = this.selectionEnd;
        return this.#change('style', () => { this.#document.setCharStyle(start, end, style => style.with(patch)); return null; });
    }
    /** Toggles an attribute: it is removed if the whole selection already has it, set otherwise. */
    #toggle(name){
        let value;
        if(this.hasSelection()) value = !this.#document.slice(this.selectionStart, this.selectionEnd).runs.every(run => run.style[name]);
        else value = !this.currentStyle()[name];
        return this.#styleSelection({ [name]: value });
    }
    toggleBold(){ return this.#toggle('bold'); }
    toggleItalic(){ return this.#toggle('italic'); }
    toggleUnderline(){ return this.#toggle('underline'); }
    toggleStrike(){ return this.#toggle('strike'); }
    /** color: a CSS colour, or null for the one of the theme. */
    setColor(color){ return this.#styleSelection({ color }); }
    /** size: in pixels, or null for the one of the theme. */
    setSize(size){ return this.#styleSelection({ size }); }
    /** family: a font family, or null for the one of the theme. */
    setFamily(family){ return this.#styleSelection({ family }); }

    /** Changes the style of the paragraphs the selection touches. */
    #styleParagraphs(change){
        if(this.readonly) return false;
        const document = this.#document;
        const first = document.paragraphAt(this.selectionStart);
        const last = document.paragraphAt(this.selectionEnd);
        let changed = false;
        for(let i = first; i <= last; i++) if(change(document.paragraphs[i]) !== document.paragraphs[i]) changed = true;
        if(!changed) return false;
        return this.#change('paragraph', () => { document.setParagraphStyle(first, last, change); return null; });
    }
    setAlign(align){ return this.#styleParagraphs(style => style.with({ align })); }
    /** Turns the paragraphs into a list; asking for the same list again removes it. */
    setList(list){
        const same = this.currentParagraphStyle().list === list;
        return this.#styleParagraphs(style => style.with({ list: same ? 'none' : list }));
    }
    setHeading(heading){ return this.#styleParagraphs(style => style.with({ heading })); }
    indent(){ return this.#styleParagraphs(style => style.indent < MAX_INDENT ? style.with({ indent: style.indent + 1 }) : style); }
    outdent(){ return this.#styleParagraphs(style => style.indent > 0 ? style.with({ indent: style.indent - 1 }) : style); }

    // === CLIPBOARD ===

    /** Copies the selection: the plain text to the clipboard, the formatting aside. Returns the copied text. */
    copy(){
        const text = this.getSelectedText();
        if(text === "") return "";
        ControlRichText.#copied = { plain: text, fragment: this.#document.slice(this.selectionStart, this.selectionEnd) };
        ControlText.clipboard.write(text);
        return text;
    }
    cut(){
        if(this.readonly) return "";
        const text = this.copy();
        if(text !== "") this.#change('cut', () => this.#replaceSelection(this.#document.fragment("")));
        return text;
    }
    /**
     * Pastes text (by default: the clipboard) in place of the selection. If it is the text of the
     * last copy made in a rich text field, it is pasted with its formatting and its images.
     */
    paste(text = ControlText.clipboard.read()){
        if(this.readonly) return false;
        text = String(text).replace(/\r\n?/g, '\n');
        const copied = ControlRichText.#copied;
        if(copied !== null && copied.plain === text) return this.#change('paste', () => this.#replaceSelection(copied.fragment));
        text = text.split(OBJECT).join('');
        if(text === "") return false;
        const document = this.#document;
        const style = this.currentStyle();
        const paragraph = document.paragraphs[document.paragraphAt(this.selectionStart)];
        return this.#change('paste', () => this.#replaceSelection(document.fragment(text, style, paragraph)));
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
    #overScrollbar(inside){
        const bar = this.scrollbarRectangle();
        return bar !== null && inside.x >= this.size.width - this.border.right - SCROLLBAR_ZONE && inside.x <= this.size.width - this.border.right
            && inside.y >= bar.y && inside.y <= bar.y + bar.height;
    }
    /** The mouse cursor to show: the text bar over the text, the arrow elsewhere. */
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
        if(this.#overScrollbar(inside)){
            const bar = this.scrollbarRectangle();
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
        const hit = this.#layout.hit(point.x, point.y + this.#scroll);
        if(click.count === 1){
            this.#moveTo(hit.position, this.desktop.modifiers.shift, hit.rowEnd);
            this.#drag = { mode: 'char', start: this.#anchor, end: this.#anchor };
        } else {
            const range = click.count === 2 ? this.#document.wordAt(hit.position) : this.#document.paragraphRange(hit.position);
            this.#anchor = range[0];
            this.#moveTo(range[1], true);
            this.#drag = { mode: click.count === 2 ? 'word' : 'line', start: range[0], end: range[1] };
        }
    }
    mouseUp(){
        this.#drag = null;
    }
    /**
     * Follows a drag in progress: extends the selection (by character, word or paragraph depending on the
     * initial click) or moves the scroll bar. Called on every move and on every frame; the
     * drag stops as soon as the left button is no longer held.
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
            return;
        }

        const point = this.#mouseText();
        const height = this.rectangleText().height;
        // Above or below the text: the field scrolls, one step at a time.
        if(point.y < 0 || point.y > height){
            const now = Date.now();
            if(now - this.#autoScroll >= AUTOSCROLL_DELAY){
                this.#autoScroll = now;
                this.#scroll += point.y < 0 ? -AUTOSCROLL_STEP : AUTOSCROLL_STEP;
                this.#clampScroll();
            }
        }
        // Outside the field, the first or the last visible line is aimed at: the scrolling above does the rest.
        const y = Math.max(0, Math.min(point.y, height - 1)) + this.#scroll;
        const hit = this.#layout.hit(point.x, y);
        let anchor = drag.start;
        let focus = hit.position;
        let rowEnd = hit.rowEnd;
        if(drag.mode !== 'char'){
            const range = drag.mode === 'word' ? this.#document.wordAt(hit.position) : this.#document.paragraphRange(hit.position);
            if(hit.position < drag.start){ anchor = drag.end; focus = range[0]; }
            else { anchor = drag.start; focus = Math.max(range[1], drag.end); }
            rowEnd = false;
        }
        if(focus === this.#position && anchor === this.#anchor) return;
        this.#anchor = anchor;
        this.#moveTo(focus, true, rowEnd, false, false);
    }
    /** The wheel: scrolls. Returns true if the field used it (otherwise the page scrolls). */
    wheelScroll(deltaY){
        if(deltaY === 0) return false;
        return this.scrollBy(deltaY);
    }

    // === KEYBOARD ===

    /**
     * Does the field use this key? The host adapter uses it to cancel what the
     * browser would do with it (Tab, Space that scrolls, Ctrl+U…). keys: { key, shift, ctrl, alt, meta }.
     * Copy, cut and paste are not cancelled: the host sends them through its clipboard.
     * It mirrors KeyboardRichText.keyDown: a shortcut added there must be added here.
     * When read-only, only moves, Escape and Ctrl+A are used.
     */
    acceptsKey(keys){
        const key = keys.key;
        if(typeof key !== 'string' || key.length === 0) return false;
        const edits = !this.readonly;
        const moves = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];
        if((keys.ctrl || keys.meta) && !keys.alt){
            const letter = key.toLowerCase();
            if(letter === 'a') return true;
            if(['z', 'y', 'b', 'i', 'u'].includes(letter) || key === 'Backspace' || key === 'Delete') return edits;
            return moves.includes(key) || key === 'Escape';
        }
        if(keys.alt && !keys.ctrl) return false;
        if(moves.includes(key) || key === 'Escape') return true;
        // Shift+Delete cuts: it is the clipboard.
        if(key === 'Delete') return edits && !keys.shift;
        if(key === 'Tab') return edits && this.acceptsTab;
        if(key === 'Backspace' || key === 'Enter') return edits;
        return edits && [...key].length === 1;
    }
}
