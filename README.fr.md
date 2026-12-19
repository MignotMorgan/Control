# Control

[English](README.md)

Des fenêtres et des contrôles dessinés dans un canvas, en JavaScript, sans
dépendance extérieure : déplacement, redimensionnement, glisser-déposer,
champs de texte simple et enrichi, thèmes.
[MapIso](https://github.com/MignotMorgan/MapIso) s'en sert pour son interface.

## Lancer les démos

```
git clone https://github.com/MignotMorgan/Control.git
```

Lancer un serveur depuis le dossier `Control`, par exemple avec Python :

```
cd Control
python -m http.server 5501
```

Puis ouvrir :

- <http://localhost:5501/examples/> : la liste des démos ;
- <http://localhost:5501/examples/basic-controls.html> : les contrôles de base ;
- <http://localhost:5501/examples/window.html> : un explorateur de fichiers : fenêtre standard, menu, arbre, séparation, tableau, boîtes de dialogue, liste déroulante, onglets ;
- <http://localhost:5501/examples/editor.html> : un éditeur d'écrans : palette, sélection, propriétés, plusieurs écrans dans un projet, enregistrement en JSON, fichier à exporter ;
- <http://localhost:5501/examples/screen.html> : le programme qui se sert des écrans dessinés dans l'éditeur, sans l'éditeur ;
- <http://localhost:5501/examples/controls.html> : les fenêtres, le déplacement, le glisser-déposer ;
- <http://localhost:5501/examples/rich-text.html> : le texte enrichi ;
- <http://localhost:5501/examples/embedded.html> : deux Control dans une page ordinaire.

Ouvrir ces fichiers directement ne fonctionne pas : le navigateur refuse de charger
des modules depuis un fichier local.

## Un exemple

Une fenêtre avec un contrôle qu'on déplace au bouton droit. Le fichier est une page
HTML posée dans le dossier `Control` :

```html
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script type="module">
    import './runtime.js';                    // relie Control au navigateur
    import { Factory } from './factory.js';
    import { FactoryForm } from './form.js';

    const form = new FactoryForm().create(40, 40, 600, 400);   // x, y, largeur, hauteur
    form.canMove = true;
    form.canResize = true;

    const control = new Factory().create(20, 20, 150, 100);
    control.canMove = true;
    control.customTheme().background.color = "#ffd54f";
    form.add(control);
</script>
</body>
</html>
```

## Les contrôles de base

Chaque contrôle est dans son fichier, dans `Controls/`, avec sa fabrique :

| Contrôle | Fabrique | Fichier | Propriétés | Événement |
|---|---|---|---|---|
| Étiquette | `FactoryLabel` | `controllabel.js` | `text`, `align`, `wrap` | |
| Bouton | `FactoryButton` | `controlbutton.js` | `text`, `align`, `wrap`, `image`, `imageMode` | `onClick()` |
| Case à cocher | `FactoryCheckBox` | `controlcheckbox.js` | `text`, `checked`, `wrap` | `onChange()` |
| Barre de défilement | `FactoryScrollBar` | `controlscrollbar.js` | `value`, `max`, `page`, `step`, `horizontal` | `onChange()` |
| Liste | `FactoryList` | `controllist.js` | `items`, `selectedIndex`, `selectedItem` | `onChange()` |
| Image | `FactoryImage` | `controlimage.js` | `image`, `imageMode` | |

```js
import { FactoryButton } from './Controls/controlbutton.js';

const button = new FactoryButton().create(20, 20, 120, 36);
button.text = "Valider";
button.onClick = () => console.log("cliqué");
form.add(button);
```

- `enabled = false` désactive un contrôle et tout ce qu'il contient : ni souris, ni clavier, et les contrôles de
  base pâlissent.
- Leurs couleurs sont dans `Theme.control` : `button.customTheme().control.color = "#ffd54f"`.
- Écrire une propriété (`checked = true`) n'appelle pas l'événement : il annonce ce que fait l'utilisateur.
- Un texte garde ses retours à la ligne (`"Score\nNiveau"`). Avec `wrap = true`, il passe aussi à la ligne entre
  deux mots pour tenir dans la largeur, ce qui convient à un paragraphe ; s'il est plus haut que le contrôle, ses
  premières lignes sont montrées. Un mot plus large que le contrôle reste entier et il est coupé au bord.
  `wrapLines(text, width, measure)` (`draw.js`) donne ces lignes. La ligne d'état de l'éditeur s'en sert.
- Tab et Maj+Tab passent d'un contrôle à l'autre de la fenêtre, de haut en bas puis de gauche à droite.
  `tabStop = false` en retire un. Dans un champ de texte, Tab écrit une tabulation ; `acceptsTab = false` le fait sortir.
- Une liste ne dessine que ses lignes visibles. Ses éléments peuvent être des objets :
  `list.itemText = user => user.name`. Au doigt, elle défile par sa barre, pas en glissant les lignes.
- Pour son propre contrôle, remplacer `Mouse.click()`, et hériter de `DrawFlat` (`draw.js`) pour le même dessin.

**Les images.** Une image est donnée par son adresse, comme la page l'écrirait, et s'adapte au rectangle de son
contrôle : il n'y a ni point d'ancrage ni échelle à régler.

```js
import { FactoryImage } from './Controls/controlimage.js';

const logo = new FactoryImage().create(20, 20, 240, 160);
logo.image = "images/logo.png";      // chargée une seule fois, quel que soit le nombre de contrôles qui la montrent
logo.imageMode = 'contain';          // comment elle est placée dans le rectangle
form.add(logo);
play.image = "images/play.png";      // un bouton : son image est dessinée derrière son texte
window.image = "images/menu.png";    // une fenêtre : le fond de son contenu
```

| `imageMode` | L'image | Déformée | Coupée |
|---|---|---|---|
| `'contain'` | est entière, centrée ; le rectangle peut se voir à côté | non | non |
| `'cover'` | remplit le rectangle, centrée | non | ce qui dépasse |
| `'stretch'` | remplit le rectangle | si sa forme n'est pas celle du rectangle | non |
| `'none'` | garde sa taille, depuis le coin en haut à gauche | non | ce qui dépasse |

- Une image et un bouton partent de `'contain'` ; une fenêtre part de `'stretch'`. Un autre texte est refusé.
- Tant que l'image n'est pas chargée, ou si son adresse est fausse, rien n'est dessiné, et aucune erreur n'est
  levée. Dans l'éditeur d'écrans, le contrôle image dessine alors un cadre avec son adresse, pour être vu et pris.
- Un bouton sans texte est un bouton fait d'une image ; la teinte de la souris au-dessus est toujours dessinée.
- Une image peut avoir un nom au lieu d'une adresse : `ThemeImages.define('logo.png', source)` (`theme.js`),
  source étant une adresse ou l'image elle-même (`data:image/png;base64,…`). Un contrôle qui dit
  `image = 'logo.png'` la montre alors. `defined(name)`, `names` et `forget(name)` vont avec. Les images qu'un
  projet emporte sont nommées ainsi (voir « Un projet : plusieurs écrans »).
- Pas encore là : une autre image quand le bouton est enfoncé ou désactivé ; une partie d'une image plus grande
  (une planche).

Ces contrôles sont dessinés : un lecteur d'écran ne les voit pas.

## Une fenêtre standard, mise en page par ancrage

`FactoryWindow` (`Controls/controlwindow.js`) crée une fenêtre avec une barre de titre. Au bouton gauche, la barre la
déplace et ses bords la redimensionnent ; elle a un bouton fermer et un bouton agrandir, et un clic la met devant les autres.

Chaque contrôle a un `dock` : `'top'`, `'bottom'`, `'left'`, `'right'` ou `'fill'`. Son parent le place et le
taille alors, et suit tout seul chaque changement :

```js
import { FactoryWindow } from './Controls/controlwindow.js';

const explorer = new FactoryWindow().create(40, 40, 640, 420);
explorer.title = "Explorateur";

const status = new FactoryLabel().create(0, 0, 100, 28);
status.dock = 'bottom';            // toute la largeur, 28 de haut
const folders = new FactoryList().create(0, 0, 170, 100);
folders.dock = 'left';             // 170 de large, la hauteur qui reste
const files = new FactoryList().create(0, 0, 100, 100);
files.dock = 'fill';               // tout ce qui reste
for(const control of [status, folders, files]) explorer.add(control);
```

- Les enfants sont servis dans l'ordre : le premier prend son bord entier, les suivants se partagent le reste.
- `title`, `closable`, `maximizable`, `minWidth`, `minHeight`, `maximize()`, `restore()` ; `onClosing()` peut refuser le bouton fermer.
- Un conteneur qui n'a pas sa taille finale à la création devrait avoir `clip = true` : sinon ses enfants sont repoussés à l'intérieur.
- Au doigt, la barre de titre déplace la fenêtre ; ses bords se redimensionnent par un appui long.

## Un arbre, un tableau, une séparation et un menu

Quatre contrôles, chacun dans son fichier de `Controls/`, pour construire la fenêtre habituelle d'une application :

| Contrôle | Fabrique | Fichier | Propriétés | Événements |
|---|---|---|---|---|
| Arbre | `FactoryTree` | `controltree.js` | `roots`, `selectedNode`, `indent` | `onChange()`, `onExpand(node)`, `onCollapse(node)` |
| Tableau | `FactoryTable` | `controltable.js` | `columns`, `items`, `sortColumn`, `sortDescending` | `onChange()`, `onSort(column)` |
| Séparation | `FactorySplitter` | `controlsplitter.js` | `min`, `max`, `target` | `onChange()` |
| Menu | `FactoryMenu` | `controlmenu.js` | `items`, `show(x, y)`, `close()` | `onClick(item)` de chaque ligne, `onHide()` |
| Barre de menus | `FactoryMenuBar` | `controlmenu.js` | `menus`, `open(index)`, `close()` | |

```js
const tree = new FactoryTree().create(0, 0, 190, 100);
tree.dock = 'left';
tree.roots = [{ text: "Documents", expanded: true, children: [{ text: "Factures" }] }, { text: "Images" }];

const splitter = new FactorySplitter().create();
splitter.dock = 'left';            // placée après l'arbre : elle le redimensionne

const table = new FactoryTable().create(0, 0, 100, 100);
table.dock = 'fill';
table.columns = [{ title: "Nom", key: 'name', width: 220 }, { title: "Taille", key: 'size', width: 90, align: 'right' }];
table.items = [{ name: "Lettre.txt", size: 2 }, { name: "Rapport.txt", size: 48 }];
table.onSort = column => table.items.sort((a, b) => (table.sortDescending ? -1 : 1) * (a[column.key] < b[column.key] ? -1 : 1));

const bar = new FactoryMenuBar().create();
bar.dock = 'top';
bar.menus = [{ text: "Fichier", items: [{ text: "Nouveau", onClick: () => {} }, { separator: true }, { text: "Fermer", enabled: false }] }];
```

- L'arbre et le tableau sont des listes : mêmes touches, même barre de défilement, seules les lignes visibles sont dessinées.
- Un nœud de l'arbre est un objet ordinaire : `{ text, children, expanded }`. Gauche et Droite, un double clic ou un clic
  sur son signe l'ouvrent et le ferment. `canExpand(node)` et `onExpand(node)` permettent de ne charger les enfants qu'au besoin.
- Le tableau ne trie pas lui-même : un clic sur un en-tête règle `sortColumn` et `sortDescending`, dessine la
  flèche, et appelle `onSort(column)`, où l'application trie `items`. `sortable: false` exclut une colonne.
  Le bord droit d'un en-tête redimensionne sa colonne. Une cellule affiche `item[column.key]`, ou `column.text(item)`.
- La séparation redimensionne le contrôle ancré placé juste avant elle, du même côté.
- Un menu s'ouvre par-dessus tout et peut dépasser de sa fenêtre. Un appui ailleurs ou Échap le ferme, et cet
  appui ne fait rien d'autre. Pour le menu d'un clic droit, voir « Édition ou utilisation » plus bas.
- Un élément qui a `items` ouvre un sous-menu à côté du menu : `{ text: "Exporter", items: [{ text: "En texte", onClick }] }`.
  Il s'ouvre quand la souris passe dessus, sur un clic, ou avec Droite ; Gauche ou Échap le ferme seul.
- Un élément affiche son raccourci à sa droite : `{ text: "Enregistrer", shortcut: "Ctrl+S", onClick }`. Les raccourcis d'une
  barre de menus fonctionnent tant que sa fenêtre a le focus, pour les touches que le contrôle qui a le focus n'utilise pas
  lui-même (Suppr dans un champ de texte reste dans le champ). Un navigateur en garde certains (Ctrl+N, Ctrl+T, Ctrl+W) :
  choisissez-en d'autres. Pour un menu sans barre : `findShortcut(menu.items, keys)`, ou la pièce `Keyboard.shortcut(keys)` d'un contrôle.
- Un élément peut nommer une action au lieu de porter une fonction : `{ text: "Enregistrer", action: 'save' }`. Elle est
  appelée après `onClick`, avec le contrôle pour lequel le menu s'est ouvert (la barre de menus, ou le contrôle du
  clic droit), le texte que l'élément lui donne (`value: 'options'`, undefined s'il n'y en a pas) et l'élément. Le
  nom et le texte sont écrits en JSON avec la barre de menus : voir « Les actions » plus bas.
- Pas encore là : les icônes, les coches dans les menus.

## Boîtes de dialogue, fenêtres modales et liste déroulante

```js
import { Dialog } from './Controls/controldialog.js';
import { FactoryDropDown } from './Controls/controldropdown.js';

await Dialog.message("Enregistré.");
if(await Dialog.confirm("Supprimer ce fichier ?", { title: "Supprimer" })) remove();   // true ou false
const name = await Dialog.prompt("Son nom :", { value: "Nouveau fichier" });            // le texte, ou null si annulé

const kinds = new FactoryDropDown().create(20, 20, 150);
kinds.items = ["Tous les types", "Texte", "Images"];
kinds.selectedIndex = 0;
kinds.onChange = () => show(kinds.selectedItem);
```

- Une boîte de dialogue est une fenêtre standard **modale** : tant qu'elle est ouverte, la souris et le clavier ne vont
  qu'à elle, et les fenêtres derrière attendent, assombries. Entrée choisit son bouton par défaut, Échap son bouton d'annulation.
- `Dialog.labels` contient les textes des boutons (`ok`, `cancel`, `yes`, `no`) : changez-les pour une autre langue,
  par exemple `Object.assign(Dialog.labels, { yes: "Oui", no: "Non", cancel: "Annuler" })`.
- Pour votre propre boîte : `new FactoryDialog().create()`, puis `title`, `text`, `buttons` (`[{ text, value, default, cancel }]`),
  `prompt`, `show()`, et `onAnswer(value)` ou l'événement `answer`.
- Toute fenêtre peut être modale : `form.modal = true`. Les fenêtres ouvertes devant elle (un menu, une autre boîte) marchent toujours.
- La liste déroulante ouvre une liste par-dessus tout, qui peut dépasser de sa fenêtre et défile au-delà de `maxRows` (8).
  Fermée, les flèches choisissent ; Entrée, Espace ou Alt+Bas l'ouvrent. `itemText` sert les objets, comme pour la liste.
- `ControlPopup` (`Controls/controlpopup.js`) est la petite fenêtre qu'ouvrent le menu et la liste déroulante : utilisez-la
  pour les vôtres (un choix de couleur, un calendrier).
- Pas encore là : un bouton par défaut d'aspect différent, une liste déroulante dans laquelle on peut écrire.

## Les onglets

```js
import { FactoryTabs } from './Controls/controltabs.js';

const tabs = new FactoryTabs().create(0, 0, 400, 300);
tabs.dock = 'fill';
tabs.addPage("Propriétés", properties);     // n'importe quel contrôle : il remplit la place sous la barre
tabs.addPage("Calques", layers);
tabs.onChange = () => console.log(tabs.selectedPage.title);
```

- Seule la page choisie est affichée et utilisable ; Tab parcourt la barre et cette page seulement.
- `selectedIndex`, `selectedPage`, `select(index)`, `pages`, `removePage(index)` ; un titre se change par `page.title = "…"`.
- Au clavier, quand la barre a le focus : Gauche, Droite, Début et Fin.
- Pendant qu'ils sont dessinés dans un éditeur, un appui sur un titre affiche sa page sans appeler `onChange()`.
- Trop d'onglets pour la largeur : ils se la partagent, et leurs titres sont coupés.
- Pas encore là : une croix pour fermer un onglet, une barre qui défile, une barre en bas ou sur le côté.

## Dans une partie de la page

Importer `runtime.js` donne toute la page à Control. Pour le mettre dans un élément, et pouvoir l'arrêter,
utiliser `start()` à la place :

```js
import { start } from './browser.js';

const app = start({ container: document.getElementById('editor') });
const form = new FactoryForm(app.desktop).create(10, 10, 300, 200);   // depuis le coin de l'élément

app.stop();   // retire les écouteurs et détruit les fenêtres
```

Chaque `start()` a son propre bureau (`app.desktop`) : ses fenêtres, sa souris, son focus. Plusieurs Control
peuvent vivre dans la même page. Sans bureau, `new FactoryForm()` crée la fenêtre dans `Core`, celui de la page entière.

## À la souris et au doigt

| Action | Souris | Doigt ou stylet |
|---|---|---|
| Cliquer, écrire, sélectionner | bouton gauche | toucher, glisser |
| Glisser-déposer (`canDrag`) | bouton gauche | glisser |
| Déplacer (`canMove`), en édition | bouton droit | appui long (une demi-seconde), puis glisser |
| Redimensionner (`canResize`), en édition | bouton droit, sur un bord | appui long près d'un bord, puis glisser |
| Ouvrir le menu d'un contrôle (`contextMenu`), en utilisation | bouton droit, ou la touche Menu, ou Maj+F10 | appui long, puis lever le doigt |
| Déplacer ou redimensionner une fenêtre standard | bouton gauche, sur sa barre de titre ou un bord | glisser sa barre de titre ; appui long près d'un bord |

Un doigt posé sur une fenêtre de Control ne fait ni défiler ni zoomer la page. Un seul doigt est suivi à la fois.
La molette et le bouton du milieu n'ont pas d'équivalent au doigt.

Tout contrôle, fenêtre ou non, dit ce que l'utilisateur lui fait, et peut être tenu entre deux tailles :

```js
control.onMove = () => save(control.inside.x, control.inside.y);         // à chaque pas d'un déplacement
control.onResize = () => save(control.size.width, control.size.height);  // à chaque pas d'un redimensionnement
control.minWidth = 120;                                                   // 0 par défaut
control.minHeight = 80;
control.maxWidth = 600;                                                   // pas de limite par défaut
```

- `onMove` et `onResize` ne rapportent que l'utilisateur : la souris, le doigt, une séparation, le bouton agrandir d'une fenêtre.
  Une place ou une taille écrite par le code (`move.to`, `resize.to`, l'ancrage) n'appelle rien.
- `minWidth`, `minHeight`, `maxWidth` et `maxHeight` retiennent l'utilisateur de la même façon, et pas le code.
- Échap, pendant un déplacement ou un redimensionnement, remet le contrôle où il était et comme il était.
- Une fenêtre ne peut pas être glissée là où on ne pourrait plus la saisir : son haut reste dans la page, et 40 pixels
  d'elle restent à l'intérieur (`desktop.transformation.keep` ; 0 pour aucune limite). Quand la page rétrécit, une fenêtre restée dehors revient.

### Édition ou utilisation : le bouton droit

Un bureau a deux modes, parce que le bouton droit ne peut pas faire les deux choses à la fois :

| `desktop.editing` | Le bouton droit (et l'appui long) | Pour qui |
|---|---|---|
| `true` (par défaut) | déplace et redimensionne les contrôles qui le permettent (`canMove`, `canResize`) | celui qui construit l'écran |
| `false` | ne déplace rien ; ouvre le menu du contrôle | celui qui s'en sert |

Dans les deux modes, une fenêtre standard se déplace par sa barre de titre et se redimensionne par ses bords, au bouton gauche.

```js
import { Core } from './core.js';
import { FactoryMenu } from './Controls/controlmenu.js';

Core.editing = false;                              // en utilisation
const menu = new FactoryMenu().create();
menu.items = [{ text: "Ouvrir", onClick: open }, { text: "Supprimer", onClick: remove }];
table.contextMenu = menu;                          // sert le tableau et ce qu'il contient

table.events.on('contextMenu', (table, event) => { // juste avant qu'il s'ouvre
    event.menu.items[1].enabled = table.selectedItem !== null;
    // event.menu = unAutre;  event.cancel = true;  event.x, event.y : où il s'ouvre, dans le contrôle
});
```

- Le menu d'un contrôle sert ce qu'il contient, jusqu'à un contrôle qui a le sien.
- Le menu s'ouvre sur un clic droit : pressé et relâché sur le même contrôle. La touche Menu et Maj+F10 ouvrent le
  menu du contrôle qui a le focus, près de son coin ; `event.keyboard` vaut alors `true`.
- `event.target` est le contrôle sous la souris. Un contrôle qui écoute `contextMenu` n'a pas besoin d'un menu à
  lui : son abonné en donne un, `event.menu`.
- Tant que le bureau est en édition, aucun menu ne s'ouvre : le bouton droit appartient au déplacement.
- Pas encore là : le menu s'ouvre quand le doigt se lève, pas pendant l'appui long.

### Glisser-déposer : un contrôle, ou des données

| Ce qui est glissé | Comment | Ce qui se passe au dépôt |
|---|---|---|
| Un contrôle | `control.canDrag = true` | il suit la souris, et devient un enfant de la cible |
| Des données | un abonné de `dragStart` donne `event.data` ; ou `list.dragRows = true` | le contrôle reste en place, une étiquette suit la souris, la cible lit `event.data` |
| Du texte ou des fichiers de l'ordinateur | rien à régler | la cible lit `event.data.text` et `event.data.files` |

La cible est le contrôle sous la souris, ou le premier qui le contient, avec `canDrop = true`.

```js
table.dragRows = true;                 // une ligne de liste, de tableau ou d'arbre est transportée : son élément est la donnée
tree.canDrop = true;

tree.events.on('dragOver', (tree, event) => { event.cancel = !canTake(event.data); });   // refuser : le curseur interdit
tree.events.on('drop', (tree, event) => move(event.data, tree.items[tree.rowAtMouse()]));
table.events.on('dragEnd', (table, event) => log(event.result));   // 'dropped', 'refused' ou 'cancelled'

slot.canDrag = true;                   // n'importe quel contrôle : il reste en place et transporte ce que donne son abonné
slot.events.on('dragStart', (slot, event) => { event.data = slot.item; event.text = slot.item.name; });
```

- Six événements : `dragStart` et `dragEnd` pour la source ; `dragEnter`, `dragOver`, `dragLeave` et `drop` pour la
  cible. Chaque abonné reçoit `{ source, target, data, text, x, y, cancel }` ; `x` et `y` sont dans son contrôle.
- `event.cancel = true` dans `dragStart` refuse le glissement ; dans `dragEnter` ou `dragOver`, il refuse le dépôt.
  Les pièces décident toujours aussi : `control.drag.validate(target)` et `control.drop.validate(source)`.
- Le curseur interdit là où le dépôt serait refusé, et hors de toute cible. Échap abandonne : un contrôle glissé
  retourne à sa place.
- `event.text` est l'étiquette qui suit la souris ; sans texte, pas d'étiquette. `list.dragText(index)` la choisit pour une ligne.
- Un contrôle à vous commence à transporter depuis son code : `desktop.dragDropManager.carry(control, data, text)`, dans
  `Mouse.dragLeft()`, appelée à chaque mouvement tant que le bouton gauche pressé sur lui est tenu.
- Pas encore là : une image à la place de l'étiquette ; glisser vers une autre application.

## Les événements

Un contrôle dit ce que fait l'utilisateur de deux façons, qui marchent ensemble :

```js
button.onClick = () => save();                                // sa méthode : une seule fonction, remplacée par la suivante

const stop = button.events.on('click', button => log(button.id));   // des abonnés : autant qu'il en faut
button.events.on('click', other);
stop();                                                       // ou button.events.off('click', listener)
```

- La méthode est appelée en premier, puis les abonnés dans l'ordre où ils ont été ajoutés. Un abonné reçoit le contrôle,
  puis ce que dit l'événement : `table.events.on('sort', (table, column) => …)`.
- Les événements des contrôles fournis : `click`, `change`, `move`, `resize`, `sort`, `expand`, `collapse`, `hide`,
  `answer`, `closing`, `closed`, `contextMenu`, `select`, `deselect`, `remove`, et les six du glisser-déposer. Un nom inconnu est refusé, pour qu'une faute de frappe ne passe pas inaperçue.
- Les événements de tout contrôle, dits après qu'il a fait son propre travail :

| Événement | Ce que l'abonné reçoit après le contrôle |
|---|---|
| `mouseEnter`, `mouseLeave` | rien |
| `mouseMove` | `{ x, y }`, dans le contrôle |
| `mouseDown`, `mouseUp` | `{ button, x, y }` ; `button` vaut `'left'`, `'right'` ou `'middle'` |
| `mouseClick` | `{ button: 'left', x, y }` : pressé puis relâché sur le même contrôle |
| `mouseWheel` | `{ deltaX, deltaY, x, y, used }` ; `used` : le contrôle a défilé avec |
| `keyDown`, `keyUp` | `{ key, keyCode, shift, ctrl, alt, meta, capslock, repeat }`, pour le contrôle qui a le focus |
| `focus`, `blur` | rien |

- `click` est ce que dit un bouton, à la souris ou au clavier ; `mouseClick` est la souris sur n'importe quel contrôle.
- `closing` peut refuser : `form.events.on('closing', (form, event) => { event.cancel = true; })`. Tous ses abonnés
  sont interrogés ; `onClosing()` refuse toujours en rendant `false`.
- Les événements de la souris, du clavier et du focus ne font que dire : un abonné ne peut pas arrêter une touche ni la molette.
- `move` et `resize` donnent la place `{ x, y }` ou la taille `{ width, height }` d'avant.
- Tous les abonnés sont appelés même si l'un lève une erreur ; la première erreur est relancée à la fin.
- Pour un contrôle à vous : `Events.register('launch')` une fois, puis `this.notify('launch', speed)` appelle
  `onLaunch(speed)` et les abonnés.

## Enregistrer un écran en JSON

Un contrôle s'écrit lui-même, avec ce qu'il contient, en valeurs JSON simples ; `Controls` (`serialize.js`) le recrée.

```js
import { Controls } from './serialize.js';
import { storage } from './browser.js';

storage.set('screen', Controls.toJSON(window));        // { version: 1, control: { type: 'window', … } }

const again = Controls.fromJSON(storage.get('screen')); // la fenêtre s'ouvre, avec ses contrôles
again.find('save').onClick = save;                      // les fonctions ne sont pas écrites : on les rebranche par l'identifiant
```

| Écrit | Pas écrit |
|---|---|
| le type, la place, la taille, les bordures | les fonctions et les abonnés (`onClick`, `events.on`) |
| les réglages qui ont changé depuis la création (`dock`, `canMove`, `text`, `title`…) | les données du programme : les lignes, les nœuds et les éléments qui contiennent plus que des valeurs simples (voir plus bas) |
| le thème, si ce n'est pas celui par défaut | le focus, le défilement |
| les enfants ; les pages des onglets ; les colonnes d'un tableau ; les menus d'une barre de menus | les menus, les boîtes de dialogue : le programme les ouvre |

- Les lignes d'une liste sont écrites quand ce sont des textes, des nombres ou des booléens ; celles d'un tableau
  quand chacune est un objet ordinaire de telles valeurs (`{ name: "Épée", price: 12 }`) ; les nœuds d'un arbre
  quand ils ne contiennent que `text`, `children` et `expanded`. Avec autre chose dedans (un objet, une fonction,
  une clé à vous dans un nœud), ce sont les données du programme : il les redonne après la lecture.
- Un réglage resté à la valeur que sa classe lui donne n'est pas écrit : un bouton donne `{ type, x, y, width, height, border, text }`.
- `control.find(id)` donne le premier contrôle qui a cet identifiant, parmi un contrôle et ce qu'il contient.
- Un type inconnu, un nombre manquant, une valeur du mauvais genre ou une autre version sont refusés avec un message qui
  dit où ; rien ne reste créé à moitié.
- `storage` (`browser.js`) garde des valeurs JSON dans le navigateur d'une visite à l'autre : `get`, `set`, `remove`.
- `files` (`browser.js`) atteint les fichiers de l'utilisateur : `files.save(name, text)` lui remet un fichier (le
  navigateur le télécharge), `await files.open()` lui en demande un et donne `{ name, text }`, ou `null`. Les deux
  demandent que l'utilisateur soit en train d'agir : appelez-les depuis un clic ou une touche.
- Pour un contrôle à vous, donnez un nom à sa fabrique, inscrivez-la, et dites ce qu'il écrit :

```js
class Gauge extends Control {
    level = 0;
    writeState(){ return { ...super.writeState(), level: this.level }; }
}
class FactoryGauge extends Factory {
    static type = 'gauge';
    createControl(){ return new Gauge(); }
}
Controls.register(FactoryGauge);
```

- Le format est à la version 1. Il est jeune : il peut encore changer avant la première publication.
- `control.write()` est le JSON d'un contrôle ; `JSON.stringify(control)` donne la même chose, sauf pour un texte enrichi,
  dont `toJSON()` est son document seul, comme avant.
- Pas encore là : le menu du clic droit, la cible d'une séparation.

### Ce que fait un bouton enregistré : les actions

Une fonction ne s'écrit pas en JSON ; un nom, si. Le programme déclare ses actions une fois, et un contrôle dit
laquelle chacun de ses événements appelle :

```js
import { Actions } from './actions.js';

Actions.register('startGame', control => game.start());                // le programme : ce qui peut être fait
button.actions = { click: 'startGame' };                               // l'écran : qui le fait, écrit en JSON

// Une action pour plusieurs boutons : l'écran lui donne un texte.
Actions.register('openScreen', (control, value) => game.open(value));
options.actions = { click: { action: 'openScreen', value: 'options' } };
credits.actions = { click: { action: 'openScreen', value: 'credits' } };
```

- Quand le bouton annonce `click`, sa méthode est appelée (`onClick`), puis ses abonnés, puis l'action.
- Une action reçoit toujours `(control, value, ...values)` : le contrôle, le texte que l'écran donne (undefined
  s'il n'y en a pas), puis ce que l'événement donne. **Changé** : avant, ce que l'événement donne venait juste
  après le contrôle ; une action qui le lit le prend maintenant une place plus loin.
- La valeur est un texte ; une action qui veut un nombre le convertit. `Actions.named(entry)` lit les deux
  écritures : `{ action, value }`, ou null.
- Tout événement peut avoir une action : `{ change: 'setSound' }` sur une case à cocher, `{ closed: 'backToMenu' }`
  sur une fenêtre.
- Un nom qui n'est pas déclaré ne fait rien : un écran dessiné avant le programme s'ouvre quand même ;
  `Actions.has(name)` dit ce qui manque. Déclarez les actions avant que l'utilisateur puisse cliquer.
- `actions` est vide par défaut, et rien n'est alors écrit. Un événement qui n'existe pas est refusé à la lecture.
- Les éléments d'un menu nomment aussi des actions : `{ text: "Options", action: 'openScreen', value: 'options' }`,
  appelée avec la barre de menus, la valeur et l'élément.
- Pas encore là : une valeur qui n'est pas un texte (un nombre, une liste), et plusieurs valeurs.

## Concevoir un écran : la sélection

Un éditeur doit pouvoir désigner un contrôle sans s'en servir. Un contrôle dont `selecting` vaut true est en cours de
conception : tant que le bureau est en édition, un clic sur ce qu'il contient sélectionne au lieu d'appuyer.

```js
Core.editing = true;
screen.selecting = true;                       // les contrôles de cette fenêtre sont sélectionnés par un clic

Core.events.on('select', (desktop, control, before) => panel.show(control));   // control vaut null quand rien n'est sélectionné
Core.events.on('remove', (desktop, control, event) => { if(control === screen) event.cancel = true; });
Core.selection = screen.find('play');          // le code sélectionne aussi, n'importe quel contrôle
Core.select([screen.find('play'), screen.find('sound')]);   // plusieurs ensemble ; Core.selected les liste
```

| Ce que fait l'utilisateur | Ce qui se passe |
|---|---|
| Un clic gauche sur un contrôle de l'écran | il est sélectionné et entouré ; il n'est pas pressé, et aucun contrôle n'a le focus |
| Un second clic sur le contrôle sélectionné | rien de plus : un contrôle en conception ne sert jamais par un clic |
| Ctrl+clic (Cmd+clic sur un Mac) | ajoute le contrôle à la sélection, ou l'en retire ; le dernier ajouté est le principal (`selection`). Sur la fenêtre en conception, rien |
| Appuyer sur la surface de la fenêtre en conception (`selecting`), puis tirer | un rectangle ; les contrôles posés sur la fenêtre qu'il touche, même en partie, sont sélectionnés, le principal étant celui de devant. Avec Ctrl, ils sont ajoutés. Sans bouger, c'est un clic : la fenêtre est sélectionnée. Échap rend la sélection d'avant. Au doigt aussi |
| Appuyer sur un endroit vide d'un contrôle qui en contient d'autres (un panneau, une page d'onglets : `Mouse.selectsInside()`), puis tirer | pareil, à l'intérieur : les contrôles posés sur lui qu'il touche. Avec Ctrl, ils sont ajoutés et il quitte la sélection, avec ce qui le contient ; un Ctrl+clic sans bouger l'ajoute ou le retire. Rien de touché : il est sélectionné. Pas depuis la barre des onglets |
| Le bouton droit | sélectionne aussi, puis déplace et redimensionne comme en mode édition |
| Les flèches | déplacent le contrôle sélectionné d'un pixel, de dix avec Maj, si `canMove` vaut true ; les autres sélectionnés avec lui suivent |
| Le bouton droit sur l'un de plusieurs contrôles sélectionnés | il devient le principal, et les autres le suivent pendant qu'il se déplace |
| Suppr | annonce `remove` avec `{ cancel: false }`, puis supprime le contrôle sauf si un abonné a refusé ; chaque contrôle sélectionné est consulté |
| Échap | ne sélectionne plus rien |

- `selecting` vaut false par défaut : rien ne change pour un programme qui ne le règle pas. Seuls les contrôles placés
  dans celui qui sélectionne sont concernés : les panneaux de l'éditeur, autour, restent des contrôles ordinaires.
- Une partie d'un contrôle, comme la barre de défilement d'une liste, sélectionne le contrôle auquel elle appartient.
- Les touches agissent sur la sélection seulement quand aucun contrôle n'a le focus ; un clic ailleurs rend les touches.
- Le contrôle annonce `select` et `deselect` ; le bureau annonce `select` et `remove` par `Core.events`.
- `selecting` et la sélection ne sont pas écrits en JSON.
- Le rectangle commence quand la souris s'est éloignée de `DRAG_ACTIVATION` pixels, reste dans le contrôle d'où il
  part, et prend les contrôles posés sur lui, pas ceux plus profonds (un panneau qu'il touche les emporte). Un
  contrôle en trace un quand `mouse.selectsInside()` le dit : par défaut quand il contient des contrôles à lui (pas
  `owned`) ; les onglets répondent `false`. Pendant qu'on le trace, `Core.marquee` vaut `{ form, x, y, width, height }`, dans les coordonnées de la fenêtre ;
  ensuite `null`.
- Plusieurs contrôles sélectionnés : chacun est entouré. Un clic simple, ou `selection = control`, en sélectionne
  de nouveau un seul. `select(list)` les sélectionne ensemble, le dernier étant le principal ;
  `toggleSelected(control)` est le Ctrl+clic. Les autres ne suivent le principal que pendant l'édition du bureau ;
  un contrôle placé dans un autre sélectionné avec lui bouge et part avec celui-ci, pas deux fois
  (`Desktop.outermost(list)`). Un contrôle supprimé quitte la sélection, les autres restent. `Core.apart(action)`
  exécute action pendant qu'ils ne suivent pas : chacun bouge seul.
- En utilisation (`editing` à false), la souris ne sélectionne rien : c'est ainsi qu'on essaie un écran.
- Un clic n'amène pas un contrôle devant les autres : leur ordre fait partie de la conception.
- `Core.shortcut = keys => …` donne au programme ses propres raccourcis (annuler, copier) : une fonction qui renvoie
  quoi faire pour une touche, ou null. Elle est consultée pour les touches que ni le contrôle qui a le focus ni les
  menus n'utilisent.

### L'éditeur d'écrans

`Editor/screeneditor.js` est un éditeur d'écrans construit là-dessus, à ouvrir dans un programme. Le moteur ne
l'importe pas : un programme qui ne s'en sert pas ne le charge pas.

```js
import { ScreenEditor } from './Editor/screeneditor.js';

Controls.register(FactoryGauge);                       // vos propres contrôles, avant de créer l'éditeur
Actions.register('startGame', control => game.start()); // vos actions : l'éditeur propose leurs noms
const editor = new ScreenEditor({ storageKey: 'my-game-menu' });
```

- Options, toutes facultatives : `desktop`, `storageKey`, `storage` (un objet avec `get` et `set` ; le navigateur
  par défaut), `files` (un objet avec `save` et `open` ; le navigateur par défaut), `types` (ceux de la palette), `starts` (ce avec quoi démarre un nouveau contrôle d'un type),
  `screen` (une fonction qui donne la fenêtre de la première visite), `windowFactory`, `dialogFactory`, `screenActions` (les noms des actions dont la valeur est un écran : `openScreen` et `openOver` par défaut).
- Ce que le programme peut appeler : `newScreen()`, `open()`, `save()`, `load(json)`, `exportFile(name)`, `importFile()`, `undo()`, `redo()`, `copy()`, `paste()`,
  `duplicate()`, `order(front)`, `align(how)`, `add(type, x, y)`, `written()` (le JSON de l'écran), `contentText(control)`,
  `setContentText(text, control)`, `editContent(control)`, `dispose()` ; pour le projet : `addScreen(name, json)`,
  `showScreen(name)`, `openScreen(name)`, `openOver(name)`, `closeScreen()`, `renameScreen(to, name)`, `removeScreen(name)`,
  `moveScreen(by, name)`, `writtenProject()` ; et
  lire : `screen`, `selection`, `selected`, `trying`, `canUndo`, `canRedo`, `contentWindow`, `screens`, `currentScreen`.
- `examples/editor.js` est ce qu'un programme écrit : une jauge à lui, six actions, l'éditeur, et trois écrans
  pour la première visite.

| Partie | Ce qu'elle fait | Ce sur quoi elle s'appuie |
|---|---|---|
| Palette | liste tous les types ; un type se glisse sur l'écran, ou s'ajoute par un bouton | `Controls.types`, `list.dragRows`, `Controls.fromJSON` |
| Écran | la fenêtre en cours de conception | `selecting`, `Core.selection` |
| Propriétés | une ligne par valeur du contrôle sélectionné : texte, nombre, case à cocher, liste de textes ; une liste déroulante pour ce qui se choisit parmi quelques textes (`imageMode`) | `writeState()` pour montrer, `readState()` pour appliquer, `stateChoices()` pour les listes |
| Actions | une ligne « on click », « on change »… par événement du contrôle : une liste des actions déclarées ; dessous, une ligne « its value » : le texte donné à l'action | `control.actions`, `Actions.names` |
| Montre | une ligne « shows », pour un contrôle qui peut montrer une valeur du programme : une liste des noms connus (ceux que montrent les contrôles de tous les écrans, et ceux que le programme a donnés), puis « Type a name… » pour un nouveau | `control.shows`, `desktop.values`, `editor.valueNames` |
| Contenu | un bouton « Edit… » pour ce qui contient plus qu'une valeur : il s'ouvre comme un texte dans une fenêtre « Content » | `Editor/content.js`, `readState()` |
| Enregistrer, Ouvrir | le projet, tous ses écrans, dans le navigateur ; rouvert au retour sur la page | `Controls.toJSON`, `storage` |
| Écrans | une liste des écrans du projet, pour choisir celui qu'on dessine ; « Add », « Rename », « Remove », « Move up », « Move down » | `screens.js`, `Dialog` |
| Essayer l'écran | les contrôles servent au lieu d'être sélectionnés | `Core.editing = false` |
| Aimanter (« Snap ») | un contrôle déplacé ou redimensionné se colle à ses voisins ; une ligne montre à quoi | `Editor/snap.js`, `desktop.snap` |

- **Placer un contrôle le long des autres.** Pendant que la souris déplace un contrôle de l'écran, ses bords et
  son milieu se collent à ceux des autres contrôles du même parent, et aux bords et au milieu de l'intérieur de
  ce parent, dès qu'ils en sont à moins de 6 pixels. Une ligne rose, le guide, longe ce à quoi il est collé,
  jusqu'au relâchement du bouton. Le bord qu'on tire pour redimensionner se colle de la même façon.

| Pour | Faire |
|---|---|
| le placer librement, une fois | tenir Alt enfoncé pendant le déplacement |
| le placer librement, toujours | décocher « Snap » dans les outils, ou `editor.snap.enabled = false` |
| coller de plus loin | `editor.snap.distance = 10` |
| le déplacer d'un pixel, ou de dix | les flèches, ou Maj et les flèches |

  Seul ce qui est en cours de conception se colle : ni une fenêtre, ni les contrôles d'un programme en
  utilisation. Sans l'éditeur : `new Snap(desktop)` (`Editor/snap.js`) le pose sur un bureau, `dispose()` l'enlève.
  Des écarts égaux entre trois contrôles ou plus : « Spread across » ou « Spread down » dans « Align… », plus bas.
  Pas encore là : se coller aux contrôles d'un autre parent ; au doigt, ce n'est pas essayé.
- **Vos propres contrôles y entrent d'eux-mêmes** : une fois `Controls.register(FactoryGauge)` appelé, le type est dans
  la palette, le panneau montre ce que donne son `writeState()`, et une ligne apparaît pour chaque événement pour
  lequel sa classe a une méthode (`onChange`). Rien dans l'éditeur ne nomme un type ; la jauge de la démo est
  essayée ainsi. Pour une valeur choisie parmi quelques textes, la classe dit lesquels :
  `stateChoices(){ return { ...super.stateChoices(), shape: ['round', 'square'] }; }`.
- Une valeur que le contrôle refuse (un texte là où un nombre est attendu) ne change rien.
- Les trois actions de la démo (`showMessage`, `showInTitle`, `emptyTitle`) sont des exemples : un jeu déclare les siennes.
  `showMessage` affiche le texte tapé dans « its value ». Une valeur tapée sans action choisie n'est pas gardée.
- Annuler et refaire (Ctrl+Z, Ctrl+Y) gardent jusqu'à 50 états de l'écran, en JSON ; copier, coller et dupliquer
  (Ctrl+C, Ctrl+V, Ctrl+D) passent par le JSON du contrôle ; « To front » et « To back » changent l'ordre. Sur un Mac,
  Cmd fait ce que fait Ctrl.
- **Plusieurs contrôles à la fois** : Ctrl+clic ajoute un contrôle à la sélection (Cmd+clic sur un Mac). Le panneau
  dit alors combien sont sélectionnés, et montre les valeurs qu'ils ont tous : une valeur qui diffère est un champ vide
  marqué « (several) » (une case décochée, une liste où rien n'est choisi). Une valeur tapée, cochée ou choisie là est
  donnée à chacun, en un seul état à annuler ; un champ laissé tel quel ne change rien, et une valeur qu'un contrôle
  refuse n'est refusée que par lui. L'identifiant, l'image, « shows », le contenu et les événements n'y sont pas :
  chaque contrôle a les siens. Les flèches, le bouton droit, Suppr, copier, coller,
  dupliquer et l'ordre agissent sur tous, chaque geste étant un seul état à annuler ; annuler et refaire les gardent
  sélectionnés. Collés, ils gardent leurs écarts, dans le parent du principal ; dupliquée, chaque copie reste dans le
  parent de son contrôle. Un rectangle tracé depuis un endroit vide de l'écran sélectionne les contrôles qu'il touche,
  à la souris ou au doigt ; avec Ctrl, il les ajoute. Tracé depuis un endroit vide d'un panneau ou d'une page d'onglets, il sélectionne
  les contrôles posés là. Pas encore là : l'image et les événements de tous dans le panneau ; au doigt, le Ctrl+clic n'existe pas : le rectangle, ou un
  contrôle à la fois.
- **Les aligner** : la liste « Align… » des outils, ou `editor.align(how)` (`Editor/align.js`). La référence est
  une extrémité du groupe, jamais l'un de ses contrôles : un seul état à annuler, et ils restent sélectionnés. Ctrl+Maj et une
  flèche (Cmd+Maj sur un Mac) les alignent de ce côté ; la liste affiche ces touches. Pas pendant qu'un champ du panneau a les touches.

| Dans la liste | `how` | Ce que cela fait |
|---|---|---|
| Left, Centre, Right | `left`, `centre`, `right` | le bord gauche le plus à gauche, le milieu du rectangle qui les entoure tous, le bord droit le plus à droite |
| Top, Middle, Bottom | `top`, `middle`, `bottom` | la même chose, en haut et en bas |
| Same width, Same height, Same size | `width`, `height`, `size` | la plus grande, dans les limites de chaque contrôle (`minWidth`, `maxWidth`…) |
| Spread across, Spread down | `across`, `down` | des écarts égaux entre voisins ; le premier et le dernier restent. Trois contrôles ou plus |

  Des contrôles de parents différents s'alignent dans la fenêtre, chacun restant dans son parent. Ceux placés par
  ancrage (`dock`) ne bougent pas. Avec un seul contrôle, la ligne d'état dit « Select two controls or more. ».

- **Le contenu s'écrit comme un texte**, une ligne par élément ; « Apply » l'applique, et c'est un état à annuler :

| Contrôle | Le texte | Exemple |
|---|---|---|
| Arbre | une ligne par nœud ; deux espaces de plus au début la mettent sous la ligne du dessus | `Armes` puis `  Épée` |
| Barre de menus | pareil : un menu, puis ses éléments. Un élément s'écrit `Texte = action : valeur \| raccourci`, l'action, la valeur et le raccourci étant facultatifs ; une ligne de `-` est un trait de séparation ; les lignes sous un élément sont son sous-menu | `  Options = openScreen : options \| Ctrl+O` |
| Onglets | une ligne par page : son titre. Une ligne de plus ajoute une page vide, une ligne de moins retire la dernière | `Son` |
| Tableau | la première ligne donne les titres des colonnes, puis une ligne par rangée, avec `\|` entre les cases | `Épée \| 12` |

- Les pages des onglets reçoivent les types qu'on y dépose, comme la fenêtre. Pendant que l'écran est en édition, un
  clic sur un titre sélectionne les onglets et affiche cette page, pour la remplir ; `onChange()` et les actions ne
  sont pas appelés. C'est le seul cas où un clic fait plus que sélectionner : une pièce `Mouse` dit quoi avec
  `designDown()`, vide par défaut.
- Dans un tableau, une colonne garde sa largeur et sa clé quand son titre change ; une case qui est un nombre reste
  un nombre. Pour écrire `|` dans une case, ou `=` et `|` dans le texte d'un élément de menu : `\|` et `\=`.
- Ce qui n'y est pas : choisir une page par un clic en édition ; les
  icônes, les coches et les éléments grisés dans les menus ; la largeur d'une colonne, écrite.

### Un projet : plusieurs écrans

Un jeu a un menu, ses options, ses crédits. L'éditeur les garde ensemble, chacun sous son nom :

- La liste en haut des outils montre l'écran qu'on dessine et en choisit un autre. « Add » ajoute un écran vide
  (`screen2`, `screen3`…), « Rename » demande son nom, « Remove » demande avant de le supprimer. Le premier écran
  d'un projet s'appelle `main`. « Move up » et « Move down » changent l'ordre : le premier écran de la liste est
  celui qu'un programme ouvre d'abord.
- Chaque écran a ses propres états à annuler : Ctrl+Z ne change jamais un écran qu'on ne voit pas. « New » ne vide
  que l'écran qu'on dessine.
- **Ajouter, renommer, déplacer et supprimer un écran s'annulent aussi**, par Ctrl+Z ou « Undo », et se refont par
  Ctrl+Y. Un tel changement s'annule depuis l'écran affiché juste après lui (celui qu'on a ajouté, renommé ou
  déplacé, ou celui affiché après une suppression), si rien n'y a été dessiné depuis ; ailleurs, Ctrl+Z revient en
  arrière dans l'écran affiché. Un écran supprimé revient à sa place, affiché, avec ce qu'on y avait dessiné et ses
  états à annuler. Les 50 derniers changements de la liste sont gardés ; « Open », « Import » d'un projet et
  `load(json)` repartent de la liste qu'ils donnent. Pendant un essai, rien de la liste ne s'annule.
- Un bouton mène à un autre écran par une action et une valeur : `{ click: { action: 'openScreen', value: 'options' } }`,
  soit « on click : openScreen » et « its screen : options » dans le panneau. Le programme déclare ce que fait
  l'action ; dans l'éditeur : `Actions.register('openScreen', (control, value) => editor.openScreen(value))`.
- Pour une telle action, la ligne du dessous est « its screen » : une liste des écrans du projet, pour ne pas
  se tromper en tapant un nom. Un nom qu'aucun écran ne porte s'affiche avec « (not found) ». L'option
  `screenActions` dit quelles actions sont concernées.
- Renommer un écran récrit les actions qui l'ouvrent, dans tous les écrans, dans les menus et dans les états à
  annuler.
- « Try the screen » passe alors d'écran en écran ; décoché, il revient à l'écran qu'on dessinait. Un écran que
  l'essai quitte revient tel qu'il a été dessiné, et l'écran essayé aussi : ce que l'essai y a changé (une case
  cochée, un texte tapé) n'est pas gardé dans le dessin.
- **Un écran par-dessus un autre** : une pause, une question avant de quitter. L'action `openOver` montre un écran
  devant celui qui sert, qui attend derrière lui, assombri ; `closeScreen` le referme. Dans l'éditeur :
  `Actions.register('openOver', (control, value) => editor.openOver(value))` et
  `Actions.register('closeScreen', () => editor.closeScreen())`. En essai, les outils restent à portée pour finir l'essai.
- « Save », « Open », « Export » et « Import » prennent tous les écrans ensemble :
  `{ project: 1, screens: [{ name: 'main', screen: { version: 1, control: … } }, …] }`. Un écran enregistré seul
  par une version d'avant s'ouvre toujours. Importer un fichier qui ne contient qu'un écran l'ajoute au projet,
  sous le nom du fichier.
- **Les images du projet.** Dans le panneau, la ligne « image » est une liste : « (none) », les images du projet,
  « Choose a file… » et « Type an address… ». « Choose a file… » demande une image sur l'ordinateur, la range
  dans le projet sous le nom de son fichier et la donne au contrôle sélectionné. Le projet l'emporte :
  `{ project: 1, screens: […], images: { 'logo.png': 'data:image/png;base64,…' } }` ; le fichier donné par
  « Export » est donc complet, et un programme qui le lit n'a rien d'autre à aller chercher. Quand le contrôle
  sélectionné montre une image du projet, la liste finit par « Remove the image… » : l'éditeur demande
  d'abord, en disant combien de contrôles la montrent, puis la retire. Ces contrôles, dans tous les écrans, n'en
  montrent plus ; « Undo » rend à chaque écran le nom de l'image, mais pas l'image.

| Pour | Faire |
|---|---|
| ajouter une image sans le panneau | `editor.addImage(name, source, size)`, ou `await editor.chooseImage(control)` |
| en retirer une du projet | `editor.removeImage(name)` ; les contrôles qui la montraient, dans tous les écrans, n'en montrent plus |
| savoir quels contrôles la montrent | `editor.imageUses(name)` : `{ controls, screens }`, deux nombres |
| les lister | `editor.images` |
| accepter des images plus lourdes | `new ScreenEditor({ maxImageSize: 2000000 })` ; 500 000 octets chacune par défaut |

  Une image écrite dans le projet pèse un tiers de plus que son fichier, et un navigateur garde environ 5 Mo
  pour une page : quand « Save » est refusé, l'éditeur le dit, et « Export » donne toujours le fichier. Une
  image du même nom remplace celle d'avant. Annuler retire l'image du contrôle, pas du projet. Pas encore là :
  retirer depuis le panneau une image qui ne sert plus ; une réserve plus grande dans le navigateur.
- Ouvrir un projet par-dessus un autre : un écran du même nom reçoit un état de plus, que Ctrl+Z reprend ; les
  écrans que le projet ouvert ne nomme pas sont supprimés.
- Limites : dans le texte d'une barre de menus, le nom d'un écran se tape, il ne se choisit pas.

### De l'éditeur au jeu

Un projet sort de l'éditeur sous la forme d'un fichier, et un programme s'en sert sans l'éditeur :

| Qui | Fait quoi | Avec |
|---|---|---|
| Celui qui dessine | compose les écrans, nomme l'action de chaque bouton, appuie sur « Export » | l'éditeur ; il en sort un fichier `game.json` |
| Le programme | enregistre ses contrôles, déclare ses actions, lit le fichier, montre un écran | `Controls.register`, `Actions.register`, `Screens` (`screens.js`) |

```js
import { Screens } from './screens.js';

Core.editing = false;                                    // en utilisation : rien n'est déplacé ni sélectionné
Controls.register(FactoryGauge);                         // les contrôles que les écrans peuvent contenir
Actions.register('startGame', control => game.start());  // ce que font leurs boutons, décidé ici et pas dans le fichier
const screens = new Screens();
screens.load(await (await fetch('./game.json')).json()); // les noms des écrans : ['main', 'options', …]
Actions.register('openScreen', (control, value) => screens.open(value));   // un bouton d'un écran en ouvre un autre
Actions.register('openOver', (control, value) => screens.openOver(value)); // … ou le montre par-dessus celui-ci
Actions.register('closeScreen', () => screens.close());                    // … que ceci referme
screens.open(screens.names[0]);                          // sa fenêtre est créée ; celle d'avant est fermée
```

- `Screens` : `load(json)` (un projet, ou un écran seul, alors nommé `main` ; les images que le projet emporte
  reçoivent leur nom, `ThemeImages.define`), `names`, `images`, `has(name)`,
  `open(name)` (la fenêtre, ou null si aucun écran n'a ce nom), `openOver(name)`, `close()` (l'écran de
  devant), `closeAll()`, `current`, `window`, `stack` (les noms des écrans affichés, de derrière vers devant), et
  `onOpen(name, window)` à redéfinir.
- `openOver(name)` montre un écran par-dessus celui qui est affiché : sa fenêtre est modale, donc les fenêtres
  derrière elle sont assombries et ne reçoivent ni la souris ni le clavier jusqu'à `close()`. `open(name)` les
  remplace toutes.
- Un écran est recréé à chaque ouverture, tel qu'il a été dessiné ; celui qui attend derrière un autre garde ce
  qu'on y a fait. Ce que l'utilisateur y a changé (une case à cocher) est gardé par les valeurs du programme,
  ci-dessous.
- Un écran seul s'ouvre toujours sans `Screens` : `Controls.fromJSON(project.screens[0].screen)`.
- `examples/screen.js` est ce programme : il lit ce que l'éditeur a enregistré dans le navigateur, ou un fichier
  donné par « Export ».
- Le fichier contient des noms, pas des fonctions : les mêmes écrans servent à un autre programme, qui donne ses
  propres fonctions aux mêmes noms. Un nom que le programme ne déclare pas ne fait rien ; `Actions.has(name)` les trouve.
- « Import », dans l'éditeur, rouvre un fichier pour continuer à y travailler. Un fichier qui n'est ni un projet ni
  un écran est refusé, et ce qui est en cours est gardé.
- Pas encore là : cacher l'écran de derrière au lieu de l'assombrir.

### Ce que le programme garde : les valeurs

Un écran est recréé à chaque ouverture : la case « Musique » reviendrait telle qu'elle a été dessinée. Les
valeurs du programme gardent ce que l'utilisateur a réglé, par des noms, et un contrôle dit laquelle il montre :

| Qui | Fait quoi | Avec |
|---|---|---|
| Celui qui dessine | choisit `music` dans la ligne « shows » de la case à cocher, `volume` dans celle de la jauge (« Type a name… » la première fois) | l'éditeur ; `control.shows` dans le fichier |
| Le contrôle | prend la valeur quand son écran s'ouvre, la donne quand l'utilisateur la change | rien à écrire |
| Le programme | lit les valeurs, les écoute, les garde d'une visite à l'autre | `Core.values` (`values.js`) |

```js
Core.values.set('volume', 60);                           // avant d'ouvrir les écrans : d'où part le jeu
Core.values.on((name, value, before) => { if(name === 'volume') sound.volume = value / 100; });
Core.values.get('music');                                // true, false, ou undefined tant que personne ne l'a donnée
Core.values.keep(storage, 'my-game-values');             // gardées dans le navigateur, relues à la prochaine visite
```

- `Values` (chaque bureau a les siennes : `desktop.values`) : `get(name)`, `set(name, value)`, `has(name)`,
  `names`, `remove(name)`, `clear()`, `on(listener)` (renvoie la fonction qui retire l'abonné), `toJSON()`,
  `load(json)`, `keep(storage, key)` (renvoie la fonction qui l'arrête).
- Une valeur est un texte, un nombre ou un booléen ; `set` refuse le reste. Redonner la même valeur ne prévient personne.
- Ce que chaque contrôle montre :

| Contrôle | Montre | Sorte |
|---|---|---|
| Case à cocher | `checked` | booléen |
| Barre de défilement | `value` | nombre |
| Liste, liste déroulante, onglets | `selectedIndex` | nombre |
| Zone de texte | `text` | texte |
| Libellé | `text` ; il ne fait que montrer : toute valeur y est écrite comme un texte, et il n'en donne pas | texte |
| Bouton, arbre, tableau, texte riche, fenêtre | rien | |

- Deux contrôles qui nomment la même valeur se suivent, dans le même écran ou non : un libellé qui montre
  `volume` écrit le nombre que contient la jauge à côté de lui.
- Quand un écran s'ouvre, la valeur l'emporte s'il y en a une ; sinon le contrôle donne ce qui a été dessiné, qui
  est ainsi la valeur de départ du jeu. Une valeur d'une autre sorte que celle du contrôle (un texte pour une
  case à cocher) n'est pas prise.
- Le contrôle et la valeur sont comparés une fois par image, dans `update()` : l'un suit l'autre à l'image
  suivante. Une valeur prise ainsi ne lève pas d'événement `change` : les actions répondent à l'utilisateur, pas
  au programme.
- Un écran ouvert par `Screens` n'attend pas sa première image : ses contrôles prennent et donnent leurs valeurs
  tout de suite ; `onOpen` les trouve donc déjà, et un écran quitté aussitôt a donné les siennes. Pour une
  fenêtre créée autrement : `window.followValues()`.
- Un contrôle à vous y prend part en disant laquelle de ses propriétés est sa valeur : `valueKey = 'value'`
  dans sa classe (la jauge de la démo). `shownValue()` et `showValue(value)` sont à redéfinir pour plus qu'une
  propriété.
- Dans l'éditeur, rien ne suit pendant qu'on dessine un écran : il garde ce qui a été dessiné. « Try the screen »
  part d'aucune valeur, comme une première visite, et les valeurs que le programme avait reviennent à la fin.
- `keep` reçoit le stockage où il écrit (`storage` de `browser.js`, ou tout objet avec `get(key)` et
  `set(key, value)`) : le moteur lui-même ne demande rien au navigateur.
- Pas encore là : renommer une valeur partout d'un coup ; une valeur montrée par un arbre, un
  tableau ou un texte riche ; un texte fait de plusieurs valeurs (« Volume : 60 % »).

## Organisation

- Un contrôle est assemblé par une fabrique (`factory.js`) à partir de pièces
  remplaçables : souris, clavier, dessin, déplacement, thème… Elles se lisent sur le contrôle : `control.mouse`,
  `control.size`, `control.drawing`, `control.paint`.
- `dispatcher.js` contient la logique et ne connaît pas le navigateur.
- `core.js` contient les bureaux : ce que les fenêtres partagent.
- `events.js` contient les abonnés d'un contrôle ; `actions.js` les actions qu'un écran enregistré appelle par leur
  nom ; `screens.js` les écrans d'un projet, un seul affiché à la fois ; `values.js` les valeurs d'un programme, que les
  contrôles montrent et que les écrans partagent.
- `browser.js` (événements), `paint.js` (canvas) et `theme.js` (images) parlent au navigateur.
- `Controls/` contient les contrôles prêts à l'emploi, `Editor/` l'éditeur d'écrans, `examples/` les démos, `tests/` les tests.
- Une fenêtre n'est repeinte que si son image change : le pinceau (`Paint`) note les ordres de dessin de chaque
  image et les compare à ceux de la précédente. Il n'y a rien à appeler après un changement. Qui peint lui-même
  sur `paint.context` est peint à chaque image, comme avant.
- Le dessin est net sur les écrans à haute densité (Retina, Windows à 125 % ou plus) : le canvas reçoit
  autant de pixels que l'écran en a, jusqu'à `PaintCanvas.maxDensity` (2 par défaut, réglable).

## Tester

`npm test` vérifie la logique en quelques secondes, sans navigateur et sans rien installer. Il faut Node 22 ou
plus (`engines` dans `package.json`) : les versions de Node encore maintenues.

`npm run test:browser` ouvre Control dans Chromium, Firefox et WebKit (le moteur de Safari), avec
[Playwright](https://playwright.dev). Il faut installer une fois l'outil et ses navigateurs
(plus d'un gigaoctet) :

```
npm install
npx playwright install
```

GitHub lance les deux à chaque envoi : `npm test` sur Windows et Linux avec Node 22, 24 et 26, les navigateurs sur Linux
avec Node 26, gardés d'un envoi à l'autre. macOS est vérifié avec Node 26 une fois par semaine, le lundi matin, et à la demande
(« Run workflow » sur la page Actions, `.github/workflows/macos.yml`) : ses machines sont rares, et GitHub annule une
vérification qui en a attendu une 15 minutes, ce qui, à chaque envoi, s'affichait comme annulé sans rien dire du code. Un nouvel envoi arrête les vérifications du précédent, qui s'affichent alors comme annulées.

## État du projet

Version alpha : les noms et le comportement peuvent encore changer.
