export class Drag {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }

    // À remplacer pour réagir (desktop : this.control.desktop). Ils concernent le contrôle glissé ; la cible est desktop.dragdrop.target.
    /** Le glisser est armé : le bouton est enfoncé sur ce contrôle. */
    start(){}
    /** Ce contrôle accepte-t-il d'être déposé dans target ? */
    validate(target){ return true; }
    /** Ce contrôle arrive au-dessus d'une cible. */
    enter(){}
    /** À chaque mouvement au-dessus d'une cible. */
    over(){}
    /** Ce contrôle quitte la cible, ou le glisser est abandonné au-dessus d'elle. */
    leave(){}
    /** Ce contrôle vient d'être déposé dans la cible : il est déjà son enfant. */
    drop(){}
}

export class Drop {
    #active = false;
    #control;
    constructor(control){
        this.#control = control;
    }
    get control(){ return this.#control; }
    get active(){ return this.#active; }
    set active(value){ this.#active = value; }

    target(){
        if(this.active){ return this.control; }
        else if(this.control.parent){ return this.control.parent.Drop.target(); }
        else{ return null; }
    }
    // À remplacer pour réagir (desktop : this.control.desktop). Ils concernent la cible. Ce qui est glissé est desktop.dragdrop.control (un contrôle),
    // ou null pour un dépôt venu du support : son contenu est alors dans desktop.dragdrop.data, au moment de drop().
    /** Cette cible accepte-t-elle ce contrôle ? */
    validate(source){ return true; }
    /** Quelque chose de glissé arrive au-dessus de cette cible. */
    enter(){}
    /** À chaque mouvement au-dessus de cette cible. */
    over(){}
    /** Ce qui était glissé quitte cette cible, ou le glisser est abandonné. */
    leave(){}
    /** Dépôt dans cette cible : le contrôle déposé est déjà son enfant ; un texte ou des fichiers sont dans desktop.dragdrop.data. */
    drop(){}
}
