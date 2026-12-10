import { Dispatcher } from './dispatcher.js';

/**
 * L'adaptateur du navigateur : le seul fichier de Control qui parle au navigateur.
 *
 * Il écoute la souris, le clavier, la molette, les dépôts et la perte du focus,
 * traduit chaque événement en un appel au répartiteur (dispatcher.js), et
 * applique sa réponse : annuler l'effet du navigateur, changer le curseur.
 * Il planifie aussi les images. Pour un autre support, on remplace ce fichier.
 */
const dispatcher = new Dispatcher();

function cjsLoop(){
    try{
        dispatcher.frame();
    } finally {
        queueNewFrame();
    }
}

let cjs_loop = -1;
function queueNewFrame(){
    if (window.requestAnimationFrame)
        cjs_loop = window.requestAnimationFrame(cjsLoop);
    else if (window.msRequestAnimationFrame)
        cjs_loop = window.msRequestAnimationFrame(cjsLoop);
    else if (window.webkitRequestAnimationFrame)
        cjs_loop = window.webkitRequestAnimationFrame(cjsLoop);
    else if (window.mozRequestAnimationFrame)
        cjs_loop = window.mozRequestAnimationFrame(cjsLoop);
    else if (window.oRequestAnimationFrame)
        cjs_loop = window.oRequestAnimationFrame(cjsLoop);
    else {
        queueNewFrame = function() { }
        cjs_loop = window.setInterval(cjsLoop, 16.7);
    }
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

// === ÉVÉNEMENTS ===

// La dernière position de la souris dans la fenêtre du navigateur, sans le
// défilement ; null avant le premier mouvement.
let lastClient = null;

function onMouseMove(e){
    lastClient = { clientX: e.clientX, clientY: e.clientY };
    const buttons = typeof e.buttons === 'number' ? e.buttons : null;
    showCursor(dispatcher.pointerMove(pageX(e), pageY(e), buttons));
}

function onMouseDown(e){
    if(dispatcher.pointerDown(buttonOf(e))) e.preventDefault();
}

function onMouseUp(e){
    dispatcher.pointerUp(buttonOf(e));
}

// La page défile sous une souris immobile : sa position dans la page change
// sans mousemove. On la renvoie comme un mouvement, sans rien dire des
// boutons (null), pour que le survol, le curseur et un glisser en cours suivent.
function onScroll(){
    if(lastClient === null) return;
    showCursor(dispatcher.pointerMove(pageX(lastClient), pageY(lastClient), null));
}

function onBlur(){
    dispatcher.blur();
}

function onKeyDown(e){
    dispatcher.keyDown(keysOf(e));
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
    window.document.addEventListener("mousemove", onMouseMove);
    window.document.addEventListener("mouseup", onMouseUp);
    window.document.addEventListener("mousedown", onMouseDown);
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
