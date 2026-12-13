// A value that always differs from itself: recorded in a frame, it has it repainted every time.
const ALWAYS_CHANGED = NaN;

/**
 * The painter of a window: what the controls call to draw.
 *
 * It does not paint right away. Between begin() and end(), each drawing order is recorded and compared with the one
 * of the previous frame; at end(), the frame is only painted if it differs. A still window thus costs
 * nothing but the comparison. Outside a frame, an order is painted right away.
 *
 * A surface (the canvas, or another) extends this class and provides the painting itself: the render…
 * methods, and those that do not draw (move, resize, measureText, reset, dispose, open, close).
 * It tells through invalidate() when it was cleared, and through direct() when something else paints on it.
 */
export class Paint {
    // The orders of the frame, flat: the number of values, the name of the render… method, then the values.
    // The list is reused from one frame to the next: the current frame is written over the previous one.
    #orders = [];
    #count = 0;
    // The current frame differs from the painted one.
    #changed = true;
    #recording = false;

    /** A frame begins: the drawing orders are recorded, no longer painted. */
    begin(){
        this.#recording = true;
        this.#count = 0;
    }
    /** The frame is over: it is painted if it differs from the previous one. */
    end(){
        if(!this.#recording) return;
        this.#recording = false;
        if(this.#orders.length !== this.#count){ this.#orders.length = this.#count; this.#changed = true; }
        if(!this.#changed) return;
        this.#changed = false;
        // A paint that fails will be done again at the next frame.
        try{ this.#replay(); }
        catch(error){ this.#changed = true; throw error; }
    }
    /** The surface no longer shows the recorded frame (cleared, resized…): the next frame will be painted. */
    invalidate(){
        this.#changed = true;
    }
    /**
     * Someone is going to paint on the surface without the drawing orders: what is already recorded is
     * painted, and the rest of the frame is painted right away, order by order.
     */
    direct(){
        if(!this.#recording) return;
        this.#recording = false;
        this.#changed = true;
        this.#replay();
    }
    /**
     * What changes when the content of the image changes (its address, for instance): recorded with it.
     * Knowing nothing about it, it is considered as always changed.
     */
    imageVersion(image){ return ALWAYS_CHANGED; }

    /** Records a drawing order; outside a frame, paints it. */
    #draw(name, ...values){
        if(!this.#recording){
            this.#changed = true;
            this[name](...values);
            return;
        }
        const orders = this.#orders;
        let at = this.#count;
        if(orders[at] !== values.length){ orders[at] = values.length; this.#changed = true; }
        at++;
        if(orders[at] !== name){ orders[at] = name; this.#changed = true; }
        at++;
        for(let i = 0; i < values.length; i++, at++)
            if(orders[at] !== values[i]){ orders[at] = values[i]; this.#changed = true; }
        this.#count = at;
    }
    /** Paints the recorded orders. */
    #replay(){
        const orders = this.#orders;
        const count = this.#count;
        for(let at = 0; at < count;){
            const length = orders[at];
            this[orders[at + 1]](...orders.slice(at + 2, at + 2 + length));
            at += length + 2;
        }
    }

    // === THE DRAWING ORDERS: what the controls call ===

    clear(){ this.#draw('renderClear'); }
    strokeRectangle(x, y, width, height, color = 'black', lineWidth = 1){ this.#draw('renderStrokeRectangle', x, y, width, height, color, lineWidth); }
    fillRectangle(x, y, width, height, color = 'black'){ this.#draw('renderFillRectangle', x, y, width, height, color); }
    drawLine(x1, y1, x2, y2, color = 'black', lineWidth = 1){ this.#draw('renderLine', x1, y1, x2, y2, color, lineWidth); }
    /** font: { family, size, style, color }; without it, the font of the surface. It is recorded value by value: changing it is noticed. */
    drawText(x, y, text, font){
        if(!text) return;
        if(font === undefined) this.#draw('renderText', x, y, text);
        else this.#draw('renderText', x, y, text, font.style, font.size, font.family, font.color);
    }
    /** options: { color, lineWidth, dash: the lengths of the dashes, dashOffset }. */
    strokeRectangleStyled(x, y, width, height, options = {}){
        const { color = 'black', lineWidth = 2, dash = [], dashOffset = 0 } = options;
        this.#draw('renderStrokeRectangleStyled', x, y, width, height, color, lineWidth, dashOffset, ...dash);
    }
    /** What fn draws is drawn with this opacity (0 to 1). */
    withAlpha(alpha, fn){
        this.#draw('renderAlpha', alpha);
        try{ fn(); }
        finally{ this.#draw('renderAlphaEnd'); }
    }
    /** What fn draws is clipped to the rectangle. */
    clipRectangle(x, y, width, height, fn){
        this.#draw('renderClip', x, y, width, height);
        try{ if(typeof fn === 'function') fn(); }
        finally{ this.#draw('renderClipEnd'); }
    }
    drawImage(image, x, y, width, height){ this.#draw('renderImage', image, x, y, width, height, this.imageVersion(image)); }
    /** Draws the part (sx, sy, sWidth, sHeight) of the image, in image pixels, in the rectangle (x, y, width, height). */
    drawImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){ this.#draw('renderImagePart', image, sx, sy, sWidth, sHeight, x, y, width, height, this.imageVersion(image)); }

    // === THE PAINTING: what a surface provides ===

    renderClear(){ throw new Error('Paint.renderClear() must be implemented by the subclass'); }
    renderStrokeRectangle(x, y, width, height, color, lineWidth){ throw new Error('Paint.renderStrokeRectangle(...) must be implemented by the subclass'); }
    renderFillRectangle(x, y, width, height, color){ throw new Error('Paint.renderFillRectangle(...) must be implemented by the subclass'); }
    renderLine(x1, y1, x2, y2, color, lineWidth){ throw new Error('Paint.renderLine(...) must be implemented by the subclass'); }
    /** Without style, size, family or color: the font of the surface. */
    renderText(x, y, text, style, size, family, color){ throw new Error('Paint.renderText(...) must be implemented by the subclass'); }
    renderStrokeRectangleStyled(x, y, width, height, color, lineWidth, dashOffset, ...dash){ throw new Error('Paint.renderStrokeRectangleStyled(...) must be implemented by the subclass'); }
    /** The opacity of what follows, until renderAlphaEnd(), which restores the previous one. */
    renderAlpha(alpha){ throw new Error('Paint.renderAlpha(alpha) must be implemented by the subclass'); }
    renderAlphaEnd(){ throw new Error('Paint.renderAlphaEnd() must be implemented by the subclass'); }
    /** What follows is clipped to the rectangle, until renderClipEnd(). */
    renderClip(x, y, width, height){ throw new Error('Paint.renderClip(x, y, width, height) must be implemented by the subclass'); }
    renderClipEnd(){ throw new Error('Paint.renderClipEnd() must be implemented by the subclass'); }
    renderImage(image, x, y, width, height){ throw new Error('Paint.renderImage(...) must be implemented by the subclass'); }
    renderImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){ throw new Error('Paint.renderImagePart(...) must be implemented by the subclass'); }

    move(x, y){ throw new Error('Paint.move(x, y) must be implemented by the subclass'); }
    resize(width, height){ throw new Error('Paint.resize(width, height) must be implemented by the subclass'); }
    measureText(text, font){ throw new Error('Paint.measureText(text, font) must be implemented by the subclass'); }
    reset(){ throw new Error('Paint.reset() must be implemented by the subclass'); }
    dispose(){ throw new Error('Paint.dispose() must be implemented by the subclass'); }
    /** Shows the surface, in the foreground. */
    open(){ throw new Error('Paint.open() must be implemented by the subclass'); }
    /** Hides the surface, without releasing it. */
    close(){ throw new Error('Paint.close() must be implemented by the subclass'); }
}

export class PaintCanvas extends Paint {
    /** The highest density followed: beyond it, the canvas keeps this density and the browser stretches it. */
    static maxDensity = 2;

    // The requested size, in page pixels (CSS), and the density the canvas was sized for.
    #width;
    #height;
    #density = 0;
    #container;
    #context = null;
    // The opacities to restore, one per withAlpha in progress, and the number of clips in progress.
    #alphas = [];
    #clips = 0;
    // A font of the page has finished loading: the same text is no longer painted the same.
    #onFontsLoaded = () => this.invalidate();
    // The browser gives back a context it had lost: it is empty and brand new.
    #onContextRestored = () => { if(this.canvas !== null) this.#fit(); };

    /** container: the element of the page that receives the canvas; (x, y) is counted from its corner. */
    constructor(x, y, width, height, container = document.body){
        super();
        this.#container = container;
        this.canvas = document.createElement('canvas');
        this.canvas.style.position = 'absolute';
        this.canvas.style.left = x+"px";
        this.canvas.style.top = y+"px";
        // A finger put down here is for Control: the page does not scroll, does not zoom and selects nothing.
        Object.assign(this.canvas.style, { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none' });
        // This is how browser.js recognises a Control canvas.
        this.canvas.className = 'control-canvas';
        this.canvas.oncontextmenu = ()=> { return false; };
        this.#context = this.canvas.getContext("2d");
        this.resize(width, height);
        this.#container.appendChild(this.canvas);
        if(typeof this.canvas.addEventListener === 'function') this.canvas.addEventListener('contextrestored', this.#onContextRestored);
        const fonts = document.fonts;
        if(fonts && typeof fonts.addEventListener === 'function') fonts.addEventListener('loadingdone', this.#onFontsLoaded);
    }

    /**
     * The 2D context of the canvas, to paint on it yourself. That drawing is not recorded: the current frame is
     * then painted right away, and so is the next one.
     */
    get context(){
        this.direct();
        return this.#context;
    }

    /** The density of the screen: the number of real pixels per page pixel (1, 1.25, 2…). */
    #screenDensity(){
        const density = globalThis.devicePixelRatio;
        if(typeof density !== 'number' || !(density > 0)) return 1;
        return Math.min(density, PaintCanvas.maxDensity);
    }
    /**
     * Sizes the canvas for the density of the screen: it keeps its size in the page, but gets
     * as many real pixels as the screen has. The context is scaled: all the drawing
     * is still done in page pixels.
     */
    #fit(){
        const canvas = this.canvas;
        const density = this.#screenDensity();
        this.#density = density;
        canvas.style.width = this.#width+"px";
        canvas.style.height = this.#height+"px";
        // Changing the size of a canvas clears it and resets its context.
        canvas.width = Math.max(1, Math.round(this.#width * density));
        canvas.height = Math.max(1, Math.round(this.#height * density));
        this.reset();
        this.#context.setTransform(canvas.width / this.#width, 0, 0, canvas.height / this.#height, 0, 0);
        this.invalidate();
    }

    begin(){
        if(this.#context === null) return;
        // The window went to another screen, or the page changed its zoom: the canvas is resized before drawing.
        if(this.#density !== this.#screenDensity()) this.#fit();
        super.begin();
    }
    end(){
        // Destroyed during its own frame, the window has nothing left to paint on.
        if(this.#context === null) return;
        try{ super.end(); }
        finally{ this.#unwind(); }
    }
    /** A paint interrupted by an error left an opacity or a clip in place: they are undone. */
    #unwind(){
        const ctx = this.#context;
        if(ctx === null) return;
        if(this.#alphas.length > 0){ ctx.globalAlpha = this.#alphas[0]; this.#alphas.length = 0; }
        for(; this.#clips > 0; this.#clips--) ctx.restore();
    }
    /** A loaded image changes with its address; an ImageBitmap does not change; a video or a canvas always does. */
    imageVersion(image){
        if(typeof HTMLImageElement === 'function' && image instanceof HTMLImageElement)
            return image.complete && image.naturalWidth > 0 ? image.currentSrc || image.src : '';
        if(typeof ImageBitmap === 'function' && image instanceof ImageBitmap) return 0;
        return super.imageVersion(image);
    }
    open(){
        this.canvas.style.display = '';
        // Already in the page, the canvas moves to the end: in the foreground, like the window in desktop.controls.
        this.#container.appendChild(this.canvas);
    }
    close(){
        this.canvas.style.display = 'none';
    }
    dispose(){
        try{
            if(this.canvas && typeof this.canvas.removeEventListener === 'function') this.canvas.removeEventListener('contextrestored', this.#onContextRestored);
            const fonts = document.fonts;
            if(fonts && typeof fonts.removeEventListener === 'function') fonts.removeEventListener('loadingdone', this.#onFontsLoaded);
            if(this.canvas && this.canvas.parentNode){
                this.canvas.parentNode.removeChild(this.canvas);
            }
        } catch(_){}
        this.canvas = null;
        this.#context = null;
    }
    reset(){
        const ctx = this.#context;
        ctx.fillStyle = "#000000";
        ctx.filter = "none";
        ctx.font = "10px sans-serif";
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.imageSmoothingEnabled = true;
        ctx.lineCap = "butt";
        ctx.lineDashOffset = 0;
        ctx.lineJoin = "miter";
        ctx.lineWidth = 1;
        ctx.miterLimit = 10;
        ctx.shadowBlur = 0;
        ctx.shadowColor = "rgba(0, 0, 0, 0)";
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = "#000000";
        ctx.textAlign = "start";
        ctx.textBaseline = "alphabetic";
    }
    move(x, y){
        this.canvas.style.left = x+"px";
        this.canvas.style.top = y+"px";
    }
    resize(width, height){
        this.#width = width;
        this.#height = height;
        this.#fit();
    }
    measureText(text, font){
        const ctx = this.#context;
        if (font !== undefined){
            const prevFont = ctx.font;
            try{
                ctx.font = font.style + " " + font.size + "px " + font.family;
                return ctx.measureText(text);
            } finally {
                ctx.font = prevFont;
            }
        }
        return ctx.measureText(text);
    }

    // === THE PAINTING ===

    renderClear(){
        // Outside a frame too, the canvas follows the density of the screen.
        if(this.#density !== this.#screenDensity()) this.#fit();
        this.#context.clearRect(0, 0, this.#width, this.#height);
    }
    renderStrokeRectangle(x, y, width, height, color, lineWidth){
        const ctx = this.#context;
        const prevStroke = ctx.strokeStyle;
        const prevLine = ctx.lineWidth;
        try{
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            ctx.strokeRect(x, y, width, height);
        } finally {
            ctx.strokeStyle = prevStroke;
            ctx.lineWidth = prevLine;
        }
    }
    renderFillRectangle(x, y, width, height, color){
        const ctx = this.#context;
        const prevFill = ctx.fillStyle;
        try{
            ctx.fillStyle = color;
            ctx.fillRect(x, y, width, height);
        } finally {
            ctx.fillStyle = prevFill;
        }
    }
    renderLine(x1, y1, x2, y2, color, lineWidth){
        const ctx = this.#context;
        const prevStroke = ctx.strokeStyle;
        const prevLine = ctx.lineWidth;
        try{
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        } finally {
            ctx.strokeStyle = prevStroke;
            ctx.lineWidth = prevLine;
        }
    }
    renderText(x, y, text, style, size, family, color){
        const ctx = this.#context;
        const prevFont = ctx.font;
        const prevFill = ctx.fillStyle;
        try{
            if (family !== undefined){
                ctx.font = style + " " + size + "px " + family;
                ctx.fillStyle = color;
            }
            ctx.fillText(text, x, y);
        } finally {
            ctx.font = prevFont;
            ctx.fillStyle = prevFill;
        }
    }
    renderStrokeRectangleStyled(x, y, width, height, color, lineWidth, dashOffset, ...dash){
        const ctx = this.#context;
        const prev = { strokeStyle: ctx.strokeStyle, lineWidth: ctx.lineWidth, dash: ctx.getLineDash(), dashOffset: ctx.lineDashOffset };
        try{
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            if(ctx.setLineDash){ ctx.setLineDash(dash); }
            if(typeof dashOffset === 'number'){ ctx.lineDashOffset = dashOffset; }
            ctx.strokeRect(x, y, width, height);
        } finally {
            ctx.strokeStyle = prev.strokeStyle;
            ctx.lineWidth = prev.lineWidth;
            if(ctx.setLineDash){ ctx.setLineDash(prev.dash || []); }
            ctx.lineDashOffset = prev.dashOffset || 0;
        }
    }
    renderAlpha(alpha){
        const ctx = this.#context;
        this.#alphas.push(ctx.globalAlpha);
        ctx.globalAlpha = alpha;
    }
    renderAlphaEnd(){
        if(this.#alphas.length > 0) this.#context.globalAlpha = this.#alphas.pop();
    }
    renderClip(x, y, width, height){
        const ctx = this.#context;
        this.#clips++;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, width, height);
        ctx.clip();
    }
    renderClipEnd(){
        if(this.#clips === 0) return;
        this.#clips--;
        this.#context.restore();
    }
    renderImage(image, x, y, width, height){
        this.#context.drawImage(image, x, y, width, height);
    }
    renderImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){
        this.#context.drawImage(image, sx, sy, sWidth, sHeight, x, y, width, height);
    }
}
