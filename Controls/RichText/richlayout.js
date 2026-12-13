import { OBJECT } from './richdocument.js';

export const INDENT_WIDTH = 24;      // px per indent level
export const MARKER_WIDTH = 24;      // px kept for the bullet or the number of a list
const HEADING_SCALE = [1, 2, 1.5, 1.17];
const MIN_WIDTH = 20;                // minimum width of a line, even deeply indented
const CACHE_LIMIT = 5000;

/**
 * The layout of a RichDocument: its displayed lines, with their position and their size.
 *
 * It draws nothing and knows no surface: it is given a function measure(text, font)
 * that returns a width in pixels. font is { family, size, style, color }, as in the theme.
 *
 * A LINE:
 *   { paragraph, first, start, end, top, height, ascent, x, width, segments, marker }
 *   - [start, end[ in the text, without the '\n'; two wrapped lines touch (end of one = start of the other);
 *   - top, height: in pixels from the top of the document; ascent: from top to the baseline;
 *   - x: the start of the text (after indent and alignment); width: the width of the text, trailing spaces included;
 *   - marker: the bullet or the number, on the first line of a list item, otherwise null.
 * A SEGMENT: a piece of a line in a single font, or an image:
 *   { start, end, text, font, style, image, x, width, height }
 */
export class RichLayout {
    #measure;
    #lines = [];
    #height = 0;
    #widths = new Map();     // the widths already measured
    #fonts = new Map();      // the fonts already resolved
    #base = null;
    #spacing = 1.2;

    constructor(measure){
        this.#measure = measure;
    }
    get lines(){ return this.#lines; }
    /** The total height of the laid out document. */
    get height(){ return this.#height; }
    /** Forgets the widths already measured: what measures the text has changed. */
    forget(){ this.#widths.clear(); }

    /**
     * Lays out the document in a width. base: the default font { family, size, color };
     * spacing: the height of a line as a multiple of the size of its largest font.
     */
    build(document, width, base, spacing){
        if(this.#base === null || this.#base.family !== base.family || this.#base.size !== base.size || this.#base.color !== base.color) this.#fonts.clear();
        this.#base = { family: base.family, size: base.size, color: base.color };
        this.#spacing = spacing;
        if(this.#widths.size > CACHE_LIMIT) this.#widths.clear();

        const lines = [];
        const counters = [];     // the current number for each indent level
        let top = 0;
        for(let index = 0; index < document.paragraphCount; index++){
            const style = document.paragraphs[index];
            const marker = this.#marker(style, counters);
            const left = style.indent * INDENT_WIDTH + (style.list !== 'none' ? MARKER_WIDTH : 0);
            const room = Math.max(MIN_WIDTH, width - left);
            const rows = this.#breakParagraph(document, index, room);
            for(let i = 0; i < rows.length; i++){
                const line = this.#finishLine(document, index, rows[i], room);
                line.first = i === 0;
                line.marker = i === 0 ? marker : null;
                line.top = top;
                const free = Math.max(0, room - line.visible);
                line.x = left + (style.align === 'center' ? free / 2 : style.align === 'right' ? free : 0);
                let x = line.x;
                for(const segment of line.segments){ segment.x = x; x += segment.width; }
                top += line.height;
                lines.push(line);
            }
        }
        this.#lines = lines;
        this.#height = top;
    }

    // === POSITIONS ===

    /** The line that contains a position. rowEnd: between two wrapped lines, take the end of the first one. */
    lineOf(position, rowEnd = false){
        const lines = this.#lines;
        let low = 0;
        let high = lines.length - 1;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(lines[middle].start <= position) low = middle;
            else high = middle - 1;
        }
        if(rowEnd && low > 0 && lines[low].start === position && lines[low - 1].end === position) low--;
        return low;
    }
    /** The x coordinate of a position in a line. */
    xOf(index, position){
        const line = this.#lines[index];
        let x = line.x;
        for(const segment of line.segments){
            if(position <= segment.start) return segment.x;
            if(position < segment.end) return segment.x + this.width(segment.text.slice(0, position - segment.start), segment.font);
            x = segment.x + segment.width;
        }
        return x;
    }
    /** Where to draw the cursor: { line, x, top, height }. */
    caret(position, rowEnd = false){
        const index = this.lineOf(position, rowEnd);
        const line = this.#lines[index];
        return { line: index, x: this.xOf(index, position), top: line.top, height: line.height };
    }
    /** The line at a height y; above: the first one, below: the last one. */
    lineAtY(y){
        const lines = this.#lines;
        let low = 0;
        let high = lines.length - 1;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(lines[middle].top <= y) low = middle;
            else high = middle - 1;
        }
        return low;
    }
    /** The position closest to an x coordinate in a line: { position, rowEnd }. */
    positionInLine(index, x){
        const lines = this.#lines;
        const line = lines[index];
        let position = line.start;
        for(const segment of line.segments){
            if(x < segment.x) break;
            if(segment.image !== null){
                position = x - segment.x > segment.width / 2 ? segment.end : segment.start;
                if(x < segment.x + segment.width) break;
                continue;
            }
            if(x >= segment.x + segment.width){ position = segment.end; continue; }
            // In this segment: the largest number of characters whose width does not exceed x, then the closest of the two.
            const text = segment.text;
            const inside = x - segment.x;
            let low = 0;
            let high = text.length;
            while(low < high){
                const middle = (low + high + 1) >> 1;
                if(this.width(text.slice(0, middle), segment.font) <= inside) low = middle;
                else high = middle - 1;
            }
            if(low > 0 && low < text.length && this.#isHigh(text.charCodeAt(low - 1))) low--;
            if(low < text.length){
                const next = low + (this.#isHigh(text.charCodeAt(low)) && low + 1 < text.length ? 2 : 1);
                const before = this.width(text.slice(0, low), segment.font);
                const after = this.width(text.slice(0, next), segment.font);
                if(inside - before > after - inside) low = next;
            }
            position = segment.start + low;
            break;
        }
        const rowEnd = position === line.end && position > line.start && index + 1 < lines.length && lines[index + 1].start === line.end;
        return { position, rowEnd };
    }
    /** The position under a point (x, y) of the document. */
    hit(x, y){
        return this.positionInLine(this.lineAtY(y), x);
    }

    // === FONTS AND MEASURES ===

    /** The font of a character: its style, the heading level of its paragraph, and the default font. */
    fontFor(style, paragraph){
        const key = style.key + '|' + paragraph.heading;
        let font = this.#fonts.get(key);
        if(font === undefined){
            const base = this.#base;
            const heading = paragraph.heading;
            const size = Math.round((style.size !== null ? style.size : base.size) * HEADING_SCALE[heading] * 100) / 100;
            const weight = [];
            if(style.italic) weight.push('italic');
            if(style.bold || heading > 0) weight.push('bold');
            font = {
                family: style.family !== null ? style.family : base.family,
                size,
                style: weight.length > 0 ? weight.join(' ') : 'normal',
                color: style.color !== null ? style.color : base.color
            };
            font.key = `${font.style} ${font.size}px ${font.family}`;
            this.#fonts.set(key, font);
        }
        return font;
    }
    /** The width of a text in a font; each pair (font, text) is only measured once. */
    width(text, font){
        if(text.length === 0) return 0;
        const key = font.key + '|' + text;
        let width = this.#widths.get(key);
        if(width === undefined){
            width = this.#measure(text, font);
            this.#widths.set(key, width);
        }
        return width;
    }
    /** The height of a line in this font, and the part above the baseline. */
    metrics(font){
        const height = Math.max(1, Math.round(font.size * this.#spacing));
        const ascent = Math.round(height / 2 + font.size * 0.35);
        return { height, ascent, descent: height - ascent };
    }

    // === INTERNAL ===

    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    /** The bullet or the number of a paragraph, keeping the count for each indent level. */
    #marker(style, counters){
        if(style.list === 'number'){
            counters.length = style.indent + 1;
            counters[style.indent] = (counters[style.indent] === undefined ? 0 : counters[style.indent]) + 1;
            return counters[style.indent] + '.';
        }
        counters.length = Math.min(counters.length, style.indent);
        return style.list === 'bullet' ? '•' : null;
    }
    /**
     * Splits a paragraph into "atoms": a word with the spaces that follow it, or an image, in a
     * single font. glue: no possible break before this atom (it continues the previous word).
     */
    #atoms(document, index){
        const start = document.paragraphStart(index);
        const end = document.paragraphEnd(index);
        const paragraph = document.paragraphs[index];
        const text = document.text;
        const atoms = [];
        let position = 0;
        let previousEndsWord = false;     // the previous atom ends with a letter: the next one may continue it
        for(const run of document.runs){
            const runStart = position;
            const runEnd = position + run.length;
            position = runEnd;
            if(runEnd <= start) continue;
            if(runStart >= end) break;
            const from = Math.max(runStart, start);
            const to = Math.min(runEnd, end);
            if(run.image !== null){
                atoms.push({ start: from, end: to, text: OBJECT, font: this.fontFor(run.style, paragraph), style: run.style, image: run.image, glue: false, spaces: 0 });
                previousEndsWord = false;
                continue;
            }
            const font = this.fontFor(run.style, paragraph);
            const piece = text.slice(from, to);
            const words = piece.match(/[^ ]* +|[^ ]+/g);
            if(words === null) continue;
            let offset = from;
            for(const word of words){
                const letters = word.trimEnd().length;
                atoms.push({ start: offset, end: offset + word.length, text: word, font, style: run.style, image: null,
                    glue: previousEndsWord && letters > 0, spaces: word.length - letters });
                previousEndsWord = letters === word.length;
                offset += word.length;
            }
        }
        return atoms;
    }
    /** The width of an atom; visible: without its trailing spaces. An image that is too wide is reduced to the room available. */
    #atomWidth(atom, room, visible = false){
        if(atom.image !== null) return Math.min(atom.image.width, room);
        return this.width(visible && atom.spaces > 0 ? atom.text.slice(0, atom.text.length - atom.spaces) : atom.text, atom.font);
    }
    /** Wraps a paragraph: returns, for each line, the list of its atoms. */
    #breakParagraph(document, index, room){
        const atoms = this.#atoms(document, index);
        const rows = [[]];
        let used = 0;
        const add = atom => { rows[rows.length - 1].push(atom); used += this.#atomWidth(atom, room); };
        const newRow = () => { rows.push([]); used = 0; };

        for(let i = 0; i < atoms.length; ){
            // A unit: an atom and those glued to it (a word written in several styles).
            let last = i;
            while(last + 1 < atoms.length && atoms[last + 1].glue) last++;
            let unit = 0;
            for(let j = i; j <= last; j++) unit += this.#atomWidth(atoms[j], room, j === last);

            if(rows[rows.length - 1].length > 0 && used + unit > room) newRow();
            if(unit <= room){
                for(let j = i; j <= last; j++) add(atoms[j]);
            } else {
                // Wider than the line on its own: it is cut at a character.
                for(let j = i; j <= last; j++){
                    let rest = atoms[j];
                    while(rest !== null){
                        const space = room - used;
                        if(this.#atomWidth(rest, room, true) <= space){ add(rest); rest = null; continue; }
                        let count = this.#fit(rest.text, rest.font, space);
                        if(count === 0){
                            if(rows[rows.length - 1].length > 0){ newRow(); continue; }
                            count = this.#isHigh(rest.text.charCodeAt(0)) && rest.text.length > 1 ? 2 : 1;
                        }
                        if(count >= rest.text.length){ add(rest); rest = null; continue; }
                        const visibleLength = rest.text.length - rest.spaces;
                        add({ ...rest, end: rest.start + count, text: rest.text.slice(0, count), spaces: Math.max(0, count - visibleLength) });
                        rest = { ...rest, start: rest.start + count, text: rest.text.slice(count), glue: false, spaces: Math.min(rest.spaces, rest.text.length - count) };
                        newRow();
                    }
                }
            }
            i = last + 1;
        }
        return rows;
    }
    /** The largest number of characters from the start of text that fits in room. */
    #fit(text, font, room){
        let low = 0;
        let high = text.length;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(this.width(text.slice(0, middle), font) <= room) low = middle;
            else high = middle - 1;
        }
        if(low > 0 && low < text.length && this.#isHigh(text.charCodeAt(low - 1))) low--;
        return low;
    }
    /** Makes a line from a list of atoms: its segments, its height, its baseline. */
    #finishLine(document, index, atoms, room){
        const paragraph = document.paragraphs[index];
        const segments = [];
        for(const atom of atoms){
            const last = segments.length > 0 ? segments[segments.length - 1] : null;
            if(last !== null && last.image === null && atom.image === null && last.font === atom.font && last.style === atom.style && last.end === atom.start){
                last.end = atom.end;
                last.text += atom.text;
            } else {
                segments.push({ start: atom.start, end: atom.end, text: atom.text, font: atom.font, style: atom.style, image: atom.image, x: 0, width: 0, height: 0 });
            }
        }
        let ascent = 0;
        let descent = 0;
        let width = 0;
        for(const segment of segments){
            if(segment.image !== null){
                // An image that is too wide is reduced, keeping its proportions; it stands on the baseline.
                segment.width = Math.min(segment.image.width, room);
                segment.height = segment.image.height * segment.width / segment.image.width;
                ascent = Math.max(ascent, Math.ceil(segment.height));
            } else {
                const metrics = this.metrics(segment.font);
                segment.width = this.width(segment.text, segment.font);
                segment.height = metrics.height;
                ascent = Math.max(ascent, metrics.ascent);
                descent = Math.max(descent, metrics.descent);
            }
            width += segment.width;
        }
        const start = atoms.length > 0 ? atoms[0].start : document.paragraphStart(index);
        const end = atoms.length > 0 ? atoms[atoms.length - 1].end : start;
        // A line without text (empty paragraph, or images only) keeps the height of the font one would type in.
        if(descent === 0){
            const metrics = this.metrics(this.fontFor(document.styleAt(start), paragraph));
            if(segments.length === 0) ascent = metrics.ascent;
            descent = metrics.descent;
        }
        // The visible width: without the trailing spaces, which may go past the line.
        let visible = width;
        const lastAtom = atoms.length > 0 ? atoms[atoms.length - 1] : null;
        if(lastAtom !== null && lastAtom.image === null && lastAtom.spaces > 0)
            visible -= this.width(lastAtom.text, lastAtom.font) - this.width(lastAtom.text.slice(0, lastAtom.text.length - lastAtom.spaces), lastAtom.font);
        return { paragraph: index, first: false, start, end, top: 0, height: ascent + descent, ascent, x: 0, width, visible, segments, marker: null };
    }
}
