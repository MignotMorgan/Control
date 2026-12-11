import { Control } from '../control.js';
import { Core } from '../core.js';
import { Draw } from '../draw.js';
import { Mouse, Keyboard } from '../input.js';
import { Resize, Scale } from '../transformation.js';
import { Factory } from '../factory.js';

/**
 * ControlText : un champ de texte éditable, sur une ou plusieurs lignes.
 *
 * RÉGLAGES (champs publics) :
 *   - multiline (true)      : plusieurs lignes ; à false, Entrée ne fait rien et un texte collé perd ses retours à la ligne.
 *   - wrap (true)           : en multiligne, les lignes trop longues passent à la ligne ; à false, le texte défile à l'horizontale.
 *   - readonly (false)      : l'utilisateur ne peut pas modifier le texte ; il peut le sélectionner et le copier.
 *   - maxLength (-1)        : longueur maximale du texte ; -1 : pas de limite. Ce qui dépasse est coupé.
 *   - placeholder ("")      : texte gris affiché quand le champ est vide.
 *   - tabText ("    ")      : ce que la touche Tab insère.
 *   - lineSpacing (1.1)     : hauteur d'une ligne, en multiple de la taille de la police (1.2 est plus aéré).
 *   - selectionColor, selectionAlpha, placeholderColor, scrollbarColor : couleurs propres au champ.
 *   La police, les marges et le curseur viennent du thème (Theme.text).
 *
 * POSITIONS : un nombre de 0 à text.length, entre deux caractères.
 *   - cursor.position      : le curseur ;
 *   - selection.anchor     : l'autre bout de la sélection ; égal au curseur quand rien n'est sélectionné ;
 *   - selection.start, end : les deux bouts dans l'ordre.
 *
 * LE TEXTE :
 *   - text, value (get/set) : lire ou remplacer tout le texte. Le remplacer ainsi vide l'historique d'annulation.
 *   - getText(), setText(text), clear()
 *   - insertText(text, position), deleteText(start, end), replaceText(start, end, text)
 *     Ces méthodes sont pour le programme : elles ignorent readonly, et peuvent être annulées par undo().
 *
 * LES GESTES DE L'UTILISATEUR (ils respectent readonly) :
 *   - insertAtCursor(text), deleteAtCursor(forward, word)
 *   - copy(), cut(), paste(text) : par le presse-papiers ControlText.clipboard
 *   - undo(), redo(), canUndo(), canRedo()
 *   - select(anchor, focus), selectAll(), getSelectedText()
 *   - moveColumn(n, extend, word), moveLine(n, extend), moveHome(extend, whole), moveEnd(extend, whole)
 *   - scrollBy(rows)
 *   - onChange() : à remplacer ; appelée après chaque modification faite par ces méthodes (pas par text = ...).
 *
 * POUR LE RÉPARTITEUR (dispatcher.js), qui les lit s'ils existent :
 *   - mouseCursor()    : le curseur de souris à afficher, 'text' au-dessus du texte, même en lecture seule.
 *   - acceptsKey(keys) : true si le champ se sert de la touche ; le support ne doit alors pas s'en servir aussi.
 *
 * CLAVIER : flèches, Début, Fin, Page préc./suiv. ; avec Maj pour sélectionner, avec Ctrl pour aller de mot en mot
 * ou au bout du texte ; Retour arrière et Suppr (avec Ctrl : un mot) ; Entrée, Tab, Échap ;
 * Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Z, Ctrl+Y ou Ctrl+Maj+Z.
 * SOURIS : clic, Maj+clic, glisser pour sélectionner, double clic (mot), triple clic (paragraphe), molette,
 * barre de défilement.
 *
 * LE PRESSE-PAPIERS est interne à Control (ClipboardText) : ce fichier ne parle pas au navigateur. Un adaptateur
 * peut le remplacer (ControlText.clipboard = ...) par un objet qui a les mêmes méthodes read() et write(text).
 */

const UNDO_LIMIT = 200;          // nombre d'états gardés pour annuler
const MERGE_DELAY = 1000;        // ms : des frappes plus rapprochées s'annulent ensemble
const MULTI_CLICK_DELAY = 400;   // ms entre deux clics d'un double ou triple clic
const MULTI_CLICK_DISTANCE = 4;  // px
const BLINK = 530;               // ms : demi-période du clignotement du curseur
const WHEEL_ROW = 100 / 3;       // un cran de molette (100) fait défiler 3 lignes
const AUTOSCROLL_DELAY = 50;     // ms entre deux lignes quand on glisse hors du champ
const SCROLLBAR_WIDTH = 4;
const SCROLLBAR_ZONE = 10;       // px, depuis le bord droit du fond : la zone où l'on saisit la barre
const SCROLLBAR_MIN = 16;        // hauteur minimale de la poignée

export class CursorText {
    #position = 0;
    #line = 0;
    #column = 0;
    #x = 0;
    #y = 0;
    #lastX = 0;
    constructor(control){
        this.control = control;
    }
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

    get color(){ return this.control.Theme.text.cursor.color; }
    get lineWidth(){ return this.control.Theme.text.cursor.lineWidth; }
}

/** La sélection : de anchor au curseur. Vide quand les deux sont égaux. */
export class SelectionText {
    #anchor = 0;
    constructor(control){
        this.control = control;
    }
    get anchor(){ return this.#anchor; }
    set anchor(value){ this.#anchor = value; }
    get start(){ return Math.min(this.#anchor, this.control.cursor.position); }
    get end(){ return Math.max(this.#anchor, this.control.cursor.position); }
    get empty(){ return this.#anchor === this.control.cursor.position; }
}

/** Le presse-papiers interne à Control, partagé par tous les champs de texte. */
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
    #known = "";            // le texte tel que l'éditeur l'a laissé ; s'il diffère de #text, le programme l'a remplacé
    #rows = [{ start: 0, end: 0 }];   // les lignes affichées : [start, end[ dans #text, sans le retour à la ligne
    #lines = [""];          // le texte de chaque ligne affichée
    #cursor = null;
    #selection = null;
    #modified = false;
    #scroll = 0;            // première ligne affichée
    #scrollX = 0;           // défilement horizontal en pixels, quand les lignes ne sont pas repliées
    #layoutKey = null;      // ce dont la mise en lignes dépend, en dehors du texte
    #layoutText = null;     // le texte de la dernière mise en lignes
    #contentWidth = 0;      // largeur de la plus longue ligne, quand les lignes ne sont pas repliées
    #rowEnd = false;        // le curseur est en fin de ligne repliée, et non au début de la suivante
    #reveal = false;        // amener le curseur dans la partie visible à la prochaine mise en lignes
    #undo = [];
    #redo = [];
    #lastEdit = null;       // { kind, time, caret } de la dernière modification, pour regrouper les frappes
    #drag = null;           // un glisser en cours : { mode: 'char' | 'word' | 'line' | 'scrollbar', ... }
    #click = { time: 0, x: 0, y: 0, count: 0 };
    #blink = 0;
    #autoScroll = 0;
    #wheel = 0;

    constructor() {
        super();

        // Configuration
        this.multiline = true;
        this.wrap = true;
        this.readonly = false;
        this.maxLength = -1;
        this.placeholder = "";
        this.tabText = "    ";
        this.lineSpacing = 1.1;
        this.selectionColor = "#2979ff";
        this.selectionAlpha = 0.35;
        this.placeholderColor = "#888888";
        this.scrollbarColor = "#000000";
    }
    get text(){ return this.#text; }
    set text(value){ this.#text = value; }
    get value(){ return this.#text; }
    set value(value){ this.#text = value; }
    get lines(){ return this.#lines; }
    get rows(){ return this.#rows; }
    get cursor(){ return this.#cursor; }
    set cursor(value){ this.#cursor = value; }
    get selection(){ return this.#selection; }
    set selection(value){ this.#selection = value; }
    /** À true, la mise en lignes est refaite au prochain dessin, même si rien n'a changé. */
    get modified(){ return this.#modified; }
    set modified(value){ this.#modified = value; }

    get font(){ return this.Theme.text.font; }
    get margin(){ return this.Theme.text.margin; }
    get scroll(){ return this.#scroll; }
    set scroll(value){ this.#scroll = value; }
    get scrollX(){ return this.#scrollX; }
    set scrollX(value){ this.#scrollX = value; }

    initialize(){
        super.initialize();
    }
    tick(){
        super.tick();
        this.mouseDrag();
    }
    /** À remplacer : appelée après chaque modification du texte par l'éditeur. */
    onChange(){}

    // === MESURES ===

    rectangleText(){
        const size = this.Size;
        const border = this.Border;
        return {
            x: this.Absolute.x + border.left + this.margin.left,
            y: this.Absolute.y + border.top + this.margin.top,
            width: size.width - border.left - border.right - this.margin.left - this.margin.right,
            height: size.height - border.top - border.bottom - this.margin.top - this.margin.bottom
        };
    }
    lineHeight(){ return Math.max(1, Math.round(this.font.size * this.lineSpacing)); }
    /** Nombre de lignes entières visibles. */
    maxLine(){ return Math.max(1, Math.floor(this.rectangleText().height / this.lineHeight())); }
    maxScroll(){ return Math.max(0, this.#rows.length - this.maxLine()); }
    /** Largeur d'un texte dans la police du champ ; 0 tant que le champ n'a pas de surface. */
    textWidth(text){
        const paint = this.Paint;
        if(paint === null || text.length === 0) return 0;
        const metrics = paint.measureText(text, this.font);
        return metrics ? metrics.width : 0;
    }
    /** Le curseur est-il dans sa phase visible du clignotement ? */
    caretVisible(){ return (Date.now() - this.#blink) % (2 * BLINK) < BLINK; }
    /**
     * La barre de défilement, en coordonnées du contrôle, ou null si tout le texte est visible :
     * { x, y, width, height } pour la piste, thumbY et thumbHeight pour la poignée.
     */
    scrollbarRectangle(){
        const rows = this.#rows.length;
        const visible = this.maxLine();
        if(rows <= visible) return null;
        const size = this.Size;
        const border = this.Border;
        const height = size.height - border.top - border.bottom - 4;
        if(height <= 0) return null;
        const thumbHeight = Math.min(height, Math.max(SCROLLBAR_MIN, Math.round(height * visible / rows)));
        const y = border.top + 2;
        return {
            x: size.width - border.right - SCROLLBAR_WIDTH - 2, y, width: SCROLLBAR_WIDTH, height,
            thumbY: y + (height - thumbHeight) * this.#scroll / this.maxScroll(), thumbHeight
        };
    }

    // === MISE EN LIGNES ===

    /**
     * Met à jour les lignes affichées, le défilement et la position du curseur.
     * Les lignes ne sont recalculées que si le texte, la largeur, la police ou un réglage a changé.
     */
    layout(){
        this.#sync();
        const paint = this.Paint;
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
    /** Le programme a remplacé le texte (text = ...) : l'historique ne vaut plus, le curseur reste dans le texte. */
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
            const wrap = this.wrap && this.Paint !== null && width > 0;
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
     * Replie un paragraphe [start, end[ en lignes. Chaque caractère reste dans une ligne : on coupe après
     * les espaces (qui restent en fin de ligne), et au milieu d'un mot seulement s'il est plus large que le champ.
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
    /** Le plus grand nombre de caractères du début de text qui tient dans maxWidth ; au moins un. */
    #fit(text, maxWidth){
        let low = 1;
        let high = text.length;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(this.textWidth(text.slice(0, middle)) <= maxWidth) low = middle;
            else high = middle - 1;
        }
        // Ne pas couper un caractère codé sur deux unités (émoji).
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
    /** La ligne affichée qui contient une position. */
    #rowOf(position){
        const rows = this.#rows;
        let low = 0;
        let high = rows.length - 1;
        while(low < high){
            const middle = (low + high + 1) >> 1;
            if(rows[middle].start <= position) low = middle;
            else high = middle - 1;
        }
        // Entre deux lignes repliées, la même position est la fin de l'une et le début de l'autre.
        if(this.#rowEnd && low > 0 && rows[low].start === position && rows[low - 1].end === position) low--;
        return low;
    }
    /** Calcule la ligne, la colonne et la position à l'écran du curseur. */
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
    /** La position la plus proche de x (en pixels depuis le début de la ligne) dans une ligne affichée. */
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
     * La position sous un point donné par rapport au coin du rectangle de texte.
     * partial : la ligne du bas, visible en partie, peut être visée (un clic) ; sinon on s'arrête
     * à la dernière ligne entière (un glisser, qui ferait sinon défiler le champ tout seul).
     */
    #hit(x, y, partial = true){
        let line = Math.floor(y / this.lineHeight());
        line = Math.max(0, Math.min(line, this.maxLine() - (partial ? 0 : 1))) + this.#scroll;
        line = Math.min(line, this.#rows.length - 1);
        return this.#positionInRow(line, x + this.#scrollX);
    }
    /** La position dans le texte sous un point donné par rapport au coin du rectangle de texte. */
    positionInside(insideX, insideY){
        this.layout();
        return this.#hit(insideX, insideY).position;
    }

    // === CARACTÈRES ET MOTS ===

    #isHigh(code){ return code >= 0xD800 && code <= 0xDBFF; }
    #isLow(code){ return code >= 0xDC00 && code <= 0xDFFF; }
    /** La position précédente, sans s'arrêter au milieu d'un caractère codé sur deux unités. */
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
    /** 0 : espace ; 1 : lettre, chiffre ou _ ; 2 : ponctuation ; 3 : retour à la ligne. */
    #kind(character){
        if(character === '\n') return 3;
        if(/\s/.test(character)) return 0;
        if(/[\p{L}\p{N}_]/u.test(character)) return 1;
        return 2;
    }
    /** Le début du mot à gauche (Ctrl+Gauche). */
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
    /** Le début du mot suivant (Ctrl+Droite). */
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
    /** Le mot (ou la suite d'espaces, ou de ponctuation) qui touche une position : [début, fin]. */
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
    /** Le paragraphe qui contient une position, sans son retour à la ligne : [début, fin]. */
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

    // === CURSEUR ET SÉLECTION ===

    /**
     * Place le curseur. extend : garder l'autre bout de la sélection ; rowEnd : en fin de ligne repliée ;
     * keepX : garder la colonne visée par les déplacements verticaux ; reveal : faire défiler jusqu'au curseur.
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
    /** Sélectionne de anchor à focus ; le curseur est en focus. */
    select(anchor, focus = anchor){
        this.#sync();
        this.#selection.anchor = this.#clamp(anchor);
        this.#moveTo(this.#clamp(focus), true);
    }
    /** Sélectionne tout, sans faire défiler. */
    selectAll(){
        this.#sync();
        this.#selection.anchor = 0;
        this.#moveTo(this.#text.length, true, false, false, false);
    }
    getSelectedText(){
        this.#sync();
        return this.#text.slice(this.#selection.start, this.#selection.end);
    }
    /** Déplace le curseur de n caractères (ou de n mots) ; extend : en étendant la sélection. */
    moveColumn(n, extend = false, word = false){
        this.#sync();
        const selection = this.#selection;
        // Sans Maj, une flèche ramène d'abord le curseur au bout de la sélection.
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
    /** Déplace le curseur de n lignes affichées, en gardant sa colonne à l'écran. */
    moveLine(n, extend = false){
        this.layout();
        const target = this.#cursor.line + n;
        if(target < 0){ this.#moveTo(0, extend, false, true); return; }
        if(target > this.#rows.length - 1){ this.#moveTo(this.#text.length, extend, false, true); return; }
        const hit = this.#positionInRow(target, this.#cursor.lastX);
        this.#moveTo(hit.position, extend, hit.rowEnd, true);
    }
    /** Au début de la ligne affichée ; whole : au début du texte. */
    moveHome(extend = false, whole = false){
        this.layout();
        this.#moveTo(whole ? 0 : this.#rows[this.#cursor.line].start, extend);
    }
    /** À la fin de la ligne affichée ; whole : à la fin du texte. */
    moveEnd(extend = false, whole = false){
        this.layout();
        if(whole){ this.#moveTo(this.#text.length, extend); return; }
        const rows = this.#rows;
        const line = this.#cursor.line;
        const end = rows[line].end;
        const folded = end > rows[line].start && line + 1 < rows.length && rows[line + 1].start === end;
        this.#moveTo(end, extend, folded);
    }
    /** Fait défiler de n lignes. Renvoie true si le défilement a changé. */
    scrollBy(rows){
        this.layout();
        const before = this.#scroll;
        this.#scroll += rows;
        this.#clampScroll();
        this.#locate();
        return this.#scroll !== before;
    }

    // === MODIFICATIONS ===

    /**
     * La seule porte d'entrée des modifications : remplace [start, end[ par insert.
     * kind nomme le geste, pour regrouper les frappes dans l'historique. Renvoie true si le texte a changé.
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
        this.onChange();
        return true;
    }
    #snapshot(){ return { text: this.#text, anchor: this.#selection.anchor, focus: this.#cursor.position }; }
    /** Garde l'état d'avant une modification, sauf si elle prolonge la frappe précédente. */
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
        this.onChange();
    }
    canUndo(){ this.#sync(); return this.#undo.length > 0; }
    canRedo(){ this.#sync(); return this.#redo.length > 0; }
    /** Annule la dernière modification. Renvoie true si quelque chose a été annulé. */
    undo(){
        if(this.readonly || !this.canUndo()) return false;
        this.#redo.push(this.#snapshot());
        this.#restore(this.#undo.pop());
        return true;
    }
    /** Refait la dernière modification annulée. */
    redo(){
        if(this.readonly || !this.canRedo()) return false;
        this.#undo.push(this.#snapshot());
        this.#restore(this.#redo.pop());
        return true;
    }

    // Pour le programme : readonly est ignoré.
    getText(){ return this.#text; }
    setText(text){ return this.#edit(0, this.#text.length, text, 'set'); }
    clear(){ return this.#edit(0, this.#text.length, "", 'set'); }
    /** Insère text à position ; sans position : au curseur, sans toucher à la sélection. */
    insertText(text, position = this.#cursor.position){ return this.#edit(position, position, text, 'insert'); }
    deleteText(start, end){ return this.#edit(start, end, "", 'remove'); }
    replaceText(start, end, text){ return this.#edit(start, end, text, 'replace'); }

    // Les gestes de l'utilisateur : rien en lecture seule.
    /** Insère text au curseur, à la place de la sélection s'il y en a une. */
    insertAtCursor(text){
        if(this.readonly) return false;
        this.#sync();
        text = String(text);
        const kind = text !== '\n' && [...text].length === 1 ? 'type' : 'insert';
        return this.#edit(this.#selection.start, this.#selection.end, text, kind);
    }
    /** Supprime la sélection, ou sinon un caractère (word : un mot) avant le curseur, ou après si forward. */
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
    /** Copie la sélection dans le presse-papiers. Renvoie le texte copié ("" : rien à copier). */
    copy(){
        const text = this.getSelectedText();
        if(text !== "") ControlText.clipboard.write(text);
        return text;
    }
    /** Coupe la sélection. Renvoie le texte coupé. */
    cut(){
        if(this.readonly) return "";
        const text = this.copy();
        if(text !== "") this.#edit(this.#selection.start, this.#selection.end, "", 'cut');
        return text;
    }
    /** Colle text (par défaut : le presse-papiers) à la place de la sélection. */
    paste(text = ControlText.clipboard.read()){
        if(this.readonly) return false;
        this.#sync();
        return this.#edit(this.#selection.start, this.#selection.end, text, 'paste');
    }

    // === CLAVIER ===

    /**
     * Le champ se sert-il de cette touche ? keys : { key, shift, ctrl, alt, meta }. Le répartiteur le demande
     * pour que le support n'en fasse pas autre chose en plus (Tab qui quitte la page, Espace qui la fait défiler).
     * C'est le reflet de KeyboardText.keyDown : un raccourci ajouté là-bas doit l'être ici.
     *   - Copier, couper et coller répondent false : le support les envoie par son presse-papiers.
     *   - Alt seul répond false : le support garde ses raccourcis, et le champ ne fait rien de la touche.
     *   - En lecture seule, seuls les déplacements, Échap et Ctrl+A servent.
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
        // Maj+Suppr coupe : c'est le presse-papiers.
        if(key === 'Delete') return edits && !keys.shift;
        if(key === 'Backspace' || key === 'Tab') return edits;
        if(key === 'Enter') return edits && this.multiline;
        return edits && [...key].length === 1;
    }

    // === SOURIS ===

    /** La souris par rapport au coin du rectangle de texte. */
    #mouseText(){
        const inside = this.Mouse.inside();
        return {
            x: inside.x - this.Border.left - this.margin.left,
            y: inside.y - this.Border.top - this.margin.top
        };
    }
    /** La souris est-elle dans la zone où l'on saisit la barre de défilement ? inside : la souris dans le contrôle. */
    #overScrollbar(inside){
        const bar = this.scrollbarRectangle();
        return bar !== null && inside.x >= this.Size.width - this.Border.right - SCROLLBAR_ZONE && inside.x <= this.Size.width - this.Border.right
            && inside.y >= bar.y && inside.y <= bar.y + bar.height;
    }
    /**
     * Le curseur de souris à afficher : la barre de texte au-dessus du texte, la flèche sur la bordure, la marge
     * et la barre de défilement. En lecture seule aussi : le texte se sélectionne et se copie.
     */
    mouseCursor(){
        if(this.form === null) return "default";
        this.layout();
        const inside = this.Mouse.inside();
        if(this.#overScrollbar(inside)) return "default";
        const point = this.#mouseText();
        const rect = this.rectangleText();
        return point.x >= 0 && point.y >= 0 && point.x <= rect.width && point.y <= rect.height ? "text" : "default";
    }
    /** Appui du bouton gauche : place le curseur, ou saisit la barre de défilement. */
    mouseDown(){
        this.layout();
        const mouse = Core.mouse;
        const inside = this.Mouse.inside();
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
            this.#moveTo(hit.position, Core.modifiers.shift, hit.rowEnd);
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
     * Suit un glisser en cours : étend la sélection, par caractère, par mot ou par paragraphe selon le clic
     * de départ, ou déplace la barre de défilement. Appelée à chaque mouvement et à chaque image, pour
     * continuer hors du champ ; le glisser s'arrête dès que le bouton gauche n'est plus tenu.
     */
    mouseDrag(){
        const drag = this.#drag;
        if(drag === null) return;
        if(!Core.mouse.left || this.form === null){ this.#drag = null; return; }
        this.layout();

        if(drag.mode === 'scrollbar'){
            const bar = this.scrollbarRectangle();
            if(bar === null){ this.#drag = null; return; }
            const span = bar.height - bar.thumbHeight;
            this.#scroll = span > 0 ? (this.Mouse.inside().y - drag.grab - bar.y) / span * this.maxScroll() : 0;
            this.#clampScroll();
            this.#locate();
            return;
        }

        const point = this.#mouseText();
        // Au-dessus ou au-dessous du texte : le champ défile, une ligne à la fois.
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
    /** La molette : fait défiler. Renvoie true si le champ s'en est servi (sinon la page défile). */
    wheelScroll(deltaY){
        this.layout();
        const max = this.maxScroll();
        if(deltaY === 0) return false;
        // Au bout (ou sans rien à faire défiler) : la molette n'est pas prise.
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
// CLASSE DRAWTEXT - Rendu visuel
// ================================================

export class DrawText extends Draw {
    constructor(control) {
        super(control);
    }

    /** Dessine le fond et les enfants, puis le texte : sélection, lignes visibles, curseur, barre de défilement. */
    draw() {
        super.draw();
        const control = this.control;
        const paint = control.Paint;
        if (!paint) return;
        control.layout();
        const rect = control.rectangleText();
        const font = control.font;
        const lineHeight = control.lineHeight();
        const lines = control.lines;
        const scroll = control.scroll;
        const baseline = Math.round(lineHeight / 2 + font.size * 0.35);
        // Une ligne de plus que les lignes entières : celle du bas peut être visible en partie.
        const count = Math.min(lines.length - scroll, control.maxLine() + 1);

        // Le texte ne sort jamais de son rectangle (un peu élargi, pour le curseur en bord de champ et les accents).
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
    /** Le fond des caractères sélectionnés, ligne par ligne ; plus pâle quand le champ n'a pas le focus. */
    drawSelection(rect, lineHeight, count){
        const control = this.control;
        const selection = control.selection;
        if(selection.empty) return;
        const paint = control.Paint;
        const text = control.text;
        const rows = control.rows;
        const scroll = control.scroll;
        const alpha = control === Core.focus ? control.selectionAlpha : control.selectionAlpha / 2;
        paint.withAlpha(alpha, () => {
            for(let i = 0; i < count; i++){
                const row = rows[i + scroll];
                if(selection.start > row.end || selection.end < row.start) continue;
                const from = Math.max(selection.start, row.start);
                const to = Math.min(selection.end, row.end);
                const left = control.textWidth(text.slice(row.start, from));
                let right = control.textWidth(text.slice(row.start, to));
                // Le retour à la ligne sélectionné se voit comme un petit bloc en fin de ligne.
                if(selection.end > row.end && text[row.end] === '\n') right += Math.round(control.font.size * 0.4);
                if(right > left)
                    paint.drawRectangle(rect.x + left - control.scrollX, rect.y + i * lineHeight, right - left, lineHeight, control.selectionColor);
            }
        });
    }
    /** Le curseur clignotant : seulement si le champ a le focus et peut être modifié. */
    drawCursor(rect, lineHeight){
        const control = this.control;
        if (control.readonly) return;
        if (control !== Core.focus) return;
        if (!control.caretVisible()) return;

        const paint = control.Paint;
        const cursor = control.cursor;
        const x = Math.round(rect.x + cursor.x) + 0.5;
        paint.drawLine(
            x, rect.y + cursor.y + 1,
            x, rect.y + cursor.y + lineHeight - 1,
            cursor.color,
            cursor.lineWidth
        );
    }
    /** La poignée de la barre de défilement, quand tout le texte ne tient pas. */
    drawScrollbar(){
        const control = this.control;
        const bar = control.scrollbarRectangle();
        if(bar === null) return;
        const paint = control.Paint;
        paint.withAlpha(0.35, () => {
            paint.drawRectangle(control.Absolute.x + bar.x, control.Absolute.y + bar.thumbY, bar.width, bar.thumbHeight, control.scrollbarColor);
        });
    }
}

// ================================================
// CLASSE MOUSETEXT - Gestion de la souris
// ================================================

export class MouseText extends Mouse {
    constructor(control) {
        super(control);
    }

    /** Place le curseur (Maj : étend la sélection) ; double clic : le mot ; triple clic : le paragraphe. */
    clickLeft() {
        super.clickLeft();
        this.control.mouseDown();
    }
    clickLeftUp() {
        super.clickLeftUp();
        this.control.mouseUp();
    }
    /** Pendant un glisser, étend la sélection jusqu'à la souris. */
    hover() {
        super.hover();
        this.control.mouseDrag();
    }
    wheel(deltaX, deltaY){
        return this.control.wheelScroll(deltaY);
    }
}

// ================================================
// CLASSE KEYBOARDTEXT - Gestion du clavier
// ================================================

export class KeyboardText extends Keyboard {
    constructor(control) {
        super(control);
    }

    /** Raccourcis, déplacements, suppressions, puis saisie. En lecture seule, seuls les déplacements et la copie agissent. */
    keyDown() {
        super.keyDown();
        const control = this.control;
        const modifiers = Core.modifiers;
        const key = modifiers.key;
        if(typeof key !== 'string' || key.length === 0) return;

        const shift = modifiers.shift;
        // Ctrl+Alt est AltGr sur un clavier Windows : il tape des caractères (@, €), ce n'est pas un raccourci.
        const command = (modifiers.ctrl || modifiers.meta) && !modifiers.alt;
        // Alt seul : la touche est un raccourci du support (Alt+flèche gauche : la page précédente), pas pour le champ.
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
            case 'Tab': if(!command && !modifiers.alt) control.insertAtCursor(control.tabText); return;
        }

        // Un caractère : la touche elle-même. Alt seul et les raccourcis ne tapent rien.
        const altGr = modifiers.ctrl && modifiers.alt;
        if(!command && (!modifiers.alt || altGr) && [...key].length === 1) control.insertAtCursor(key);
    }
}

export class ResizeText extends Resize {
    constructor(control){
        super(control);
    }
    to(width, height){
        super.to(width, height);
        this.control.modified = true;
    };
}

export class ScaleText extends Scale {
    constructor(control){
        super(control);
    }
    to(ratio_width, ratio_height){
        super.to(ratio_width, ratio_height);
        this.control.modified = true;
    };
}

export class FactoryText extends Factory{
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
