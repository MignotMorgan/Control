import { OBJECT } from './richdocument.js';

export const INDENT_WIDTH = 24;      // px par niveau de retrait
export const MARKER_WIDTH = 24;      // px réservés à la puce ou au numéro d'une liste
const HEADING_SCALE = [1, 2, 1.5, 1.17];
const MIN_WIDTH = 20;                // largeur minimale d'une ligne, même très en retrait
const CACHE_LIMIT = 5000;

/**
 * La mise en page d'un RichDocument : ses lignes affichées, avec leur position et leur taille.
 *
 * Elle ne dessine rien et ne connaît aucune surface : on lui donne une fonction measure(text, font)
 * qui rend une largeur en pixels. font est { family, size, style, color }, comme dans le thème.
 *
 * UNE LIGNE :
 *   { paragraph, first, start, end, top, height, ascent, x, width, segments, marker }
 *   - [start, end[ dans le texte, sans le '\n' ; deux lignes repliées se touchent (end de l'une = start de l'autre) ;
 *   - top, height : en pixels depuis le haut du document ; ascent : de top à la ligne de base ;
 *   - x : le début du texte (après retrait et alignement) ; width : la largeur du texte, espaces de fin compris ;
 *   - marker : la puce ou le numéro, sur la première ligne d'un élément de liste, sinon null.
 * UN SEGMENT : un morceau de ligne d'une seule police, ou une image :
 *   { start, end, text, font, style, image, x, width, height }
 */
export class RichLayout {
    #measure;
    #lines = [];
    #height = 0;
    #widths = new Map();     // les largeurs déjà mesurées
    #fonts = new Map();      // les polices déjà résolues
    #base = null;
    #spacing = 1.2;

    constructor(measure){
        this.#measure = measure;
    }
    get lines(){ return this.#lines; }
    /** La hauteur totale du document mis en page. */
    get height(){ return this.#height; }
    /** Oublie les largeurs déjà mesurées : ce qui mesure le texte a changé. */
    forget(){ this.#widths.clear(); }

    /**
     * Met en page le document dans une largeur. base : la police par défaut { family, size, color } ;
     * spacing : la hauteur d'une ligne en multiple de la taille de sa plus grande police.
     */
    build(document, width, base, spacing){
        if(this.#base === null || this.#base.family !== base.family || this.#base.size !== base.size || this.#base.color !== base.color) this.#fonts.clear();
        this.#base = { family: base.family, size: base.size, color: base.color };
        this.#spacing = spacing;
        if(this.#widths.size > CACHE_LIMIT) this.#widths.clear();

        const lines = [];
        const counters = [];     // le numéro en cours pour chaque niveau de retrait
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

    /** La ligne qui contient une position. rowEnd : entre deux lignes repliées, prendre la fin de la première. */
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
    /** L'abscisse d'une position dans une ligne. */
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
    /** Où dessiner le curseur : { line, x, top, height }. */
    caret(position, rowEnd = false){
        const index = this.lineOf(position, rowEnd);
        const line = this.#lines[index];
        return { line: index, x: this.xOf(index, position), top: line.top, height: line.height };
    }
    /** La ligne à une hauteur y ; au-dessus : la première, au-dessous : la dernière. */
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
    /** La position la plus proche d'une abscisse dans une ligne : { position, rowEnd }. */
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
            // Dans ce segment : le plus grand nombre de caractères dont la largeur ne dépasse pas x, puis l'arrondi au plus proche.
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
    /** La position sous un point (x, y) du document. */
    hit(x, y){
        return this.positionInLine(this.lineAtY(y), x);
    }

    // === POLICES ET MESURES ===

    /** La police d'un caractère : son style, le niveau de titre de son paragraphe, et la police par défaut. */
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
    /** La largeur d'un texte dans une police ; chaque couple (police, texte) n'est mesuré qu'une fois. */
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
    /** La hauteur d'une ligne de cette police, et la part au-dessus de la ligne de base. */
    metrics(font){
        const height = Math.max(1, Math.round(font.size * this.#spacing));
        const ascent = Math.round(height / 2 + font.size * 0.35);
        return { height, ascent, descent: height - ascent };
    }

    // === INTERNE ===

    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    /** La puce ou le numéro d'un paragraphe, en tenant le compte par niveau de retrait. */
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
     * Découpe un paragraphe en « atomes » : un mot avec les espaces qui le suivent, ou une image, dans une
     * seule police. glue : pas de coupure possible avant cet atome (il continue le mot précédent).
     */
    #atoms(document, index){
        const start = document.paragraphStart(index);
        const end = document.paragraphEnd(index);
        const paragraph = document.paragraphs[index];
        const text = document.text;
        const atoms = [];
        let position = 0;
        let previousEndsWord = false;     // l'atome précédent finit par une lettre : le suivant peut le continuer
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
    /** La largeur d'un atome ; visible : sans ses espaces de fin. Une image trop large est réduite à la place disponible. */
    #atomWidth(atom, room, visible = false){
        if(atom.image !== null) return Math.min(atom.image.width, room);
        return this.width(visible && atom.spaces > 0 ? atom.text.slice(0, atom.text.length - atom.spaces) : atom.text, atom.font);
    }
    /** Replie un paragraphe : rend, pour chaque ligne, la liste de ses atomes. */
    #breakParagraph(document, index, room){
        const atoms = this.#atoms(document, index);
        const rows = [[]];
        let used = 0;
        const add = atom => { rows[rows.length - 1].push(atom); used += this.#atomWidth(atom, room); };
        const newRow = () => { rows.push([]); used = 0; };

        for(let i = 0; i < atoms.length; ){
            // Une unité : un atome et ceux qui lui sont collés (un mot écrit en plusieurs styles).
            let last = i;
            while(last + 1 < atoms.length && atoms[last + 1].glue) last++;
            let unit = 0;
            for(let j = i; j <= last; j++) unit += this.#atomWidth(atoms[j], room, j === last);

            if(rows[rows.length - 1].length > 0 && used + unit > room) newRow();
            if(unit <= room){
                for(let j = i; j <= last; j++) add(atoms[j]);
            } else {
                // Plus large que la ligne à elle seule : on coupe au caractère.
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
    /** Le plus grand nombre de caractères du début de text qui tient dans room. */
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
    /** Fait une ligne d'une liste d'atomes : ses segments, sa hauteur, sa ligne de base. */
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
                // Une image trop large est réduite, en gardant ses proportions ; elle repose sur la ligne de base.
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
        // Une ligne sans texte (paragraphe vide, ou seulement des images) garde la hauteur de la police qu'on y taperait.
        if(descent === 0){
            const metrics = this.metrics(this.fontFor(document.styleAt(start), paragraph));
            if(segments.length === 0) ascent = metrics.ascent;
            descent = metrics.descent;
        }
        // La largeur visible : sans les espaces de fin, qui peuvent dépasser de la ligne.
        let visible = width;
        const lastAtom = atoms.length > 0 ? atoms[atoms.length - 1] : null;
        if(lastAtom !== null && lastAtom.image === null && lastAtom.spaces > 0)
            visible -= this.width(lastAtom.text, lastAtom.font) - this.width(lastAtom.text.slice(0, lastAtom.text.length - lastAtom.spaces), lastAtom.font);
        return { paragraph: index, first: false, start, end, top: 0, height: ascent + descent, ascent, x: 0, width, visible, segments, marker: null };
    }
}
