import { CharStyle, ParagraphStyle } from './richstyle.js';

/** Le caractère qui tient la place d'une image dans le texte. */
export const OBJECT = '￼';

/**
 * Le document de texte enrichi : un texte, et sa mise en forme.
 *
 * LE MODÈLE (un « texte à attributs », comme le format Delta de Quill) :
 *   - text       : tout le texte. '\n' termine un paragraphe ; OBJECT tient la place d'une image.
 *   - runs       : la mise en forme des caractères, par morceaux qui se suivent : { length, style, image }.
 *                  La somme des length vaut text.length. Une image est un morceau de longueur 1.
 *   - paragraphs : le style de chaque paragraphe ; il y en a toujours un de plus que de '\n'.
 *
 * Une position est un nombre de 0 à text.length, entre deux caractères : une image compte pour un caractère.
 *
 * Les tableaux runs et paragraphs ne sont jamais modifiés sur place : chaque modification en construit de
 * nouveaux. Un état du document (snapshot) est donc gratuit à garder, ce qui sert à annuler et refaire.
 *
 * UN FRAGMENT est un morceau de document, pour insérer, copier ou coller : { text, runs, paragraphs },
 * avec un style de paragraphe par '\n' du fragment (le style du paragraphe que ce '\n' termine).
 */
export class RichDocument {
    #text = "";
    #runs = [];
    #paragraphs = [ParagraphStyle.default];
    #starts = [0];          // la position du début de chaque paragraphe

    get text(){ return this.#text; }
    get length(){ return this.#text.length; }
    get runs(){ return this.#runs; }
    get paragraphs(){ return this.#paragraphs; }
    get paragraphCount(){ return this.#paragraphs.length; }

    // === LECTURE ===

    /** Le numéro du paragraphe qui contient une position. */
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
    /** La fin du paragraphe, avant son '\n'. */
    paragraphEnd(index){ return index + 1 < this.#starts.length ? this.#starts[index + 1] - 1 : this.#text.length; }
    /** Le morceau qui contient le caractère d'indice index : { style, image }, ou null hors du texte. */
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
     * Le style qu'aurait un caractère tapé à cette position : celui du caractère d'avant dans le même
     * paragraphe ; au début d'un paragraphe, celui du caractère d'après (le '\n' d'un paragraphe vide
     * garde ainsi le style dans lequel on écrivait).
     */
    styleAt(position){
        const start = this.#starts[this.paragraphAt(position)];
        let run = position > start ? this.runAt(position - 1) : this.runAt(position);
        if(run === null) run = this.runAt(position - 1);
        return run === null ? CharStyle.default : run.style;
    }
    /** L'image à l'indice index ({ url, width, height }), ou null. */
    imageAt(index){
        const run = this.runAt(index);
        return run === null ? null : run.image;
    }
    /** Le fragment [start, end[. */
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

    // === MODIFICATION ===

    /**
     * La seule porte d'entrée des modifications du texte : remplace [start, end[ par un fragment.
     * Les paragraphes fusionnés prennent le style du dernier (celui dont le '\n' reste), comme dans Word.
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
     * Remplace [start, end[ par du texte simple, dans un style de caractères. Les nouveaux paragraphes
     * prennent le style du paragraphe où l'on insère. Un OBJECT dans le texte est retiré : il n'aurait pas d'image.
     */
    replace(start, end, text, style = CharStyle.default){
        text = String(text).replace(/\r\n?/g, '\n').split(OBJECT).join('');
        this.splice(start, end, this.fragment(text, style, this.#paragraphs[this.paragraphAt(this.clamp(Math.min(start, end)))]));
    }
    /** Un fragment de texte simple : un style de caractères, et un style pour les paragraphes qu'il termine. */
    fragment(text, style = CharStyle.default, paragraph = ParagraphStyle.default){
        const count = text.split('\n').length - 1;
        return {
            text,
            runs: text.length > 0 ? [{ length: text.length, style, image: null }] : [],
            paragraphs: new Array(count).fill(paragraph)
        };
    }
    /** Insère une image à une position. Elle compte pour un caractère. */
    insertImage(position, url, width, height, style = CharStyle.default){
        const image = RichDocument.image({ url, width, height });
        this.splice(position, position, { text: OBJECT, runs: [{ length: 1, style, image }], paragraphs: [] });
    }
    /** Change le style des caractères de [start, end[ : change reçoit chaque style et rend le nouveau. */
    setCharStyle(start, end, change){
        start = this.clamp(start);
        end = this.clamp(end);
        if(start > end){ const swap = start; start = end; end = swap; }
        if(start === end) return;
        const [left, rest] = this.#split(this.#runs, start);
        const [middle, right] = this.#split(rest, end - start);
        this.#runs = this.#normalize([...left, ...middle.map(run => ({ length: run.length, style: change(run.style), image: run.image })), ...right]);
    }
    /** Change le style des paragraphes de numéro first à last compris. */
    setParagraphStyle(first, last, change){
        const paragraphs = this.#paragraphs.slice();
        for(let i = Math.max(0, first); i <= Math.min(last, paragraphs.length - 1); i++) paragraphs[i] = change(paragraphs[i]);
        this.#paragraphs = paragraphs;
    }

    // === ÉTATS ET ENREGISTREMENT ===

    /** L'état du document, à rendre plus tard à restore(). Gratuit : les tableaux ne sont jamais modifiés sur place. */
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
    /** Charge un document enregistré par toJSON. Tout ou rien : une erreur laisse le document comme il était. */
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
    /** Vérifie et fige la description d'une image : { url, width, height }. */
    static image(values){
        if(values === null || typeof values !== 'object') throw new TypeError('RichDocument: an image is { url, width, height }');
        if(typeof values.url !== 'string' || values.url === '') throw new TypeError('RichDocument: image url must be a non-empty string');
        for(const name of ['width', 'height'])
            if(typeof values[name] !== 'number' || !Number.isFinite(values[name]) || values[name] <= 0) throw new TypeError(`RichDocument: image ${name} must be a positive number`);
        return Object.freeze({ url: values.url, width: values.width, height: values.height });
    }

    // === CARACTÈRES ET MOTS ===

    /** La position précédente, sans s'arrêter au milieu d'un caractère codé sur deux unités (émoji). */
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
    /** Le début du mot à gauche (Ctrl+Gauche). */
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
    /** Le début du mot suivant (Ctrl+Droite). */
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
    /** Le mot (ou la suite d'espaces, de ponctuation, ou l'image) qui touche une position : [début, fin]. */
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
    /** Le paragraphe qui contient une position, sans son '\n' : [début, fin]. */
    paragraphRange(position){
        const index = this.paragraphAt(position);
        return [this.paragraphStart(index), this.paragraphEnd(index)];
    }

    // === INTERNE ===

    /** 0 : espace ; 1 : lettre, chiffre ou _ ; 2 : ponctuation ; 3 : retour à la ligne ; 4 : image. */
    #kind(character){
        if(character === '\n') return 3;
        if(character === OBJECT) return 4;
        if(/\s/.test(character)) return 0;
        if(/[\p{L}\p{N}_]/u.test(character)) return 1;
        return 2;
    }
    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    #isLow(code){ return code >= 0xDC00 && code <= 0xDFFF; }
    /** Recalcule le début de chaque paragraphe. */
    #index(){
        const starts = [0];
        const text = this.#text;
        for(let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
        this.#starts = starts;
    }
    /** Coupe une liste de morceaux à une position : [avant, après]. */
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
    /** Réunit les morceaux voisins de même style ; une image reste un morceau à part. */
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
    /** Les morceaux couvrent tout le texte, et les images sont exactement là où le texte a un OBJECT. */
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
