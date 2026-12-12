export class ThemeImages {
    static #images = new Map();
    static get(url){
        if(this.#images.has(url)){return this.#images.get(url);}
        return this.add(url);
    }
    static add(url){
        if(this.#images.has(url)){return this.#images.get(url);}
        const image = new Image();
        image.src = url;
        this.#images.set(url, image);
        return image;
    }
}

export class Themes {
    static #themes = new Map();
    static #default = null;
    static get default(){
        if(this.#default === null){this.#default = new Theme();}
        return this.#default;
    }
    static get(name){
        if(this.#themes.has(name)){return this.#themes.get(name);}
        return this.default;
    }
    static add(theme){
        if(this.#themes.has(theme.name)){return this.#themes.get(theme.name);}
        this.#themes.set(theme.name, theme);
        return theme;
    }
}

export class Theme {
    #name;
    #customized = false;
    #base = null; // le thème sur lequel celui-ci est posé (derive), ou null
    #background = {
        color: "#ffffff", 
        image:{Url: "", mode: 'stretch'}, 
        rectangle:{ color: "#000", lineWidth: 2 },
        border: { color: "#cf2929ff", rectangle:{ color: "#000", lineWidth: 2} }
    };
    #drag = { color: "#2979ff", alpha: 0.5 };
    #text = { 
        font : { family: "Arial", size: 16, style: "bold", color: "#000" },
        cursor:{ color: "#000", lineWidth: 1 },
        margin: {top: 10, right: 10, bottom: 10, left: 10}
    };
    
    constructor(name = "default"){
        this.#name = name;
        this.#lock(this.#background);
        this.#lock(this.#drag);
        this.#lock(this.#text);
    }
    
    get name(){ return this.#name;}
    get base(){ return this.#base; }
    get background(){ return this.#background;}
    get drag(){ return this.#drag;}
    get text(){ return this.#text;}
    get backgroundImage(){ return ThemeImages.get(this.background.image.Url);}
    set backgroundImage(value){this.background.image.Url = value; ThemeImages.add(value);}

    get customized(){ return this.#customized; }
    set customized(value){ this.#customized = value; }
    /**
     * Un thème vierge posé sur celui-ci : il ne garde que ce qu'on y écrit, et répond
     * pour le reste avec les valeurs de celui-ci, même si elles changent plus tard.
     * Effacer une valeur (delete) fait revenir celle de la base.
     */
    derive(name = this.name){
        const theme = new Theme(name);
        theme.#base = this;
        theme.#background = this.#layer(this.#background);
        theme.#drag = this.#layer(this.#drag);
        theme.#text = this.#layer(this.#text);
        return theme;
    }
    /** Pose ce thème sur une autre base, en gardant ses modifications. Seulement pour un thème créé par derive(). */
    setBase(base){
        if(this.#base === null) throw new Error('Theme.setBase(base): this theme has no base');
        this.#attach(this.#background, base.#background);
        this.#attach(this.#drag, base.#drag);
        this.#attach(this.#text, base.#text);
        this.#base = base;
    }
    /** Relie un groupe et ses sous-groupes à ceux de la nouvelle base. Ses propres valeurs ne bougent pas. */
    #attach(layer, base){
        Object.setPrototypeOf(layer, base);
        for(const key in base)
            if(typeof base[key] === 'object') this.#attach(layer[key], base[key]);
    }
    /** Un groupe vierge posé sur base, avec ses sous-groupes, vierges eux aussi. */
    #layer(base){
        const layer = Object.create(base);
        for(const key in base)
            if(typeof base[key] === 'object')
                Object.defineProperty(layer, key, { value: this.#layer(base[key]), enumerable: true });
        return layer;
    }
    /** Interdit de remplacer un sous-groupe entier (text.font = {…}) : les thèmes posés dessus perdraient leur lien. */
    #lock(group){
        for(const key in group)
            if(typeof group[key] === 'object'){
                Object.defineProperty(group, key, { writable: false });
                this.#lock(group[key]);
            }
    }
    /** Un thème indépendant, avec les mêmes valeurs. */
    clone(name = this.name){
        const theme = new Theme(name);
        theme.background.color = this.background.color;
        theme.background.image.Url = this.background.image.Url;
        theme.background.image.mode = this.background.image.mode;
        theme.background.rectangle.color = this.background.rectangle.color;
        theme.background.rectangle.lineWidth = this.background.rectangle.lineWidth;
        theme.background.border.color = this.background.border.color;
        theme.background.border.rectangle.color = this.background.border.rectangle.color;
        theme.background.border.rectangle.lineWidth = this.background.border.rectangle.lineWidth;
        theme.drag.color = this.drag.color;
        theme.drag.alpha = this.drag.alpha;
        theme.text.font.family = this.text.font.family;
        theme.text.font.size = this.text.font.size;
        theme.text.font.style = this.text.font.style;
        theme.text.font.color = this.text.font.color;
        theme.text.cursor.color = this.text.cursor.color;
        theme.text.cursor.lineWidth = this.text.cursor.lineWidth;
        theme.text.margin.top = this.text.margin.top;
        theme.text.margin.right = this.text.margin.right;
        theme.text.margin.bottom = this.text.margin.bottom;
        theme.text.margin.left = this.text.margin.left;
        return theme;
    }   
}

