# Texte enrichi : compte rendu

Ce dossier ajoute à Control un champ de texte enrichi : gras, italique, souligné, barré, couleur, taille, police, titres, alignement, listes à puces et numérotées, retrait, images dans le texte.

Pour l'essayer : servir le dossier `Control` par un serveur web local et ouvrir `Controls/RichText/demo.html`.

*Le 11 décembre 2026, à votre demande, le dossier `RichText` et `controltext.js` ont été déplacés dans `Control/Controls/`, le dossier des contrôles de base. Les chemins de ce compte rendu suivent ; seuls les imports ont changé dans le code (`../` devient `../../` vers le cœur de Control, et l'image de la démo devient `../../Background.jpg`).*

## 1. Ce qui a été fait

| Fichier | Rôle | Lignes |
|---|---|---|
| `richstyle.js` | `CharStyle` (style de caractères) et `ParagraphStyle` (style de paragraphe) | 167 |
| `richdocument.js` | `RichDocument` : le texte, ses styles, ses paragraphes, ses images | 339 |
| `richlayout.js` | `RichLayout` : la mise en lignes (repli, hauteurs, alignement, listes) | 361 |
| `controlrichtext.js` | `ControlRichText` : le contrôle (curseur, sélection, historique, gestes) | 663 |
| `drawrichtext.js` | `DrawRichText` : le dessin | 136 |
| `inputrichtext.js` | `MouseRichText`, `KeyboardRichText` : souris et clavier | 90 |
| `factoryrichtext.js` | `FactoryRichText`, et le point d'entrée du dossier | 26 |
| `demo.html`, `demo.js` | La page de démonstration | 133 |

Deux fichiers existants ont été modifiés : `Control/runtime.js`, puis `Control/dispatcher.js` à votre demande (voir le point 4).

Utilisation :

```js
import { FactoryRichText } from './Controls/RichText/factoryrichtext.js';

const editor = new FactoryRichText().create(20, 20, 500, 300);
form.add(editor);
editor.insertAtCursor('Bonjour');
editor.select(0, 7);
editor.toggleBold();
const saved = editor.toJSON();   // à enregistrer
editor.fromJSON(saved);          // à relire
```

## 2. Comment c'est construit

### Le document : un texte et des étiquettes

Le document n'est pas un arbre (document, paragraphes, morceaux). C'est une « chaîne attribuée », le modèle de Quill et de la plupart des éditeurs en ligne :

- `text` : tout le texte, dans une seule chaîne. Un `'\n'` termine un paragraphe. Une image y occupe un caractère réservé (`OBJECT`, U+FFFC).
- `runs` : des morceaux qui se suivent et couvrent tout le texte. Chacun a une longueur et un style de caractères. Deux voisins de même style sont toujours réunis.
- `paragraphs` : un style par paragraphe (alignement, liste, titre, retrait).

Ce choix a trois conséquences utiles :

1. Une position reste un simple nombre, comme dans `ControlText`. Le curseur, la sélection, les mots et le clic se calculent de la même façon.
2. Toute modification passe par une seule méthode, `splice(début, fin, fragment)`. Les autres (`replace`, `insertImage`…) l'appellent.
3. Les tableaux ne sont jamais modifiés sur place : on en crée de nouveaux. Garder un état pour « annuler » ne copie donc rien.

Les styles sont partagés : `CharStyle.get({ bold: true })` rend toujours le même objet pour les mêmes valeurs. On compare deux styles avec `===`, et mille morceaux en gras ne créent qu'un style.

### La mise en page

`RichLayout` découpe chaque paragraphe en « atomes » : un mot avec ses espaces, ou une image. Il remplit les lignes atome par atome.

- Un mot écrit en plusieurs styles n'est pas coupé entre deux styles.
- Un mot plus large que la ligne est coupé au caractère.
- Chaque ligne a sa hauteur : celle de sa plus grande police ou de sa plus grande image. Tous les segments reposent sur la même ligne de base.
- L'alignement, le retrait, la puce ou le numéro sont calculés ici.

Les largeurs mesurées sont gardées en mémoire. La mise en page n'est refaite que si le document, la largeur ou la police change.

### Le contrôle

`ControlRichText` n'hérite pas de `ControlText` : son texte n'est pas une chaîne, et ses lignes n'ont pas toutes la même hauteur. Il en reprend les noms de méthodes et les gestes, pour qu'on passe de l'un à l'autre sans surprise.

Ce qui est propre au texte enrichi :

- **Le style de frappe.** Ctrl+B sans sélection règle le style du prochain caractère. Il est oublié dès que le curseur bouge.
- **Les listes.** Entrée continue la liste ; Entrée sur un élément vide en sort. Tab et Maj+Tab changent le retrait. Retour arrière au début d'un élément retire la liste, puis le retrait, puis rejoint le paragraphe d'avant.
- **Les titres.** Entrée à la fin d'un titre commence un paragraphe normal.
- **Le presse-papiers.** Le texte simple part dans le presse-papiers commun. La mise en forme et les images sont gardées à part dans Control : recoller le même texte dans un champ enrichi les retrouve.
- **L'enregistrement.** `toJSON()` et `fromJSON(json)`. Un JSON invalide est refusé en entier et laisse le document comme avant.

## 3. Ce qui manque

Je le dis clairement, pour qu'on ne le découvre pas à l'usage.

- **Pas de tableaux, de colonnes, de pages, ni de texte qui contourne une image.** Le modèle plat ne les porte pas : il faudrait un arbre. J'avais dit plus tôt qu'un arbre était nécessaire dès les listes et les images : c'était trop fort, le modèle plat les porte très bien.
- **Pas de texte justifié, pas de liens, pas de surlignage, pas d'exposant.**
- **Le formatage ne passe pas vers d'autres logiciels.** Copier depuis le champ vers Word donne du texte simple, et inversement. Il faudrait lire et écrire du HTML dans le presse-papiers.
- **Les images ne se redimensionnent pas à la souris**, et ne peuvent pas être collées depuis le presse-papiers.
- **Pas de barre d'outils dans Control.** Control n'a pas de bouton. La démonstration utilise des boutons HTML.
- **Écriture de droite à gauche (arabe, hébreu) : non gérée.** Comme dans `ControlText`.
- **Très longs documents.** La mise en page est refaite en entier à chaque modification. C'est sans effet sur quelques pages ; sur des centaines, il faudrait ne refaire que le paragraphe modifié.

## 4. Ce qui a changé dans runtime.js et dispatcher.js

Trois choses ne pouvaient venir que du navigateur. Elles servent le champ enrichi, et aussi le champ de texte simple (`ControlText`), sans modifier celui-ci. Depuis, `ControlText` a reçu ses propres `mouseCursor()` et `acceptsKey(keys)` : il montre la barre de texte au survol et dit lui-même de quelles touches il se sert.

**Le défaut avant.** Aucune touche n'était annulée : Tab quittait la page, Espace la faisait défiler, Ctrl+U ouvrait le code source en plus de souligner. Le presse-papiers était interne à Control : impossible de coller un texte venu d'ailleurs. Les accents à touche morte (`^` puis `e`) dépendaient de ce que le navigateur voulait bien mettre dans l'événement de touche.

**Le partage des rôles.** `runtime.js` parle au navigateur et ne connaît aucun contrôle. `dispatcher.js` connaît les contrôles et ne connaît aucun navigateur. Dans une première version, `runtime.js` lisait `Core.focus` lui-même, parce que je n'avais pas le droit de modifier le répartiteur ; ce code a été déplacé dans le répartiteur, et `runtime.js` n'importe plus `Core`.

**Dans dispatcher.js** (ce que tout support peut demander) :

| Méthode | Rôle |
|---|---|
| `acceptsText()` | Un champ de texte a-t-il le focus ? |
| `text(text)` | Remet au champ un texte écrit par le support. |
| `copy()`, `cut()` | Rendent le texte à mettre dans le presse-papiers du support, ou `""`. |
| `paste(text)` | Remet au champ le texte du presse-papiers du support. |
| `keyDown(keys)` | Rend maintenant `true` si le champ de texte se sert de la touche. |
| `pointerMove(…)` | Rend le curseur choisi par le contrôle survolé, quand Control ne demande rien. |

Un « champ de texte » est le contrôle qui a le focus, s'il a les méthodes `insertAtCursor` et `paste`. Deux méthodes facultatives sont lues : `acceptsKey(keys)` (le champ dit de quelles touches il se sert ; sinon le répartiteur applique la liste habituelle d'un champ de texte) et `mouseCursor()` (le contrôle survolé choisit son curseur).

**Dans runtime.js** (ce qui est propre au navigateur) :

1. **Une zone de saisie invisible.** Tant qu'un champ de texte a le focus dans Control, une zone de texte d'un pixel a le focus du navigateur. Le navigateur y écrit les caractères composés (touche morte, méthode de saisie des claviers asiatiques, panneau d'émojis), et `runtime.js` les remet au répartiteur par `text`.
2. **Le presse-papiers du système.** Ctrl+C, Ctrl+X et Ctrl+V déclenchent les événements `copy`, `cut` et `paste` du navigateur, que `runtime.js` traduit en `copy()`, `cut()` et `paste(text)` du répartiteur.
3. **Les touches annulées.** Si `keyDown` rend `true`, le navigateur ne se sert plus de la touche. F5, Ctrl+R, Ctrl+T et les autres raccourcis du navigateur lui restent.

**Ce qui ne change pas.** Un contrôle qui n'est pas un champ de texte reçoit ses touches comme avant, et aucune n'est annulée. Si un autre élément de la page a le focus du navigateur (un `<input>` de la page hôte), la zone de saisie ne le lui prend pas.

**Deux points à connaître.**

- Si le support ne sait pas créer une vraie zone de saisie, `runtime.js` s'en passe et les champs marchent par les touches seules, comme avant. Cette garde existe pour une raison précise : les tests de la vue de MapIso chargent `runtime.js` avec un faux document très simple, dans `tests/view/harness.js`, que je n'avais pas le droit de modifier.
- La fenêtre de choix d'une méthode de saisie (claviers asiatiques) s'ouvre en haut à gauche de la page, et non près du curseur : la zone invisible ne suit pas le curseur.

## 5. Vérifications

**Tests sous Node** (dans `MapIso/tests/control`, hors du dépôt comme les autres) :

- `richtext.test.js` : 109 tests. Styles, document, mise en page, puis le contrôle piloté par le répartiteur comme le ferait le navigateur : frappe, mise en forme, listes, images, dessin, annuler, presse-papiers, enregistrement, souris, défilement. Sept d'entre eux appellent directement les nouvelles méthodes du répartiteur.
- `runtime.test.js` : 31 tests. `runtime.js` chargé avec un faux navigateur : zone de saisie, touches annulées, touche morte, méthode de saisie, presse-papiers, curseur.
- La suite complète de MapIso passe : 87 groupes, aucun échec.

**Mutations.** Un script introduit un défaut à la fois dans le code (une garde retirée, un `<` changé en `<=`, un `&&` en `||`…) et vérifie qu'un test échoue. Les premiers passages ont montré des trous : les mots, les émojis, le dessin de la sélection et du curseur, plusieurs cas limites. 46 tests ont été ajoutés pour les combler (40 pour le dossier, 6 pour `runtime.js`), sans qu'aucun ne révèle de défaut dans le code. Résultat final :

| Fichier | Mutations détectées |
|---|---|
| `richstyle.js` | 49 sur 50 |
| `richdocument.js` | 141 sur 156 |
| `richlayout.js` | 108 sur 146 |
| `controlrichtext.js` | 147 sur 198 |
| `drawrichtext.js` | 38 sur 45 |
| `inputrichtext.js` | 12 sur 13 |
| `runtime.js` | 38 sur 50 |
| `dispatcher.js`, le code ajouté | toutes |
| Total, hors `dispatcher.js` | 533 sur 658 (81 %) |

Les chiffres de `runtime.js` sont ceux d'après le déplacement : le fichier est plus court. J'ai lu les mutations qui restent. Elles sont de trois sortes : celles qui ne changent rien au comportement (une borne où les deux écritures donnent le même résultat, une garde de simple économie) ; quelques seuils fins de la souris (zone de la barre de défilement au pixel près, délai exact du double clic) ; et, dans `runtime.js`, du code ancien que les tests de la vue de MapIso couvrent déjà.

**Dans Edge** (sans fenêtre, par une page de sonde) :

- la démonstration s'affiche correctement : titres, styles mêlés, liste numérotée à deux niveaux, image, paragraphe centré, sélection, barre de défilement ;
- la zone de saisie prend le focus, le rend, et ne le prend pas à un `<input>` de la page ;
- les touches attendues sont annulées, les autres non ;
- copier, couper, coller par les événements du navigateur, avec leur propre presse-papiers d'essai : le vôtre n'a pas été touché ;
- les sondes existantes du champ de texte simple et de MapIso donnent le même relevé qu'avant la modification de `runtime.js`, et encore après le déplacement vers `dispatcher.js`.

**À la main, sur un vrai clavier.** Les événements de la sonde sont fabriqués par un script : ils ne prouvent pas que le navigateur envoie les siens dans l'ordre attendu. Vous avez donc fait deux vérifications dans `demo.html`, le 10 décembre 2026, et les deux sont bonnes :

1. taper `^` puis `e` donne un seul `ê` ;
2. un texte copié dans un autre logiciel se colle dans le champ, et l'inverse.

## 6. Défauts connus

Deux défauts étaient notés ici. Ils sont traités (10 décembre 2026).

- **Alt+flèche gauche déplaçait le curseur**, en plus de faire revenir le navigateur à la page précédente. Corrigé : le clavier du champ enrichi, comme celui de `ControlText`, ignore toute touche tapée avec Alt seul. AltGr écrit toujours.
- **Les touches tapées dans un champ HTML de la page allaient aussi à Control.** Réglé pour le cas courant : un clic hors de tout contrôle retire maintenant le focus de Control (`dispatcher.js`), donc cliquer dans un champ HTML désactive le champ de Control. Cliquer à côté d'un champ le désactive aussi.

Trois cas restent ouverts, qu'aucune page n'a aujourd'hui :

1. un élément HTML atteint sans clic, par la touche Tab ou par programme : Control garde son focus et reçoit aussi les touches ;
2. un élément HTML posé par-dessus un canvas : Control calcule le survol par coordonnées, croit que le clic est pour le contrôle du dessous et lui donne le focus. Ce cas dépasse le clavier : le clic agit aussi sur ce contrôle ;
3. un élément HTML qui arrête son clic avant qu'il n'arrive à Control : Control garde son focus. Les boutons de la démonstration le font exprès, pour que le champ garde sa sélection.

Le jour où une page superposera du HTML à un canvas, il faudra traiter la souris et le clavier ensemble.

## 7. Suites possibles

Par ordre d'utilité, à mon avis :

1. Un contrôle bouton dans Control, puis une vraie barre d'outils.
2. Le presse-papiers en HTML, pour échanger la mise en forme avec d'autres logiciels.
3. Redimensionner une image à la souris.
