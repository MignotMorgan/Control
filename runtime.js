import { Dispatcher } from './dispatcher.js';

/**
 * L'adaptateur du navigateur : tous les événements que Control reçoit passent par ce fichier.
 *
 * Il écoute le pointeur (souris, doigt, stylet), le clavier, la molette, les dépôts et la perte du focus,
 * traduit chaque événement en un appel au répartiteur (dispatcher.js), et
 * applique sa réponse : annuler l'effet du navigateur, changer le curseur.
 * Il planifie aussi les images.
 *
 * Deux autres fichiers de Control parlent au navigateur : paint.js, qui crée le canvas et
 * y dessine, et theme.js, qui charge les images de fond. Pour un autre support, on remplace
 * ce fichier et on adapte ces deux-là.
 *
 * Pour les champs de texte, il apporte en plus ce que seul le navigateur sait faire :
 *   - le presse-papiers du système (copier, couper, coller) ;
 *   - les caractères composés : accents à touche morte (^ puis e), claviers à méthode de saisie, émojis ;
 *   - l'annulation des raccourcis du navigateur dont le champ se sert (Tab, Espace, Ctrl+U…).
 * Il ne connaît pas les contrôles : c'est le répartiteur qui dit si un champ de texte a le focus
 * (acceptsText), qui lui remet le texte (text, copy, cut, paste) et qui dit si une touche a servi (keyDown).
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

// Le bit de chaque bouton du navigateur dans e.buttons.
const BUTTON_BITS = { 0: 1, 1: 4, 2: 2 };

/** Les touches et modificateurs de l'événement, dans le format de Control. */
function keysOf(e){
    return { key: e.key, keyCode: e.keyCode ? e.keyCode : e.which,
        shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey,
        capslock: typeof e.getModifierState === 'function' ? e.getModifierState('CapsLock') : null };
}

/** Le curseur choisi par Control ; "" : celui de la page revient ; null : on n'y touche pas. */
function showCursor(cursor){
    if(cursor !== null) document.body.style.cursor = cursor;
}

// === SAISIE DE TEXTE ===

// Une zone de saisie invisible. Tant qu'un champ de texte de Control a le focus, c'est elle qui a le focus
// du navigateur : le navigateur y envoie alors les caractères composés et les événements du presse-papiers.
let input = null;
// Une touche morte (^, ¨…) vient d'être frappée : le caractère suivant arrivera composé, par la zone de saisie.
let dead = false;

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
    if(dispatcher.acceptsText()){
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
    if(text !== '') dispatcher.text(text);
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

function onCopy(e){
    if(!inputReady() || !e.clipboardData) return;
    const text = dispatcher.copy();
    // Rien à copier : le navigateur garde la main, et le presse-papiers n'est pas vidé.
    if(text === '') return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
}

function onCut(e){
    if(!inputReady() || !e.clipboardData) return;
    const text = dispatcher.cut();
    if(text === '') return;
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
}

function onPaste(e){
    if(!inputReady() || !e.clipboardData) return;
    // Un champ de texte l'a reçu : le navigateur ne doit pas l'écrire en plus dans la zone de saisie.
    if(dispatcher.paste(e.clipboardData.getData('text/plain'))) e.preventDefault();
}

// === ÉVÉNEMENTS ===

// La dernière position de la souris dans la fenêtre du navigateur, sans le
// défilement ; null avant le premier mouvement.
let lastClient = null;

// L'appui long d'un doigt ou d'un stylet vaut le bouton droit : sa durée, en millisecondes, et de combien
// de pixels le doigt peut trembler pendant ce temps.
const LONG_PRESS_DELAY = 500;
const LONG_PRESS_TOLERANCE = 10;

// Le pointeur (souris, doigt ou stylet) qui a un bouton enfoncé ou touche l'écran ; null : aucun.
// { id, type : 'mouse', 'touch' ou 'pen', x, y : où il a appuyé, timer : l'appui long attendu, long : il a eu lieu }
let pressed = null;

function press(e){
    pressed = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, timer: null, long: false };
    if((e.pointerType === 'touch' || e.pointerType === 'pen') && e.button === 0)
        pressed.timer = window.setTimeout(onLongPress, LONG_PRESS_DELAY);
}

/**
 * L'appui est terminé. Un doigt levé ne survole plus rien ; une souris ou un stylet, si.
 * Il l'est peut-être déjà : un contrôle qui ouvre une boîte de dialogue fait perdre le focus pendant l'appel.
 */
function release(){
    if(pressed === null) return;
    const touch = pressed.type === 'touch';
    stopLongPress();
    pressed = null;
    if(!touch) return;
    lastClient = null;
    dispatcher.pointerLeave();
}

function stopLongPress(){
    if(pressed.timer !== null) window.clearTimeout(pressed.timer);
    pressed.timer = null;
}

/** Le doigt n'a pas bougé depuis l'appui : il tient maintenant le bouton droit, jusqu'à ce qu'il se lève. */
function onLongPress(){
    pressed.timer = null;
    const current = pressed;
    current.long = dispatcher.longPress();
}

/** Control suit un seul pointeur à la fois : le deuxième doigt, ou la souris pendant un toucher, est ignoré. */
function ignored(e){
    return e.isPrimary === false || (pressed !== null && e.pointerId !== pressed.id);
}

function remember(e){
    lastClient = { clientX: e.clientX, clientY: e.clientY };
}

function onPointerMove(e){
    // Un doigt dont l'appui a été abandonné (perte du focus) glisse encore : il ne survole rien.
    if(ignored(e) || (pressed === null && e.pointerType === 'touch')) return;
    remember(e);
    // Un bouton enfoncé ou relâché pendant qu'un autre est tenu n'arrive pas par pointerdown ni pointerup,
    // mais par un pointermove dont button n'est pas -1.
    if(e.button in BUTTON_BITS && (pressed !== null || e.buttons & BUTTON_BITS[e.button])){
        if(e.buttons & BUTTON_BITS[e.button]){
            if(pressed === null) press(e);
            dispatcher.pointerDown(buttonOf(e), pageX(e), pageY(e));
        }
        else dispatcher.pointerUp(buttonOf(e), pageX(e), pageY(e));
        return;
    }
    let buttons = typeof e.buttons === 'number' ? e.buttons : null;
    if(pressed !== null){
        if(pressed.timer !== null && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > LONG_PRESS_TOLERANCE) stopLongPress();
        // Le navigateur dit toujours « bouton gauche » ; pour Control, c'est le droit.
        if(pressed.long) buttons = BUTTON_BITS[2];
    }
    showCursor(dispatcher.pointerMove(pageX(e), pageY(e), buttons));
    // Le relâchement a été perdu ; le répartiteur vient de le rattraper.
    if(pressed !== null && buttons === 0) release();
}

function onPointerDown(e){
    // Un autre pointeur principal du même type : le précédent est parti sans que son relâchement arrive.
    if(pressed !== null && e.isPrimary === true && e.pointerType === pressed.type && e.pointerId !== pressed.id) cancel();
    if(ignored(e)) return;
    press(e);
    remember(e);
    dispatcher.pointerDown(buttonOf(e), pageX(e), pageY(e));
    syncInput();
}

function onPointerUp(e){
    // Le relâchement d'un appui que Control n'a pas reçu, ou qu'il a déjà abandonné.
    if(pressed === null || ignored(e)) return;
    remember(e);
    // Même si un contrôle lève une erreur, l'appui est terminé : sinon tous les autres pointeurs seraient ignorés.
    try{
        dispatcher.pointerUp(pressed.long ? 'right' : buttonOf(e), pageX(e), pageY(e));
        // Le clavier virtuel ne s'ouvre que si la zone de saisie prend le focus pendant un geste : ici, pas à l'image suivante.
        syncInput();
    } finally {
        release();
    }
}

function cancel(){
    try{ dispatcher.pointerCancel(); }
    finally{ release(); }
}

/** Le système a repris le geste (appel, changement d'application…) : il n'y aura pas de relâchement. */
function onPointerCancel(e){
    if(pressed === null || ignored(e)) return;
    cancel();
}

/**
 * mousedown arrive après pointerdown (et, au doigt, après pointerup). Il ne sert qu'à annuler ce que le
 * navigateur ferait d'un appui sur un canvas de Control : le défilement automatique du bouton du milieu, et
 * le retrait du focus à la zone de saisie, qui fermerait le clavier virtuel.
 */
function onMouseDown(e){
    const onControl = e.target && e.target.className === 'control-canvas';
    if(e.button === 1 || (onControl && inputReady())) e.preventDefault();
}

// La page défile sous une souris immobile : sa position dans la page change
// sans pointermove. On la renvoie comme un mouvement, sans rien dire des
// boutons (null), pour que le survol, le curseur et un glisser en cours suivent.
function onScroll(){
    if(lastClient === null) return;
    showCursor(dispatcher.pointerMove(pageX(lastClient), pageY(lastClient), null));
}

function onBlur(){
    dispatcher.blur();
    release();
}

function onKeyDown(e){
    // Un champ de texte a le focus, et la zone de saisie aussi : le navigateur peut écrire pour nous.
    const ready = inputReady() && dispatcher.acceptsText();
    if(ready){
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
    // Le champ s'est servi de la touche : le navigateur ne doit pas s'en servir aussi.
    if(dispatcher.keyDown(keysOf(e)) && ready) e.preventDefault();
}

function onKeyUp(e){
    dispatcher.keyUp(keysOf(e));
}

function onWheel(e){
    // Le contrôle s'est servi de la molette : la page ne doit pas défiler en plus.
    if(dispatcher.wheel(e.deltaX, e.deltaY)) e.preventDefault();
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
    // dragleave arrive aussi en passant d'un élément de la page à un autre : relatedTarget est alors cet élément.
    // Seule la sortie de la page compte.
    if(e.relatedTarget) return;
    showCursor(dispatcher.dropLeave());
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

/** Branche Control sur la page : les écouteurs, la zone de saisie, puis la première image. */
function start(){
    createInput();
    window.document.addEventListener("pointermove", onPointerMove);
    window.document.addEventListener("pointerdown", onPointerDown);
    window.document.addEventListener("pointerup", onPointerUp);
    window.document.addEventListener("pointercancel", onPointerCancel);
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
}

// La page est peut-être déjà chargée (Control importé plus tard) : l'événement load ne viendrait plus.
if(document.readyState === 'complete') start();
else window.addEventListener("load", start);
