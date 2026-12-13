// Une valeur qui diffère toujours d'elle-même : notée dans une image, elle la fait repeindre à chaque fois.
const ALWAYS_CHANGED = NaN;

/**
 * Le pinceau d'une fenêtre : ce que les contrôles appellent pour dessiner.
 *
 * Il ne peint pas tout de suite. Entre begin() et end(), chaque ordre de dessin est noté et comparé à celui
 * de l'image précédente ; à end(), l'image n'est peinte que si elle diffère. Une fenêtre immobile ne coûte
 * ainsi que la comparaison. Hors d'une image, un ordre est peint tout de suite.
 *
 * Un support (le canvas, ou un autre) hérite de cette classe et fournit la peinture elle-même : les méthodes
 * render…, et celles qui ne dessinent pas (move, resize, measureText, reset, dispose, open, close).
 * Il prévient avec invalidate() quand sa surface a été effacée, et avec direct() quand on y peint sans lui.
 */
export class Paint {
    // Les ordres de l'image, à plat : le nombre de valeurs, le nom de la méthode render…, puis les valeurs.
    // La liste est réutilisée d'une image à l'autre : l'image en cours s'écrit par-dessus la précédente.
    #orders = [];
    #count = 0;
    // L'image en cours diffère de celle qui est peinte.
    #changed = true;
    #recording = false;

    /** Une image commence : les ordres de dessin sont notés, plus peints. */
    begin(){
        this.#recording = true;
        this.#count = 0;
    }
    /** L'image est terminée : elle est peinte si elle diffère de la précédente. */
    end(){
        if(!this.#recording) return;
        this.#recording = false;
        if(this.#orders.length !== this.#count){ this.#orders.length = this.#count; this.#changed = true; }
        if(!this.#changed) return;
        this.#changed = false;
        // Une peinture qui échoue sera refaite à l'image suivante.
        try{ this.#replay(); }
        catch(error){ this.#changed = true; throw error; }
    }
    /** La surface ne montre plus l'image notée (effacée, retaillée…) : la prochaine image sera peinte. */
    invalidate(){
        this.#changed = true;
    }
    /**
     * Quelqu'un va peindre sur la surface sans passer par les ordres de dessin : ce qui est déjà noté est
     * peint, et le reste de l'image l'est tout de suite, ordre par ordre.
     */
    direct(){
        if(!this.#recording) return;
        this.#recording = false;
        this.#changed = true;
        this.#replay();
    }
    /**
     * Ce qui change quand le contenu de l'image change (son adresse, par exemple) : noté avec elle.
     * Sans rien savoir d'elle, on la tient pour toujours changée.
     */
    imageVersion(image){ return ALWAYS_CHANGED; }

    /** Note un ordre de dessin ; hors d'une image, le peint. */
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
    /** Peint les ordres notés. */
    #replay(){
        const orders = this.#orders;
        const count = this.#count;
        for(let at = 0; at < count;){
            const length = orders[at];
            this[orders[at + 1]](...orders.slice(at + 2, at + 2 + length));
            at += length + 2;
        }
    }

    // === LES ORDRES DE DESSIN : ce que les contrôles appellent ===

    clear(){ this.#draw('renderClear'); }
    strokeRectangle(x, y, width, height, color = 'black', lineWidth = 1){ this.#draw('renderStrokeRectangle', x, y, width, height, color, lineWidth); }
    fillRectangle(x, y, width, height, color = 'black'){ this.#draw('renderFillRectangle', x, y, width, height, color); }
    drawLine(x1, y1, x2, y2, color = 'black', lineWidth = 1){ this.#draw('renderLine', x1, y1, x2, y2, color, lineWidth); }
    /** font : { family, size, style, color } ; sans elle, la police du support. Elle est notée valeur par valeur : la modifier se voit. */
    drawText(x, y, text, font){
        if(!text) return;
        if(font === undefined) this.#draw('renderText', x, y, text);
        else this.#draw('renderText', x, y, text, font.style, font.size, font.family, font.color);
    }
    /** options : { color, lineWidth, dash : les longueurs des tirets, dashOffset }. */
    strokeRectangleStyled(x, y, width, height, options = {}){
        const { color = 'black', lineWidth = 2, dash = [], dashOffset = 0 } = options;
        this.#draw('renderStrokeRectangleStyled', x, y, width, height, color, lineWidth, dashOffset, ...dash);
    }
    /** Ce que fn dessine l'est avec cette opacité (0 à 1). */
    withAlpha(alpha, fn){
        this.#draw('renderAlpha', alpha);
        try{ fn(); }
        finally{ this.#draw('renderAlphaEnd'); }
    }
    /** Ce que fn dessine est coupé au rectangle. */
    clipRectangle(x, y, width, height, fn){
        this.#draw('renderClip', x, y, width, height);
        try{ if(typeof fn === 'function') fn(); }
        finally{ this.#draw('renderClipEnd'); }
    }
    drawImage(image, x, y, width, height){ this.#draw('renderImage', image, x, y, width, height, this.imageVersion(image)); }
    /** Dessine le morceau (sx, sy, sWidth, sHeight) de l'image, en pixels de l'image, dans le rectangle (x, y, width, height). */
    drawImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){ this.#draw('renderImagePart', image, sx, sy, sWidth, sHeight, x, y, width, height, this.imageVersion(image)); }

    // === LA PEINTURE : ce qu'un support fournit ===

    renderClear(){ throw new Error('Paint.renderClear() must be implemented by the subclass'); }
    renderStrokeRectangle(x, y, width, height, color, lineWidth){ throw new Error('Paint.renderStrokeRectangle(...) must be implemented by the subclass'); }
    renderFillRectangle(x, y, width, height, color){ throw new Error('Paint.renderFillRectangle(...) must be implemented by the subclass'); }
    renderLine(x1, y1, x2, y2, color, lineWidth){ throw new Error('Paint.renderLine(...) must be implemented by the subclass'); }
    /** Sans style, size, family ni color : la police du support. */
    renderText(x, y, text, style, size, family, color){ throw new Error('Paint.renderText(...) must be implemented by the subclass'); }
    renderStrokeRectangleStyled(x, y, width, height, color, lineWidth, dashOffset, ...dash){ throw new Error('Paint.renderStrokeRectangleStyled(...) must be implemented by the subclass'); }
    /** L'opacité de ce qui suit, jusqu'à renderAlphaEnd() qui rend la précédente. */
    renderAlpha(alpha){ throw new Error('Paint.renderAlpha(alpha) must be implemented by the subclass'); }
    renderAlphaEnd(){ throw new Error('Paint.renderAlphaEnd() must be implemented by the subclass'); }
    /** Ce qui suit est coupé au rectangle, jusqu'à renderClipEnd(). */
    renderClip(x, y, width, height){ throw new Error('Paint.renderClip(x, y, width, height) must be implemented by the subclass'); }
    renderClipEnd(){ throw new Error('Paint.renderClipEnd() must be implemented by the subclass'); }
    renderImage(image, x, y, width, height){ throw new Error('Paint.renderImage(...) must be implemented by the subclass'); }
    renderImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){ throw new Error('Paint.renderImagePart(...) must be implemented by the subclass'); }

    move(x, y){ throw new Error('Paint.move(x, y) must be implemented by the subclass'); }
    resize(width, height){ throw new Error('Paint.resize(width, height) must be implemented by the subclass'); }
    measureText(text, font){ throw new Error('Paint.measureText(text, font) must be implemented by the subclass'); }
    reset(){ throw new Error('Paint.reset() must be implemented by the subclass'); }
    dispose(){ throw new Error('Paint.dispose() must be implemented by the subclass'); }
    /** Montre la surface, au premier plan. */
    open(){ throw new Error('Paint.open() must be implemented by the subclass'); }
    /** Cache la surface, sans la libérer. */
    close(){ throw new Error('Paint.close() must be implemented by the subclass'); }
}

export class PaintCanvas extends Paint {
    /** La densité la plus haute suivie : au-delà, le canvas garde cette densité et le navigateur l'étire. */
    static maxDensity = 2;

    // La taille demandée, en pixels de page (CSS), et la densité pour laquelle le canvas a été taillé.
    #width;
    #height;
    #density = 0;
    #container;
    #context = null;
    // Les opacités à rendre, une par withAlpha en cours, et le nombre de découpes en cours.
    #alphas = [];
    #clips = 0;
    // Une police de la page finit de charger : le même texte ne se peint plus pareil.
    #onFontsLoaded = () => this.invalidate();
    // Le navigateur rend un contexte qu'il avait perdu : il est vide et remis à neuf.
    #onContextRestored = () => { if(this.canvas !== null) this.#fit(); };

    /** container : l'élément de la page qui reçoit le canvas ; (x, y) se compte depuis son coin. */
    constructor(x, y, width, height, container = document.body){
        super();
        this.#container = container;
        this.canvas = document.createElement('canvas');
        this.canvas.style.position = 'absolute';
        this.canvas.style.left = x+"px";
        this.canvas.style.top = y+"px";
        // Un doigt posé ici est pour Control : la page ne défile pas, ne zoome pas et ne sélectionne rien.
        Object.assign(this.canvas.style, { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none' });
        // browser.js reconnaît ainsi un canvas de Control.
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
     * Le contexte 2D du canvas, pour y peindre soi-même. Ce dessin-là n'est pas noté : l'image en cours est
     * alors peinte tout de suite, comme la suivante.
     */
    get context(){
        this.direct();
        return this.#context;
    }

    /** La densité de l'écran : le nombre de pixels réels par pixel de page (1, 1.25, 2…). */
    #screenDensity(){
        const density = globalThis.devicePixelRatio;
        if(typeof density !== 'number' || !(density > 0)) return 1;
        return Math.min(density, PaintCanvas.maxDensity);
    }
    /**
     * Taille le canvas pour la densité de l'écran : il garde sa taille dans la page, mais reçoit
     * autant de pixels réels que l'écran en a. Le contexte est mis à l'échelle : tout le dessin
     * continue de se faire en pixels de page.
     */
    #fit(){
        const canvas = this.canvas;
        const density = this.#screenDensity();
        this.#density = density;
        canvas.style.width = this.#width+"px";
        canvas.style.height = this.#height+"px";
        // Changer la taille d'un canvas l'efface et remet son contexte à neuf.
        canvas.width = Math.max(1, Math.round(this.#width * density));
        canvas.height = Math.max(1, Math.round(this.#height * density));
        this.reset();
        this.#context.setTransform(canvas.width / this.#width, 0, 0, canvas.height / this.#height, 0, 0);
        this.invalidate();
    }

    begin(){
        if(this.#context === null) return;
        // La fenêtre a changé d'écran, ou la page de zoom : le canvas est retaillé avant de dessiner.
        if(this.#density !== this.#screenDensity()) this.#fit();
        super.begin();
    }
    end(){
        // Détruite pendant son image, la fenêtre n'a plus rien où peindre.
        if(this.#context === null) return;
        try{ super.end(); }
        finally{ this.#unwind(); }
    }
    /** Une peinture interrompue par une erreur a laissé une opacité ou une découpe en place : on les défait. */
    #unwind(){
        const ctx = this.#context;
        if(ctx === null) return;
        if(this.#alphas.length > 0){ ctx.globalAlpha = this.#alphas[0]; this.#alphas.length = 0; }
        for(; this.#clips > 0; this.#clips--) ctx.restore();
    }
    /** Une image chargée change avec son adresse ; un ImageBitmap ne change pas ; une vidéo ou un canvas, toujours. */
    imageVersion(image){
        if(typeof HTMLImageElement === 'function' && image instanceof HTMLImageElement)
            return image.complete && image.naturalWidth > 0 ? image.currentSrc || image.src : '';
        if(typeof ImageBitmap === 'function' && image instanceof ImageBitmap) return 0;
        return super.imageVersion(image);
    }
    open(){
        this.canvas.style.display = '';
        // Déjà dans la page, le canvas y passe à la fin : au premier plan, comme la fenêtre dans desktop.controls.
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

    // === LA PEINTURE ===

    renderClear(){
        // Hors d'une image aussi, le canvas suit la densité de l'écran.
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
