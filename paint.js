export class Paint {
    constructor(x, y, width, height, hide = false){
        this.hide = hide;
    }

    clear(){ throw new Error('Paint.clear() must be implemented by the subclass'); }
    move(x, y){ throw new Error('Paint.move(x, y) must be implemented by the subclass'); }
    resize(width, height){ throw new Error('Paint.resize(width, height) must be implemented by the subclass'); }
    measureText(text, font){ throw new Error('Paint.measureText(text, font) must be implemented by the subclass'); }
    strokeRectangle(x, y, width, height, color = 'black', lineWidth = 1){ throw new Error('Paint.strokeRectangle(...) must be implemented by the subclass'); }
    fillRectangle(x, y, width, height, color = 'black'){ throw new Error('Paint.fillRectangle(...) must be implemented by the subclass'); }
    drawLine(x1, y1, x2, y2, color = 'black', lineWidth = 1){ throw new Error('Paint.drawLine(...) must be implemented by the subclass'); }
    drawText(x, y, text, font){ throw new Error('Paint.drawText(...) must be implemented by the subclass'); }
    strokeRectangleStyled(x, y, width, height, options = {}){ throw new Error('Paint.strokeRectangleStyled(...) must be implemented by the subclass'); }
    withAlpha(alpha, fn){ throw new Error('Paint.withAlpha(alpha, fn) must be implemented by the subclass'); }
    clipRectangle(x, y, width, height, fn){ throw new Error('Paint.clipRectangle(x, y, width, height, fn) must be implemented by the subclass'); }
    drawImage(image, x, y, width, height){ throw new Error('Paint.drawImage(...) must be implemented by the subclass'); }
    /** Dessine le morceau (sx, sy, sWidth, sHeight) de l'image, en pixels de l'image, dans le rectangle (x, y, width, height). */
    drawImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){ throw new Error('Paint.drawImagePart(...) must be implemented by the subclass'); }
    reset(){ throw new Error('Paint.reset() must be implemented by the subclass'); }
    dispose(){ throw new Error('Paint.dispose() must be implemented by the subclass'); }
    /** Montre la surface, au premier plan. */
    open(){ throw new Error('Paint.open() must be implemented by the subclass'); }
    /** Cache la surface, sans la libérer. */
    close(){ throw new Error('Paint.close() must be implemented by the subclass'); }
}

export class PaintCanvas extends Paint {
    constructor(x, y, width, height, hide = false){
        super(x, y, width, height, hide);
        this.canvas = document.createElement('canvas');
        if(this.hide)
            this.canvas.style.display = 'none';
        this.canvas.style.position = 'absolute';
        this.canvas.style.left = x+"px";
        this.canvas.style.top = y+"px";
        this.canvas.width = width;
        this.canvas.height = height;
        this.canvas.oncontextmenu = ()=> { return false; };
        this.context = this.canvas.getContext("2d");
        document.body.appendChild(this.canvas);
        this.reset();
    }

    clear(){
        this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    open(){
        this.canvas.style.display = '';
        // Déjà dans la page, le canvas y passe à la fin : au premier plan, comme la fenêtre dans Core.controls.
        document.body.appendChild(this.canvas);
    }
    close(){
        this.canvas.style.display = 'none';
    }
    dispose(){
        try{
            if(this.canvas && this.canvas.parentNode){
                this.canvas.parentNode.removeChild(this.canvas);
            }
        } catch(_){}
        this.canvas = null;
        this.context = null;
    }
    reset(){
        const ctx = this.context;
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
        this.canvas.width = width;
        this.canvas.height = height;
    }
    measureText(text, font){ 
        const ctx = this.context;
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
    strokeRectangle(x, y, width, height, color = "black", lineWidth = 1){
        const ctx = this.context;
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
    fillRectangle(x, y, width, height, color = "black"){
        const ctx = this.context;
        const prevFill = ctx.fillStyle;
        try{
            ctx.fillStyle = color;
            ctx.fillRect(x, y, width, height);
        } finally {
            ctx.fillStyle = prevFill;
        }
    }
    drawLine(x1, y1, x2, y2, color = "black", lineWidth = 1){
        const ctx = this.context;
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
    drawText(x, y, text, font){
        const ctx = this.context;
        if(!text || text.length === 0){ return; }
        const prevFont = ctx.font;
        const prevFill = ctx.fillStyle;
        try{
            if (font !== undefined){
                ctx.font = font.style + " " + font.size + "px " + font.family;
                ctx.fillStyle = font.color;
            }
            ctx.fillText(text, x, y);
        } finally {
            ctx.font = prevFont;
            ctx.fillStyle = prevFill;
        }
    }
    strokeRectangleStyled(x, y, width, height, options = {}){
        const { color = "black", lineWidth = 2, dash = [], dashOffset = 0 } = options;
        const ctx = this.context;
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
    withAlpha(alpha, fn){
        const ctx = this.context;
        const prev = ctx.globalAlpha;
        try{
            ctx.globalAlpha = alpha;
            fn();
        } finally {
            ctx.globalAlpha = prev;
        }
    }
    clipRectangle(x, y, width, height, fn){
        const ctx = this.context;
        ctx.save();
        try{
            ctx.beginPath();
            ctx.rect(x, y, width, height);
            ctx.clip();
            if(typeof fn === 'function') fn();
        } finally {
            ctx.restore();
        }
    }
    drawImage(image, x, y, width, height){
        this.context.drawImage(image, x, y, width, height);
    }
    drawImagePart(image, sx, sy, sWidth, sHeight, x, y, width, height){
        this.context.drawImage(image, sx, sy, sWidth, sHeight, x, y, width, height);
    }
}    
