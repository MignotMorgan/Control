import { Dispatcher } from './dispatcher.js';
import { Core } from './core.js';

/**
 * L'adaptateur du navigateur : le seul fichier de Control qui parle au navigateur.
 *
 * Il écoute la souris, le clavier, la molette, les dépôts et la perte du focus,
 * traduit chaque événement en un appel au répartiteur (dispatcher.js), et
 * applique sa réponse : annuler l'effet du navigateur, changer le curseur.
 * Il planifie aussi les images. Pour un autre support, on remplace ce fichier.
 *
 * Pour les champs de texte, il apporte en plus ce que seul le navigateur sait faire :
 *   - le presse-papiers du système (copier, couper, coller) ;
 *   - les caractères composés : accents à touche morte (^ puis e), claviers à méthode de saisie, émojis ;
 *   - l'annulation des raccourcis du navigateur dont le champ se sert (Tab, Espace, Ctrl+U…) ;
 *   - le curseur de souris que demande le contrôle survolé.
 * Un « champ de texte » est ici le contrôle qui a le focus, s'il a les méthodes insertAtCursor(text)
 * et paste(text). Deux méthodes facultatives sont lues si le contrôle les a :
 *   - acceptsKey(keys) sur le contrôle qui a le focus : true si le champ se sert de la touche ;
 *   - mouseCursor() sur le contrôle survolé : le curseur à afficher ('text', 'default'…).
 */
const dispatcher = new Dispatcher();

/** Une image : Control la dessine, puis on demande la suivante, même si celle-ci a levé une erreur. */
function onFrame(){
    try{
        dispatcher.frame();
        syncInput();
    } finally {
        queueNewFrame();
    }
}

/** Demande la prochaine image au navigateur. */
function queueNewFrame(){
    window.requestAnimationFrame(onFrame);
}

// === TRADUCTION ===

/** La position de l'événement en coordonnées de page : la fenêtre plus le défilement. */
function pageX(e){ return e.clientX + (document.documentElement.scrollLeft || window.pageXOffset || 0); }
function pageY(e){ return e.clientY + (document.documentElement.scrollTop || window.pageYOffset || 0); }

/** Le bouton du navigateur (0, 1, 2) en nom de Control. */
function buttonOf(e){
    if (e.button === 0) return 'left';
    if (e.button === 1) return 'middle';
    if (e.button === 2) return 'right';
    return 'other';
}

/** Les touches et modificateurs de l'événement, dans le format de Control. */
function keysOf(e){
    return { key: e.key, keyCode: e.keyCode ? e.keyCode : e.which,
        shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey };
}

/** Le curseur choisi par Control ; null : on n'y touche pas. */
function showCursor(cursor){
    if(cursor !== null) document.body.style.cursor = cursor;
}

/** Quand Control ne demande rien de particulier ('default'), le contrôle survolé peut choisir son curseur. */
function cursorOf(cursor){
    if(cursor !== 'default') return cursor;
    const hover = Core.mousehover.control;
    if(hover === null || hover === undefined || typeof hover.mouseCursor !== 'function') return cursor;
    return hover.mouseCursor();
}

// === SAISIE DE TEXTE ===

// Une zone de saisie invisible. Tant qu'un champ de texte de Control a le focus, c'est elle qui a le focus
// du navigateur : le navigateur y envoie alors les caractères composés et les événements du presse-papiers.
let input = null;
// Une touche morte (^, ¨…) vient d'être frappée : le caractère suivant arrivera composé, par la zone de saisie.
let dead = false;

/** Le champ de texte qui a le focus dans Control, ou null. */
function textTarget(){
    const focus = Core.focus;
    if(focus === null || focus === undefined) return null;
    return typeof focus.insertAtCursor === 'function' && typeof focus.paste === 'function' ? focus : null;
}

function createInput(){
    const element = document.createElement('textarea');
    // Un support sans vraie zone de saisie : les champs de texte marchent sans elle, par les touches seules.
    if(typeof element.addEventListener !== 'function' || typeof element.focus !== 'function') return;
    input = element;
    input.tabIndex = -1;
    input.ariaHidden = 'true';
    input.autocomplete = 'off';
    input.autocapitalize = 'off';
    input.spellcheck = false;
    Object.assign(input.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', padding: '0',
        border: '0', margin: '0', opacity: '0', resize: 'none', overflow: 'hidden', pointerEvents: 'none' });
    input.addEventListener('input', onInput);
    input.addEventListener('compositionend', flushInput);
    document.body.appendChild(input);
}

/** La zone de saisie a-t-elle le focus du navigateur ? */
function inputReady(){
    return input !== null && document.activeElement === input;
}

/**
 * Donne le focus du navigateur à la zone de saisie quand un champ de texte a le focus dans Control,
 * et le lui retire sinon. Elle ne le prend jamais à un autre élément de la page (un <input> de l'hôte).
 */
function syncInput(){
    if(input === null) return;
    const active = document.activeElement;
    if(textTarget() !== null){
        if(active === null || active === document.body) input.focus({ preventScroll: true });
    } else if(active === input){
        input.blur();
    }
}

/** Envoie au champ de texte ce que le navigateur a écrit dans la zone de saisie, puis la vide. */
function flushInput(){
    const text = input.value;
    input.value = '';
    dead = false;
    const target = textTarget();
    if(text !== '' && target !== null) target.insertAtCursor(text);
}

function onInput(e){
    // Pendant une composition, le texte n'est pas définitif : compositionend l'enverra.
    if(e.isComposing) return;
    flushInput();
}

/** La touche écrit-elle un caractère ? (AltGr est vu comme Ctrl+Alt.) */
function producesText(e){
    if(typeof e.key !== 'string' || [...e.key].length !== 1) return false;
    return !(e.ctrlKey || e.metaKey) || (e.ctrlKey && e.altKey);
}

/** Copier, couper ou coller : le navigateur enverra l'événement copy, cut ou paste. */
function isClipboardKey(e){
    if(typeof e.key !== 'string' || e.altKey) return false;
    const key = e.key.toLowerCase();
    if(e.ctrlKey || e.metaKey) return ((key === 'c' || key === 'x') && !e.shiftKey) || key === 'v' || (key === 'insert' && !e.shiftKey);
    return e.shiftKey && (key === 'insert' || key === 'delete');
}

/** Le champ se sert-il de cette touche ? Il le dit par acceptsKey ; sinon, les touches d'un champ de texte. */
function usesKey(target, keys){
    if(typeof target.acceptsKey === 'function') return target.acceptsKey(keys) === true;
    const key = keys.key;
    if(typeof key !== 'string' || key.length === 0) return false;
    if((keys.ctrl || keys.meta) && !keys.alt)
        return ['a', 'z', 'y'].includes(key.toLowerCase()) || ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Delete'].includes(key);
    if(keys.alt && !keys.ctrl) return false;
    return [...key].length === 1
        || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', 'Backspace', 'Delete', 'Enter', 'Tab'].includes(key);
}

function onCopy(e){
    const target = textTarget();
    if(target === null || !inputReady() || !e.clipboardData || typeof target.copy !== 'function') return;
    const text = target.copy();
    if(typeof text !== 'string' || text === '') return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
}

function onCut(e){
    const target = textTarget();
    if(target === null || !inputReady() || !e.clipboardData || typeof target.cut !== 'function') return;
    const text = target.cut();
    if(typeof text !== 'string' || text === '') return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
}

function onPaste(e){
    const target = textTarget();
    if(target === null || !inputReady() || !e.clipboardData) return;
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    if(text !== '') target.paste(text);
}

// === ÉVÉNEMENTS ===

// La dernière position de la souris dans la fenêtre du navigateur, sans le
// défilement ; null avant le premier mouvement.
let lastClient = null;

function onMouseMove(e){
    lastClient = { clientX: e.clientX, clientY: e.clientY };
    const buttons = typeof e.buttons === 'number' ? e.buttons : null;
    showCursor(cursorOf(dispatcher.pointerMove(pageX(e), pageY(e), buttons)));
}

function onMouseDown(e){
    if(dispatcher.pointerDown(buttonOf(e))) e.preventDefault();
    syncInput();
}

function onMouseUp(e){
    dispatcher.pointerUp(buttonOf(e));
}

// La page défile sous une souris immobile : sa position dans la page change
// sans mousemove. On la renvoie comme un mouvement, sans rien dire des
// boutons (null), pour que le survol, le curseur et un glisser en cours suivent.
function onScroll(){
    if(lastClient === null) return;
    showCursor(cursorOf(dispatcher.pointerMove(pageX(lastClient), pageY(lastClient), null)));
}

function onBlur(){
    dispatcher.blur();
}

function onKeyDown(e){
    // Un champ de texte a le focus, et la zone de saisie aussi : le navigateur peut écrire pour nous.
    const target = inputReady() ? textTarget() : null;
    if(target !== null){
        // Une composition est en cours (méthode de saisie) : ses touches ne sont pas pour le champ.
        if(e.isComposing || e.key === 'Process' || e.keyCode === 229) return;
        if(e.key === 'Dead'){ dead = true; return; }
        // Le navigateur enverra copy, cut ou paste : c'est là que le champ est servi.
        if(isClipboardKey(e)) return;
        if(dead && !['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)){
            dead = false;
            // Après une touche morte, le caractère composé (ê) arrive par la zone de saisie, pas par cette touche (e).
            if(producesText(e)) return;
        }
    }
    const keys = keysOf(e);
    dispatcher.keyDown(keys);
    // Le champ s'est servi de la touche : le navigateur ne doit pas s'en servir aussi.
    if(target !== null && usesKey(target, keys)) e.preventDefault();
}

function onKeyUp(e){
    dispatcher.keyUp(keysOf(e));
}

function onWheel(e){
    let deltaX = 0;
    let deltaY = 0;
    if('deltaY' in e || 'deltaX' in e){
        deltaX = e.deltaX || 0;
        deltaY = e.deltaY || 0;
    } else if('wheelDelta' in e){
        deltaY = -e.wheelDelta;
    } else if('detail' in e){
        deltaY = e.detail * 16;
    }
    // Le contrôle s'est servi de la molette : la page ne doit pas défiler en plus.
    if(dispatcher.wheel(deltaX, deltaY)) e.preventDefault();
}

function onDragEnter(e){
    e.preventDefault();
    showCursor(dispatcher.dropEnter(pageX(e), pageY(e)));
}

function onDragOver(e){
    e.preventDefault();
    showCursor(dispatcher.dropOver(pageX(e), pageY(e)));
}

function onDragLeave(e){
    e.preventDefault();
    showCursor(dispatcher.dropLeave(pageX(e), pageY(e)));
}

function onDrop(e){
    e.preventDefault();
    let data = null;
    try{
        if(e.dataTransfer){
            data = {
                text: e.dataTransfer.getData('text') || e.dataTransfer.getData('text/plain') || "",
                files: (e.dataTransfer.files && e.dataTransfer.files.length) ? e.dataTransfer.files : null
            };
        }
    }catch(err){ }
    showCursor(dispatcher.drop(pageX(e), pageY(e), data));
}

window.addEventListener("load", () => {
    createInput();
    window.document.addEventListener("mousemove", onMouseMove);
    window.document.addEventListener("mouseup", onMouseUp);
    window.document.addEventListener("mousedown", onMouseDown);
    window.document.addEventListener("copy", onCopy);
    window.document.addEventListener("cut", onCut);
    window.document.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    // passive: false, sinon le navigateur ignore preventDefault sur la molette.
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("blur", onBlur);
    window.addEventListener("scroll", onScroll);
    queueNewFrame();
});
