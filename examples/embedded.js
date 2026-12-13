import { start } from '../browser.js';
import { Factory } from '../factory.js';
import { FactoryForm } from '../form.js';
import { FactoryText } from '../Controls/controltext.js';

/** Démarre un Control dans cet élément, avec une fenêtre, un champ de texte et un contrôle à déplacer. */
function open(container, color){
    const app = start({ container });

    const form = new FactoryForm(app.desktop).create(10, 10, 280, 260);
    form.canMove = true;
    form.canResize = true;
    form.customTheme().background.color = color;

    const text = new FactoryText().create(10, 10, 240, 110);
    text.text = 'Écrire ici';
    form.add(text);

    const box = new Factory().create(10, 140, 80, 80);
    box.canMove = true;
    form.add(box);

    return app;
}

const colors = { first: '#cfe8cf', second: '#cfdcf0' };
const apps = {};
for(const id in colors) apps[id] = open(document.getElementById(id), colors[id]);

for(const button of document.querySelectorAll('button')){
    const id = button.dataset.for;
    button.addEventListener('click', () => {
        if(apps[id] !== null) apps[id].stop();
        apps[id] = apps[id] !== null ? null : open(document.getElementById(id), colors[id]);
        button.textContent = apps[id] !== null ? 'Arrêter' : 'Relancer';
    });
}
