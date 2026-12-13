import { Control } from '../../control.js';
import { ControlText } from '../controltext.js';
import { ParagraphStyle, MAX_INDENT } from './richstyle.js';
import { RichDocument, OBJECT } from './richdocument.js';
import { RichLayout } from './richlayout.js';

/**
 * ControlRichText : un champ de texte enrichi (gras, couleurs, tailles, titres, listes, images).
 *
 * Il n'hérite pas de ControlText : son texte n'est pas une simple chaîne (voir RichDocument), ses lignes
 * n'ont pas toutes la même hauteur (voir RichLayout). Il en reprend les gestes et les noms de méthodes.
 *
 * RÉGLAGES (champs publics) :
 *   - readonly (false)   : l'utilisateur ne peut rien modifier ; il peut sélectionner et copier.
 *   - placeholder ("")   : texte gris affiché quand le document est vide.
 *   - tabText ("    ")   : ce que Tab insère hors d'une liste.
 *   - acceptsTab (true)  : à false, Tab passe au contrôle suivant, dans une liste aussi (un formulaire).
 *   - lineSpacing (1.2)  : hauteur d'une ligne, en multiple de la taille de sa plus grande police.
 *   - selectionColor, selectionAlpha, placeholderColor, scrollbarColor.
 *   La police par défaut (famille, taille, couleur) et les marges viennent du thème (Theme.text). Le gras
 *   du thème est ignoré : dans un texte enrichi, le gras appartient au document.
 *
 * POSITIONS : un nombre de 0 à text.length ; une image compte pour un caractère.
 *   position : le curseur ; anchor : l'autre bout de la sélection ; selectionStart, selectionEnd : dans l'ordre.
 *
 * POUR LE PROGRAMME (readonly est ignoré) :
 *   - text (lecture), setText(text), clear(), toJSON(), fromJSON(json), document (à lire seulement)
 *
 * LES GESTES DE L'UTILISATEUR (ils respectent readonly, et peuvent tous être annulés) :
 *   - insertAtCursor(text), insertParagraph(), insertImage(url, width, height), deleteAtCursor(forward, word)
 *   - toggleBold(), toggleItalic(), toggleUnderline(), toggleStrike(), setColor(c), setSize(n), setFamily(f)
 *     Sans sélection, ils règlent le style du prochain caractère tapé.
 *   - setAlign('left' | 'center' | 'right'), setList('none' | 'bullet' | 'number'), setHeading(0 à 3), indent(), outdent()
 *   - copy(), cut(), paste(text), undo(), redo(), canUndo(), canRedo()
 *   - select(anchor, focus), selectAll(), getSelectedText(), currentStyle(), currentParagraphStyle()
 *   - moveColumn(n, extend, word), moveLine(n, extend), movePage(n, extend), moveHome(extend, whole), moveEnd(extend, whole)
 *   - onChange() : à remplacer ; appelée après chaque modification.
 *
 * CLAVIER : comme ControlText, plus Ctrl+B (gras), Ctrl+I (italique), Ctrl+U (souligné) ; dans une liste,
 * Tab et Maj+Tab changent le retrait, Entrée sur un élément vide sort de la liste.
 *
 * PRESSE-PAPIERS : le texte simple passe par ControlText.clipboard, partagé avec les champs de texte. La mise
 * en forme et les images sont gardées à part, dans Control : recoller le même texte les retrouve.
 */

const UNDO_LIMIT = 200;
const MERGE_DELAY = 1000;        // ms : des frappes plus rapprochées s'annulent ensemble
const MULTI_CLICK_DELAY = 400;
const MULTI_CLICK_DISTANCE = 4;
const BLINK = 530;
const AUTOSCROLL_DELAY = 50;
const AUTOSCROLL_STEP = 20;      // px par pas quand on glisse hors du champ
const SCROLLBAR_WIDTH = 4;
const SCROLLBAR_ZONE = 10;
const SCROLLBAR_MIN = 16;

export class ControlRichText extends Control {
    // Le dernier morceau copié avec sa mise en forme : { plain, fragment }, partagé par tous les champs enrichis.
    static #copied = null;

    #document = new RichDocument();
    #layout = null;
    #version = 0;           // augmente à chaque modification du document
    #laidOut = -1;          // la version de la dernière mise en page
    #layoutKey = null;
    #surface = false;       // une surface mesurait le texte à la dernière mise en page
    #position = 0;
    #anchor = 0;
    #rowEnd = false;        // le curseur est en fin de ligne repliée, et non au début de la suivante
    #lastX = 0;             // la colonne visée par les déplacements verticaux
    #typing = null;         // le style réglé pour le prochain caractère, ou null
    #scroll = 0;            // défilement vertical, en pixels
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
    get font(){ return this.Theme.text.font; }
    get margin(){ return this.Theme.text.margin; }

    tick(){
        super.tick();
        this.mouseDrag();
    }
    /** À remplacer : appelée après chaque modification du document. */
    onChange(){}

    // === MESURES ET MISE EN PAGE ===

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
    #measure(text, font){
        const paint = this.Paint;
        if(paint === null) return 0;
        const metrics = paint.measureText(text, font);
        return metrics ? metrics.width : 0;
    }
    maxScroll(){ return Math.max(0, this.#layout.height - this.rectangleText().height); }
    hasSelection(){ return this.#anchor !== this.#position; }
    caretVisible(){ return (Date.now() - this.#blink) % (2 * BLINK) < BLINK; }
    /** Où dessiner le curseur, dans le document : { line, x, top, height }. */
    caret(){
        this.layout();
        return this.#layout.caret(this.#position, this.#rowEnd);
    }
    /** La police d'un style de caractères dans un paragraphe (pour le dessin). */
    fontFor(style, paragraph){ return this.#layout.fontFor(style, paragraph); }
    /** L'abscisse d'une position dans une ligne affichée. */
    xOf(line, position){ return this.#layout.xOf(line, position); }
    /**
     * La barre de défilement, en coordonnées du contrôle, ou null si tout le document est visible :
     * { x, y, width, height } pour la piste, thumbY et thumbHeight pour la poignée.
     */
    scrollbarRectangle(){
        const max = this.maxScroll();
        if(max <= 0) return null;
        const size = this.Size;
        const border = this.Border;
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
    /** Met la mise en page à jour si le document, la largeur, la police ou l'interligne a changé. */
    layout(){
        const font = this.font;
        const width = this.rectangleText().width;
        // Sans surface, chaque largeur mesurée vaut 0 : on ne les garde pas quand la surface arrive.
        const surface = this.Paint !== null;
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

    // === CURSEUR ET SÉLECTION ===

    /**
     * Place le curseur. extend : garder l'autre bout de la sélection ; rowEnd : en fin de ligne repliée ;
     * keepX : garder la colonne visée ; reveal : faire défiler jusqu'au curseur. Le style réglé pour la
     * prochaine frappe est oublié : il ne vaut que là où on l'a réglé.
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
    /** Sélectionne tout, sans faire défiler. */
    selectAll(){
        this.#anchor = 0;
        this.#moveTo(this.#document.length, true, false, false, false);
    }
    /** Le texte sélectionné, sans mise en forme ; chaque image y compte pour un espace. */
    getSelectedText(){
        return this.#document.text.slice(this.selectionStart, this.selectionEnd).split(OBJECT).join(' ');
    }
    /** Le style du prochain caractère tapé (ou du premier caractère de la sélection). */
    currentStyle(){
        if(this.#typing !== null) return this.#typing;
        if(this.hasSelection()) return this.#document.runAt(this.selectionStart).style;
        return this.#document.styleAt(this.#position);
    }
    /** Le style du paragraphe du curseur. */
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
    /** Déplace le curseur de n lignes affichées, en gardant sa colonne à l'écran. */
    moveLine(n, extend = false){
        this.layout();
        const layout = this.#layout;
        const target = layout.lineOf(this.#position, this.#rowEnd) + n;
        if(target < 0){ this.#moveTo(0, extend, false, true); return; }
        if(target > layout.lines.length - 1){ this.#moveTo(this.#document.length, extend, false, true); return; }
        const hit = layout.positionInLine(target, this.#lastX);
        this.#moveTo(hit.position, extend, hit.rowEnd, true);
    }
    /** Déplace le curseur d'une hauteur de champ, vers le haut (n < 0) ou le bas. */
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
    /** Fait défiler de n pixels. Renvoie true si le défilement a changé. */
    scrollBy(pixels){
        this.layout();
        const before = this.#scroll;
        this.#scroll += pixels;
        this.#clampScroll();
        return this.#scroll !== before;
    }

    // === HISTORIQUE ===

    #snapshot(){ return { document: this.#document.snapshot(), anchor: this.#anchor, position: this.#position }; }
    /** Garde l'état d'avant une modification, sauf si elle prolonge la frappe précédente. */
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
     * La seule porte d'entrée des modifications : garde l'état d'avant, exécute action (qui modifie le
     * document et rend la nouvelle position du curseur, ou null pour garder la sélection), puis prévient.
     * typing : le style à garder pour la prochaine frappe.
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

    // === POUR LE PROGRAMME ===

    /** Remplace tout le document par un texte simple. Peut être annulé. */
    setText(text){
        return this.#change('set', () => {
            this.#document.splice(0, this.#document.length, this.#document.fragment(String(text).replace(/\r\n?/g, '\n').split(OBJECT).join('')));
            this.#document.setParagraphStyle(0, this.#document.paragraphCount - 1, () => ParagraphStyle.default);
            return this.#document.length;
        });
    }
    clear(){ return this.setText(""); }
    toJSON(){ return this.#document.toJSON(); }
    /** Charge un document enregistré par toJSON. L'historique est vidé ; une erreur laisse tout comme avant. */
    fromJSON(json){
        this.#document.fromJSON(json);
        this.#version++;
        this.#undo.length = 0;
        this.#redo.length = 0;
        this.#anchor = 0;
        this.#moveTo(0, false);
    }

    // === LES GESTES DE L'UTILISATEUR : LE TEXTE ===

    /** Remplace la sélection par un fragment, et rend la position après lui. */
    #replaceSelection(fragment){
        const start = this.selectionStart;
        this.#document.splice(start, this.selectionEnd, fragment);
        return start + fragment.text.length;
    }
    /** Insère du texte simple au curseur, à la place de la sélection, dans le style courant. */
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
     * Entrée : commence un nouveau paragraphe. Sur un élément de liste vide, sort de la liste ; à la fin
     * d'un titre, le paragraphe suivant redevient du texte normal.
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
    /** Insère une image au curseur, à la place de la sélection. */
    insertImage(url, width, height){
        if(this.readonly) return false;
        const image = RichDocument.image({ url, width, height });
        const style = this.currentStyle();
        return this.#change('image', () => this.#replaceSelection({ text: OBJECT, runs: [{ length: 1, style, image }], paragraphs: [] }));
    }
    /**
     * Supprime la sélection, ou sinon un caractère (word : un mot) avant le curseur, ou après si forward.
     * Retour arrière au début d'un élément de liste ou d'un paragraphe en retrait retire d'abord la liste, puis le retrait.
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

    // === LES GESTES DE L'UTILISATEUR : LA MISE EN FORME ===

    /** Applique un changement de style aux caractères sélectionnés ; sans sélection, au prochain caractère tapé. */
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
    /** Inverse un attribut : il est retiré si toute la sélection l'a déjà, mis sinon. */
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
    /** color : une couleur CSS, ou null pour celle du thème. */
    setColor(color){ return this.#styleSelection({ color }); }
    /** size : en pixels, ou null pour celle du thème. */
    setSize(size){ return this.#styleSelection({ size }); }
    /** family : une famille de police, ou null pour celle du thème. */
    setFamily(family){ return this.#styleSelection({ family }); }

    /** Change le style des paragraphes que touche la sélection. */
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
    /** Met les paragraphes en liste ; redemander la même liste la retire. */
    setList(list){
        const same = this.currentParagraphStyle().list === list;
        return this.#styleParagraphs(style => style.with({ list: same ? 'none' : list }));
    }
    setHeading(heading){ return this.#styleParagraphs(style => style.with({ heading })); }
    indent(){ return this.#styleParagraphs(style => style.indent < MAX_INDENT ? style.with({ indent: style.indent + 1 }) : style); }
    outdent(){ return this.#styleParagraphs(style => style.indent > 0 ? style.with({ indent: style.indent - 1 }) : style); }

    // === PRESSE-PAPIERS ===

    /** Copie la sélection : le texte simple dans le presse-papiers, la mise en forme à part. Renvoie le texte copié. */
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
     * Colle text (par défaut : le presse-papiers) à la place de la sélection. Si c'est le texte de la
     * dernière copie faite dans un champ enrichi, il est collé avec sa mise en forme et ses images.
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

    // === SOURIS ===

    /** La souris par rapport au coin du rectangle de texte. */
    #mouseText(){
        const inside = this.Mouse.position();
        return {
            x: inside.x - this.Border.left - this.margin.left,
            y: inside.y - this.Border.top - this.margin.top
        };
    }
    #overScrollbar(inside){
        const bar = this.scrollbarRectangle();
        return bar !== null && inside.x >= this.Size.width - this.Border.right - SCROLLBAR_ZONE && inside.x <= this.Size.width - this.Border.right
            && inside.y >= bar.y && inside.y <= bar.y + bar.height;
    }
    /** Le curseur de souris à afficher : la barre de texte au-dessus du texte, la flèche ailleurs. */
    mouseCursor(){
        if(this.form === null) return "default";
        this.layout();
        const inside = this.Mouse.position();
        if(this.#overScrollbar(inside)) return "default";
        const point = this.#mouseText();
        const rect = this.rectangleText();
        return point.x >= 0 && point.y >= 0 && point.x <= rect.width && point.y <= rect.height ? "text" : "default";
    }
    /** Appui du bouton gauche : place le curseur, ou saisit la barre de défilement. */
    mouseDown(){
        this.layout();
        const mouse = this.desktop.mouse;
        const inside = this.Mouse.position();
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
     * Suit un glisser en cours : étend la sélection (par caractère, par mot ou par paragraphe selon le clic
     * de départ) ou déplace la barre de défilement. Appelée à chaque mouvement et à chaque image ; le
     * glisser s'arrête dès que le bouton gauche n'est plus tenu.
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
            this.#scroll = span > 0 ? (this.Mouse.position().y - drag.grab - bar.y) / span * this.maxScroll() : 0;
            this.#clampScroll();
            return;
        }

        const point = this.#mouseText();
        const height = this.rectangleText().height;
        // Au-dessus ou au-dessous du texte : le champ défile, un pas à la fois.
        if(point.y < 0 || point.y > height){
            const now = Date.now();
            if(now - this.#autoScroll >= AUTOSCROLL_DELAY){
                this.#autoScroll = now;
                this.#scroll += point.y < 0 ? -AUTOSCROLL_STEP : AUTOSCROLL_STEP;
                this.#clampScroll();
            }
        }
        // Hors du champ, on vise la première ou la dernière ligne visible : le défilement ci-dessus fait le reste.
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
    /** La molette : fait défiler. Renvoie true si le champ s'en est servi (sinon la page défile). */
    wheelScroll(deltaY){
        if(deltaY === 0) return false;
        return this.scrollBy(deltaY);
    }

    // === CLAVIER ===

    /**
     * Le champ se sert-il de cette touche ? L'adaptateur du support s'en sert pour annuler l'effet que le
     * navigateur lui donnerait (Tab, Espace qui fait défiler, Ctrl+U…). keys : { key, shift, ctrl, alt, meta }.
     * Copier, couper et coller ne sont pas annulés : le support les envoie par son presse-papiers.
     * C'est le reflet de KeyboardRichText.keyDown : un raccourci ajouté là-bas doit l'être ici.
     * En lecture seule, seuls les déplacements, Échap et Ctrl+A servent.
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
        // Maj+Suppr coupe : c'est le presse-papiers.
        if(key === 'Delete') return edits && !keys.shift;
        if(key === 'Tab') return edits && this.acceptsTab;
        if(key === 'Backspace' || key === 'Enter') return edits;
        return edits && [...key].length === 1;
    }
}
