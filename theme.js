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
        if(this.#default === null){
            const theme = new Theme();
            this.#default = this.has(theme.name) ? this.get(theme.name) : this.add(theme);
        }
        return this.#default;
    }
    /** Le thème partagé de ce nom, ou null s'il n'y en a pas. */
    static get(name){
        return this.#themes.has(name) ? this.#themes.get(name) : null;
    }
    static has(name){ return this.#themes.has(name); }
    /** Partage un thème sous son nom. Un nom déjà pris lève une erreur : pour le remplacer, remove() d'abord. */
    static add(theme){
        if(theme.base !== null) throw new Error('Themes.add(theme): a theme laid on another one cannot be shared, use clone()');
        if(this.#themes.has(theme.name)) throw new Error('Themes.add(theme): a theme named "' + theme.name + '" already exists');
        this.#themes.set(theme.name, theme);
        return theme;
    }
    /**
     * Retire un thème partagé. Renvoie true s'il existait. Les contrôles qui s'en servent le gardent.
     * Le thème par défaut ne se retire pas.
     */
    static remove(name){
        if(name === this.default.name) throw new Error('Themes.remove(name): the default theme cannot be removed');
        return this.#themes.delete(name);
    }
    /** Tous les thèmes partagés, celui par défaut en premier (créé ici s'il n'a pas encore servi). */
    static toJSON(){
        const themes = new Set([this.default, ...this.#themes.values()]);
        return { version: 1, themes: [...themes].map(theme => theme.toJSON()) };
    }
    /**
     * Relit des thèmes partagés. Un thème déjà là est modifié sur place : les contrôles qui s'en servent
     * changent aussitôt. Tout ou rien : une erreur ne change aucun thème.
     */
    static fromJSON(json){
        if(json === null || typeof json !== 'object' || json.version !== 1) throw new TypeError('Themes.fromJSON(json): unknown version');
        if(!Array.isArray(json.themes)) throw new TypeError('Themes.fromJSON(json): themes must be an array');
        const loaded = json.themes.map(item => {
            if(item === null || typeof item !== 'object' || typeof item.name !== 'string') throw new TypeError('Themes.fromJSON(json): each theme must have a name');
            const theme = new Theme(item.name);
            theme.fromJSON(item);
            return theme;
        });
        loaded.forEach((theme, i) => {
            if(this.has(theme.name)) this.get(theme.name).fromJSON(json.themes[i]);
            else this.add(theme);
        });
    }
}

export class Theme {
    #name;
    #customized = false;
    #base = null; // le thème sur lequel celui-ci est posé (derive), ou null
    #background = {
        color: "#ffffff", 
        image:{url: "", mode: 'stretch'}, 
        rectangle:{ color: "#000", lineWidth: 2 },
        border: { color: "#cf2929ff", rectangle:{ color: "#000", lineWidth: 2} }
    };
    #drag = { color: "#2979ff", alpha: 0.5 };
    // Les contrôles de base (bouton, case à cocher…), dessinés à plat : ils n'utilisent ni background ni la bordure.
    #control = {
        color: "#f0f0f0", // le fond d'un bouton
        field: "#ffffff", // le fond de ce qui se remplit : la case, la liste
        rectangle: { color: "#8a8a8a", lineWidth: 1 },
        accent: "#1a66d6", // ce qui est choisi : la coche, la ligne sélectionnée
        accentText: "#ffffff", // le texte posé sur accent
        hover: { color: "#000000", alpha: 0.08 },
        pressed: { color: "#000000", alpha: 0.2 },
        focus: { color: "#1a66d6", lineWidth: 2 },
        disabled: { alpha: 0.4 }
    };
    #text = { 
        font : { family: "Arial", size: 16, style: "bold", color: "#000" },
        cursor:{ color: "#000", lineWidth: 1 },
        margin: {top: 10, right: 10, bottom: 10, left: 10}
    };
    
    constructor(name = "default"){
        this.#name = name;
        this.#lock(this.#background);
        this.#lock(this.#drag);
        this.#lock(this.#control);
        this.#lock(this.#text);
    }
    
    get name(){ return this.#name;}
    get base(){ return this.#base; }
    get background(){ return this.#background;}
    get drag(){ return this.#drag;}
    get control(){ return this.#control; }
    get text(){ return this.#text;}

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
        theme.#control = this.#layer(this.#control);
        theme.#text = this.#layer(this.#text);
        return theme;
    }
    /** Pose ce thème sur une autre base, en gardant ses modifications. Seulement pour un thème créé par derive(). */
    setBase(base){
        if(this.#base === null) throw new Error('Theme.setBase(base): this theme has no base');
        this.#attach(this.#background, base.#background);
        this.#attach(this.#drag, base.#drag);
        this.#attach(this.#control, base.#control);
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
    /** Un thème indépendant, avec les mêmes valeurs, y compris celles qui viennent de la base. */
    clone(name = this.name){
        const theme = new Theme(name);
        this.#copy(theme.#background, this.#background);
        this.#copy(theme.#drag, this.#drag);
        this.#copy(theme.#control, this.#control);
        this.#copy(theme.#text, this.#text);
        return theme;
    }
    /** Un thème partagé : son nom et toutes ses valeurs. Un thème posé sur un autre : le nom de sa base et ses modifications. */
    toJSON(){
        const json = { version: 1 };
        if(this.#base === null) json.name = this.name;
        else json.base = this.#base.name;
        json.background = structuredClone(this.#background);
        json.drag = structuredClone(this.#drag);
        json.control = structuredClone(this.#control);
        json.text = structuredClone(this.#text);
        return json;
    }
    /**
     * Relit ce qu'a donné toJSON ; une erreur ne change rien. Le nom ne change pas. Thème partagé : une valeur
     * absente reste comme elle est. Thème posé sur un autre : il reprend sa base et seulement les modifications relues.
     */
    fromJSON(json){
        this.#check(json);
        if(this.#base !== null){
            if( json.base != null ){
                const base = Themes.get(json.base);
                if(base === null) throw new TypeError('Theme.fromJSON(json): unknown base "' + json.base + '"');
                this.setBase(base);
            }
            this.#clear(this.#background);
            this.#clear(this.#drag);
            this.#clear(this.#control);
            this.#clear(this.#text);
        }
        this.#copy(this.#background, json.background);
        this.#copy(this.#drag, json.drag);
        this.#copy(this.#control, json.control);
        this.#copy(this.#text, json.text);
    }
    #check(json){
        if(json === null || typeof json !== 'object' || json.version !== 1) throw new TypeError('Theme.fromJSON(json): unknown version');
        this.#checkGroup(this.#background, json.background, 'background');
        this.#checkGroup(this.#drag, json.drag, 'drag');
        this.#checkGroup(this.#control, json.control, 'control');
        this.#checkGroup(this.#text, json.text, 'text');
    }
    /** Chaque valeur présente doit être du même type que celle du thème : un texte, un nombre ou un groupe. */
    #checkGroup(group, source, label){
        if(source == null) return;
        if(typeof source !== 'object') throw new TypeError('Theme.fromJSON(json): ' + label + ' must be an object');
        for(const key in group){
            const value = source[key];
            const path = label + '.' + key;
            if(typeof group[key] === 'object') this.#checkGroup(group[key], value, path);
            else if(value != null && (typeof value !== typeof group[key] || Number.isNaN(value)))
                throw new TypeError('Theme.fromJSON(json): ' + path + ' must be a ' + typeof group[key]);
        }
    }
    /** Recopie dans group les valeurs présentes dans source ; les autres restent comme elles sont. */
    #copy(group, source){
        if(source == null) return;
        for(const key in group){
            if(source[key] == null) continue;
            if(typeof group[key] === 'object') this.#copy(group[key], source[key]);
            else group[key] = source[key];
        }
    }
    /** Efface les modifications d'un groupe vierge : il ne répond plus qu'avec les valeurs de sa base. */
    #clear(layer){
        for(const key of Object.keys(layer)){
            if(typeof layer[key] === 'object') this.#clear(layer[key]);
            else delete layer[key];
        }
    }
}
