import { Core, Desktop } from './core.js';
import { Dispatcher } from './dispatcher.js';

/**
 * The browser adapter: every event Control receives goes through this file.
 *
 * It listens to the pointer (mouse, finger, pen), the keyboard, the wheel, drops and the loss of focus,
 * translates each event into a call to the dispatcher (dispatcher.js), and
 * applies its answer: cancel what the browser would do, change the cursor.
 * It also schedules the frames.
 *
 * Two other files of Control talk to the browser: paint.js, which creates the canvas and
 * draws on it, and theme.js, which loads the background images. For another host, replace
 * this file and adapt those two.
 *
 * For text fields, it also brings what only the browser can do:
 *   - the system clipboard (copy, cut, paste);
 *   - composed characters: accents typed with a dead key (^ then e), input methods, emoji;
 *   - cancelling the browser shortcuts the field uses (Tab, Space, Ctrl+U…).
 * It knows nothing about controls: the dispatcher says whether a text field has the focus
 * (acceptsText), hands it the text (text, copy, cut, paste) and says whether a key was used (keyDown).
 */

// The containers where a Control is started.
const containers = new Set();

/**
 * Starts Control in an element of the page; with no argument, on the whole page.
 *
 *     const app = start({ container: document.getElementById('editor') });
 *     const form = new FactoryForm(app.desktop).create(10, 10, 300, 200);
 *
 * Returns { desktop, stop }:
 *   - desktop: the desktop to create the windows in. A container has its own; the whole page has Core;
 *   - stop(): removes the listeners, stops the drawing and destroys the windows, without asking onClosing.
 *
 * The size, the border and the overflow of the container are set in the page. A container scaled
 * or rotated with CSS (transform), or placed in a shadow DOM, is not supported.
 */
export function start({ container = document.body } = {}){
    return startIn(container);
}

/**
 * What the browser keeps from one visit to the next, for this site: a screen written by Controls.toJSON, the place
 * of the windows… The values are plain JSON values. A browser that refuses to keep anything (private browsing,
 * no room left) loses them silently: get() then gives null.
 *   - get(key)        : the value, or null if there is none or if it cannot be read;
 *   - set(key, value) : keeps it; returns false if the browser refused;
 *   - remove(key)     : forgets it.
 */
export const storage = {
    get(key){
        try{
            const text = window.localStorage.getItem(key);
            return text === null ? null : JSON.parse(text);
        } catch { return null; }
    },
    set(key, value){
        try{
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch { return false; }
    },
    remove(key){
        try{ window.localStorage.removeItem(key); } catch { /* nothing to forget */ }
    }
};

/**
 * The files of the user, which a page cannot reach by itself: it hands one over, or asks for one.
 *   - save(name, text) : gives the text as a file to keep; the browser downloads it. Returns false if it cannot.
 *   - open(accept)     : asks the user for a file; a promise of { name, text }, or of null if none was chosen or
 *                        if it cannot be read. accept: the kinds offered, ".json,application/json" by default.
 *   - open('image/*', { dataURL: true }) : the same for what is not a text, an image: a promise of
 *                        { name, url, size }, url being the file itself as an address ("data:image/png;base64,…")
 *                        and size its weight in bytes.
 * Both must be called while the user acts (a click, a key): a browser refuses them otherwise.
 */
export const files = {
    save(name, text, type = 'application/json'){
        try{
            const url = URL.createObjectURL(new Blob([String(text)], { type }));
            const link = document.createElement('a');
            link.href = url;
            link.download = String(name);
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            // The browser reads the address after the click: it is given back a little later.
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            return true;
        } catch { return false; }
    },
    open(accept = '.json,application/json', { dataURL = false } = {}){
        return new Promise(resolve => {
            let input;
            try{
                input = document.createElement('input');
                input.type = 'file';
                input.accept = accept;
                input.style.display = 'none';
                input.addEventListener('change', async () => {
                    const file = input.files === null ? undefined : input.files[0];
                    input.remove();
                    if(file === undefined){ resolve(null); return; }
                    try{
                        if(!dataURL){ resolve({ name: file.name, text: await file.text() }); return; }
                        const reader = new FileReader();
                        reader.addEventListener('load', () => resolve(typeof reader.result === 'string' ? { name: file.name, url: reader.result, size: file.size } : null));
                        reader.addEventListener('error', () => resolve(null));
                        reader.readAsDataURL(file);
                    }
                    catch{ resolve(null); }
                });
                input.addEventListener('cancel', () => { input.remove(); resolve(null); });
                document.body.appendChild(input);
                input.click();
            } catch { resolve(null); }
        });
    }
};

function startIn(container){
    if(!container) throw new Error('start({ container }): the container is missing');
    if(containers.has(container)) throw new Error('start({ container }): Control is already started in this container');
    const desktop = container === document.body ? Core : new Desktop();

    const dispatcher = new Dispatcher(desktop);
    const whole = container === document.body;
    // Every listener is added with this signal: stop() removes them all at once.
    const listening = new AbortController();
    const { signal } = listening;
    let frameRequest = 0;

    /** One frame: Control draws it, then the next one is requested, even if this one threw an error. */
    function onFrame(){
        try{
            dispatcher.frame();
            syncInput();
        } finally {
            queueNewFrame();
        }
    }

    /** Asks the browser for the next frame. */
    function queueNewFrame(){
        if(!signal.aborted) frameRequest = window.requestAnimationFrame(onFrame);
    }

    // === TRANSLATION ===

    /** The position of the event from the corner of the container, scrolling included. For the whole page, these are page coordinates. */
    function localX(e){
        if(whole) return e.clientX + (document.documentElement.scrollLeft || window.pageXOffset || 0);
        return e.clientX - container.getBoundingClientRect().left - container.clientLeft + container.scrollLeft;
    }
    function localY(e){
        if(whole) return e.clientY + (document.documentElement.scrollTop || window.pageYOffset || 0);
        return e.clientY - container.getBoundingClientRect().top - container.clientTop + container.scrollTop;
    }

    /** Does this element of the page belong to this Control? It is in its container, and not in the smaller one of another. */
    function owns(element){
        if(!whole && !container.contains(element)) return false;
        for(const other of containers)
            if(other !== container && container.contains(other) && other.contains(element)) return false;
        return true;
    }

    /** The browser button (0, 1, 2) as a Control name. */
    function buttonOf(e){
        if (e.button === 0) return 'left';
        if (e.button === 1) return 'middle';
        if (e.button === 2) return 'right';
        return 'other';
    }

    // The bit of each browser button in e.buttons.
    const BUTTON_BITS = { 0: 1, 1: 4, 2: 2 };

    /** The keys and modifiers of the event, in Control's format. */
    function keysOf(e){
        return { key: e.key, keyCode: e.keyCode ? e.keyCode : e.which,
            shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey,
            repeat: e.repeat === true,
            capslock: typeof e.getModifierState === 'function' ? e.getModifierState('CapsLock') : null };
    }

    /** The cursor chosen by Control; "": the one of the page comes back; null: leave it alone. */
    function showCursor(cursor){
        if(cursor !== null) container.style.cursor = cursor;
    }

    // === TEXT INPUT ===

    // An invisible input area. While a text field of Control has the focus, this area has the browser
    // focus: the browser then sends it the composed characters and the clipboard events.
    let input = null;
    // A dead key (^, ¨…) was just pressed: the next character will come composed, through the input area.
    let dead = false;

    function createInput(){
        const element = document.createElement('textarea');
        // A host without a real input area: text fields work without it, with the keys alone.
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
        container.appendChild(input);
    }

    /** Does the input area have the browser focus? */
    function inputReady(){
        return input !== null && document.activeElement === input;
    }

    /** No element of the page (an <input> of the host page…) has the browser focus: the keys are for Control. */
    function pageIsFree(){
        const active = document.activeElement;
        return active === null || active === document.body || active === container || active === input;
    }

    /**
     * Gives the browser focus to the input area when a text field has the focus in Control,
     * and takes it back otherwise. It never takes it from another element of the page (an <input> of the host page).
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

    /** Sends the text field what the browser wrote in the input area, then empties it. */
    function flushInput(){
        const text = input.value;
        input.value = '';
        dead = false;
        if(text !== '') dispatcher.text(text);
    }

    function onInput(e){
        // During a composition the text is not final: compositionend will send it.
        if(e.isComposing) return;
        flushInput();
    }

    /** Does the key write a character? (AltGr is seen as Ctrl+Alt.) */
    function producesText(e){
        if(typeof e.key !== 'string' || [...e.key].length !== 1) return false;
        return !(e.ctrlKey || e.metaKey) || (e.ctrlKey && e.altKey);
    }

    /** Copy, cut or paste: the browser will send the copy, cut or paste event. */
    function isClipboardKey(e){
        if(typeof e.key !== 'string' || e.altKey) return false;
        const key = e.key.toLowerCase();
        if(e.ctrlKey || e.metaKey) return ((key === 'c' || key === 'x') && !e.shiftKey) || key === 'v' || (key === 'insert' && !e.shiftKey);
        return e.shiftKey && (key === 'insert' || key === 'delete');
    }

    function onCopy(e){
        if(!inputReady() || !e.clipboardData) return;
        const text = dispatcher.copy();
        // Nothing to copy: the browser keeps control, and the clipboard is not emptied.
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
        // A text field received it: the browser must not write it in the input area as well.
        if(dispatcher.paste(e.clipboardData.getData('text/plain'))) e.preventDefault();
    }

    // === EVENTS ===

    // The last mouse position in the browser window, without the
    // scrolling; null before the first move.
    let lastClient = null;

    // A long press with a finger or a pen acts as the right button: its duration, in milliseconds, and how many
    // pixels the finger may tremble meanwhile.
    const LONG_PRESS_DELAY = 500;
    const LONG_PRESS_TOLERANCE = 10;

    // The pointer (mouse, finger or pen) that holds a button down or touches the screen; null: none.
    // { id, type: 'mouse', 'touch' or 'pen', x, y: where it pressed, timer: the long press being waited for, long: it happened }
    let pressed = null;

    function press(e){
        pressed = { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, timer: null, long: false };
        if((e.pointerType === 'touch' || e.pointerType === 'pen') && e.button === 0)
            pressed.timer = window.setTimeout(onLongPress, LONG_PRESS_DELAY);
    }

    /**
     * The press is over. A lifted finger no longer hovers over anything; a mouse or a pen does.
     * It may already be over: a control that opens a dialog box loses the focus during the call.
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
        if(pressed === null) return;
        if(pressed.timer !== null) window.clearTimeout(pressed.timer);
        pressed.timer = null;
    }

    /** The finger has not moved since the press: it now holds the right button, until it is lifted. */
    function onLongPress(){
        pressed.timer = null;
        const current = pressed;
        current.long = dispatcher.longPress();
    }

    /** Control follows one pointer at a time: the second finger, or the mouse during a touch, is ignored. */
    function ignored(e){
        return e.isPrimary === false || (pressed !== null && e.pointerId !== pressed.id);
    }

    function remember(e){
        lastClient = { clientX: e.clientX, clientY: e.clientY };
    }

    function onPointerMove(e){
        // A finger whose press was abandoned (focus lost) is still sliding: it hovers over nothing.
        if(ignored(e) || (pressed === null && e.pointerType === 'touch')) return;
        if(pressed === null && !owns(e.target)){
            // The mouse goes elsewhere in the page. A gesture started here, however, is followed everywhere.
            if(lastClient !== null){ lastClient = null; dispatcher.pointerLeave(); }
            return;
        }
        remember(e);
        // A button pressed or released while another is held does not come as pointerdown or pointerup,
        // but as a pointermove whose button is not -1.
        if(e.button in BUTTON_BITS && (pressed !== null || e.buttons & BUTTON_BITS[e.button])){
            if(e.buttons & BUTTON_BITS[e.button]){
                if(pressed === null) press(e);
                dispatcher.pointerDown(buttonOf(e), localX(e), localY(e));
            }
            else dispatcher.pointerUp(buttonOf(e), localX(e), localY(e));
            return;
        }
        let buttons = typeof e.buttons === 'number' ? e.buttons : null;
        if(pressed !== null){
            if(pressed.timer !== null && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > LONG_PRESS_TOLERANCE) stopLongPress();
            // The browser still says "left button"; for Control, it is the right one.
            if(pressed.long) buttons = BUTTON_BITS[2];
        }
        showCursor(dispatcher.pointerMove(localX(e), localY(e), buttons));
        // The release was lost; the dispatcher has just made up for it.
        if(pressed !== null && buttons === 0) release();
    }

    function onPointerDown(e){
        // Another primary pointer of the same type: the previous one left without its release ever coming.
        if(pressed !== null && e.isPrimary === true && e.pointerType === pressed.type && e.pointerId !== pressed.id) cancel();
        if(ignored(e)) return;
        if(!owns(e.target)){
            // A press elsewhere in the page: the keys no longer go to this Control.
            desktop.focus = null;
            syncInput();
            return;
        }
        menuKey = false;
        press(e);
        remember(e);
        dispatcher.pointerDown(buttonOf(e), localX(e), localY(e));
        syncInput();
    }

    function onPointerUp(e){
        // The release of a press that Control did not receive, or has already abandoned.
        if(pressed === null || ignored(e)) return;
        remember(e);
        // Even if a control throws an error, the press is over: otherwise every other pointer would be ignored.
        try{
            dispatcher.pointerUp(pressed.long ? 'right' : buttonOf(e), localX(e), localY(e));
            // The virtual keyboard only opens if the input area takes the focus during a gesture: here, not at the next frame.
            syncInput();
        } finally {
            release();
        }
    }

    function cancel(){
        try{ dispatcher.pointerCancel(); }
        finally{ release(); }
    }

    /** The system took over the gesture (call, application switch…): there will be no release. */
    function onPointerCancel(e){
        if(pressed === null || ignored(e)) return;
        cancel();
    }

    /**
     * mousedown comes after pointerdown (and, with a finger, after pointerup). It is only used to cancel what the
     * browser would do with a press on a Control canvas: the automatic scrolling of the middle button, and
     * taking the focus away from the input area, which would close the virtual keyboard.
     */
    function onMouseDown(e){
        const onControl = e.target && e.target.className === 'control-canvas';
        if(e.button === 1 || (onControl && inputReady())) e.preventDefault();
    }

    // The page scrolls under a still mouse: its position in the page changes
    // without a pointermove. It is sent again as a move, saying nothing about the
    // buttons (null), so that the hover, the cursor and a drag in progress follow.
    function onScroll(){
        if(lastClient === null) return;
        showCursor(dispatcher.pointerMove(localX(lastClient), localY(lastClient), null));
    }

    function onBlur(){
        dispatcher.blur();
        release();
    }

    // The Menu key, or Shift+F10, has just opened a menu of Control: the browser must not open its own as well.
    let menuKey = false;
    function onContextMenu(e){
        if(!menuKey) return;
        menuKey = false;
        e.preventDefault();
    }

    function onKeyDown(e){
        menuKey = false;
        // A text field has the focus, and so does the input area: the browser can write for us.
        const ready = inputReady() && dispatcher.acceptsText();
        if(ready){
            // A composition is in progress (input method): its keys are not for the field.
            if(e.isComposing || e.key === 'Process' || e.keyCode === 229) return;
            if(e.key === 'Dead'){ dead = true; return; }
            // The browser will send copy, cut or paste: that is when the field is served.
            if(isClipboardKey(e)) return;
            if(dead && !['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)){
                dead = false;
                // After a dead key, the composed character (ê) comes through the input area, not through this key (e).
                if(producesText(e)) return;
            }
        }
        // A control without text (a button): its keys are cancelled, unless an element of the page has the browser focus.
        const free = !dispatcher.acceptsText() && pageIsFree();
        // A field of the page has the focus: Space or Enter write in it, without also triggering the Control button.
        if(!free && !dispatcher.acceptsText() && dispatcher.acceptsKey(keysOf(e))) return;
        // The control used the key: the browser must not use it as well.
        const used = dispatcher.keyDown(keysOf(e)) && (ready || free);
        if(used) e.preventDefault();
        menuKey = used && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey));
    }

    function onKeyUp(e){
        dispatcher.keyUp(keysOf(e));
    }

    function onWheel(e){
        if(!owns(e.target)) return;
        // The control used the wheel: the page must not scroll as well.
        if(dispatcher.wheel(e.deltaX, e.deltaY)) e.preventDefault();
    }

    function onDragEnter(e){
        if(!owns(e.target)) return;
        e.preventDefault();
        showCursor(dispatcher.dropEnter(localX(e), localY(e)));
    }

    function onDragOver(e){
        if(!owns(e.target)) return;
        e.preventDefault();
        showCursor(dispatcher.dropOver(localX(e), localY(e)));
    }

    function onDragLeave(e){
        if(!owns(e.target)) return;
        e.preventDefault();
        // dragleave also comes when passing from one element of the page to another: relatedTarget is then that element.
        // Only leaving the container counts.
        if(e.relatedTarget && owns(e.relatedTarget)) return;
        showCursor(dispatcher.dropLeave());
    }

    function onDrop(e){
        if(!owns(e.target)) return;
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
        showCursor(dispatcher.drop(localX(e), localY(e), data));
    }

    // === START AND STOP ===

    // The windows are placed from the corner of the container: it must be their reference.
    const placed = !whole && getComputedStyle(container).position === 'static';
    if(placed) container.style.position = 'relative';
    desktop.container = whole ? null : container;
    // What is visible: the window of the browser, or the inside of the container; counted like the positions.
    desktop.area = () => whole
        ? { x: document.documentElement.scrollLeft || window.pageXOffset || 0, y: document.documentElement.scrollTop || window.pageYOffset || 0,
            width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
        : { x: container.scrollLeft, y: container.scrollTop, width: container.clientWidth, height: container.clientHeight };
    containers.add(container);
    createInput();
    window.document.addEventListener("pointermove", onPointerMove, { signal });
    window.document.addEventListener("pointerdown", onPointerDown, { signal });
    window.document.addEventListener("pointerup", onPointerUp, { signal });
    window.document.addEventListener("pointercancel", onPointerCancel, { signal });
    window.document.addEventListener("mousedown", onMouseDown, { signal });
    window.document.addEventListener("copy", onCopy, { signal });
    window.document.addEventListener("cut", onCut, { signal });
    window.document.addEventListener("paste", onPaste, { signal });
    window.addEventListener("keydown", onKeyDown, { signal });
    window.addEventListener("keyup", onKeyUp, { signal });
    window.addEventListener("contextmenu", onContextMenu, { signal });
    // passive: false, otherwise the browser ignores preventDefault on the wheel.
    window.addEventListener("wheel", onWheel, { passive: false, signal });
    window.addEventListener("dragenter", onDragEnter, { signal });
    window.addEventListener("dragover", onDragOver, { signal });
    window.addEventListener("dragleave", onDragLeave, { signal });
    window.addEventListener("drop", onDrop, { signal });
    window.addEventListener("blur", onBlur, { signal });
    // capture: the scrolling of an element that contains the container does not bubble up to window.
    window.addEventListener("scroll", onScroll, { signal, capture: !whole });
    queueNewFrame();

    function stop(){
        if(signal.aborted) return;
        listening.abort();
        window.cancelAnimationFrame(frameRequest);
        stopLongPress();
        containers.delete(container);
        if(input !== null) input.remove();
        container.style.cursor = '';
        if(placed) container.style.position = '';
        delete desktop.area;
        for(const form of desktop.controls.slice()) form.dispose();
        desktop.reset();
    }

    return { desktop, stop };
}
