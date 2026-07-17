# Détection du contour d'une planche

## 1. Le but

Chaque planche du cadastre est un scan posé sur un **fond transparent** : le
papier occupe une forme quelconque (souvent un quadrilatère aux bords un peu
déchirés) au milieu d'une image rectangulaire, et tout le reste est transparent.
Cette forme est décrite par le **canal alpha** de l'image (voir
[transformation.fr.md](transformation.fr.md) §9 pour le rôle de l'alpha dans la
composition).

On veut extraire une **polyligne fermée** qui épouse le bord de cet objet — la
frontière entre le papier et le vide. À terme, ce contour servira à masquer, à
adoucir les coutures ou à découper proprement ; pour l'instant, on l'affiche en
jaune vif afin de juger la détection à l'œil.

Trois cas donnent un contour **trivial** — le rectangle du cadre entier
`[[0,0],[0,h],[w,h],[w,0]]` :

- l'image n'a **pas de canal alpha** (rien à détourer) ;
- l'algorithme **échoue** (masque vide, ou objet dégénéré) ;
- il y a **plusieurs objets** distincts (on refuse de choisir).

Le code tient en une fonction, [`compute_outline`](backend/app/outline.py), et
enchaîne quatre étapes. Ce document explique ce que fait *chacune* et *comment* —
pas seulement « on a appelé OpenCV ».

---

## 2. Vue d'ensemble : quatre étapes

| # | Étape | Primitive OpenCV | Rôle |
|---|---|---|---|
| 1 | Binariser l'alpha | seuillage (`alpha >= 127`) | transformer l'opacité continue en masque *oui/non* |
| 2 | Suivre les contours | `findContours` | tracer la frontière de chaque objet (algo de Suzuki & Abe) |
| 3 | Mesurer et compter | `contourArea` | écarter la poussière, compter les objets |
| 4 | Simplifier | `approxPolyDP` | réduire des milliers de points de bord à quelques sommets |

Les étapes 2 à 4 travaillent sur une **image binaire** : la 1 est donc un
préalable obligatoire, pas une commodité.

---

## 3. Étape 1 — Binariser le canal alpha (seuillage)

Le canal alpha est une image en niveaux de gris : pour chaque pixel, un entier de
`0` (totalement transparent) à `255` (totalement opaque). Entre les deux, les
valeurs intermédiaires viennent de l'**anticrénelage** (*anti-aliasing*) du scan :
sur le bord du papier, un pixel à cheval sur le vide et la matière reçoit un
alpha partiel, ce qui adoucit visuellement la marche (voir
[transformation.fr.md](transformation.fr.md) §8).

Or les algorithmes de contour ne raisonnent pas sur une opacité *continue* : ils
ont besoin d'une réponse binaire — un pixel est **dans** l'objet ou **dehors**.
On **seuille** donc :

```
masque(i,j) = 1  si  alpha(i,j) >= 127
              0  sinon
```

Le seuil `127` est le milieu de la plage `0..255` : c'est l'**isoligne 50 %**
d'opacité. Concrètement, on tranche le dégradé anticrénelé exactement à mi-hauteur
— un pixel plus qu'à moitié opaque est compté comme papier. Ce choix est
délibérément **permissif** (pour *entourer* l'objet on préfère le prendre un peu
large) ; il diffère volontairement des autres seuils du projet, plus stricts
(`ALPHA_OPAQUE = 200` dans l'analyse colorimétrique, `alpha <= 254 → 0` pour le
masque dur de composition). Le résultat est une **image binaire**, aussi appelée
**masque** : c'est la matière première des trois étapes suivantes.

---

## 4. Étape 2 — Suivre les contours : l'algorithme de Suzuki & Abe

C'est le cœur du sujet. `cv2.findContours` n'est pas une boîte noire magique :
il implémente un algorithme précis et nommé.

> **Oui, c'est bien celui-là.** OpenCV utilise l'algorithme de **Satoshi Suzuki
> et Keiichi Abe (1985)**, *« Topological Structural Analysis of Digitized Binary
> Images by Border Following »*. Le dépôt que tu citais
> (`RajdeepMondal/Contour-Detection`) en est une ré-implémentation pédagogique
> fidèle.

### 4.1 L'idée : le suivi de bord (*border following*)

Un **contour**, ici, c'est un **bord** : la frontière entre une zone de `1`
(objet) et une zone de `0` (fond). L'algorithme repose sur une opération
élémentaire, le **suivi de bord** : partant d'un pixel de frontière, on « longe
le mur » en tournant toujours du même côté, jusqu'à revenir au point de départ.
On récupère ainsi la suite ordonnée des pixels de la frontière.

Comment on longe ? Chaque pixel a **huit voisins** (le **voisinage de Moore**,
c'est la *connexité 8*). Depuis le pixel de bord courant, on examine ses voisins
**en rotation**, en repartant juste après la direction d'où l'on vient ; le
premier voisin à `1` rencontré est le prochain pixel du bord. En répétant, on
tourne autour de l'objet comme on suivrait le contour d'une pièce en gardant la
main sur le mur.

### 4.2 Trouver *où* commencer : balayage et types de bord

Pour découvrir tous les bords, l'algorithme fait un **balayage raster** de
l'image (ligne par ligne, de gauche à droite) et guette deux transitions
caractéristiques :

- **Début de bord *extérieur*** : un pixel `1` dont le voisin de **gauche** est
  `0`. On vient d'« entrer » dans un objet par sa gauche → c'est le point de
  départ de sa frontière externe.
- **Début de bord de *trou*** : un pixel `1` dont le voisin de **droite** est
  `0`. On est à l'intérieur d'un objet et on longe le rebord d'une cavité.

Cette distinction est l'apport majeur du papier de 1985 : il ne se contente pas
de trouver *les* bords, il sait dire lequel est un contour **extérieur** et
lequel borde un **trou**.

### 4.3 Numéroter et marquer (pour ne pas boucler)

À chaque nouveau bord découvert, on attribue un **numéro unique** (le *NBD*,
« Newest Border Detected »). Pendant qu'on suit un bord, on **marque** ses pixels
avec ce numéro (des valeurs signées permettent de noter le bord et son côté). Ce
marquage a un but pratique décisif : quand le balayage raster reprend et retombe
sur un bord **déjà tracé**, le marquage lui dit « déjà vu, ne recommence pas ».
Sans lui, on retracerait le même contour à chaque ligne.

### 4.4 La hiérarchie topologique (*surroundness*)

En suivant qui est « à l'intérieur de qui », l'algorithme construit un **arbre
d'emboîtement** : chaque bord connaît son **bord parent** — celui qui l'entoure
immédiatement. Extérieurs et trous **alternent** quand on s'enfonce : le cadre
contient un objet (extérieur), qui peut contenir un trou, qui peut contenir un
autre objet, etc. C'est cette relation de *surroundness* qu'OpenCV renvoie sous
forme de `hierarchy`.

### 4.5 Nos deux réglages : `RETR_EXTERNAL` et `CHAIN_APPROX_SIMPLE`

**`RETR_EXTERNAL`** : on ne garde **que les bords les plus extérieurs** (le
premier niveau de l'arbre), en ignorant les trous. C'est exactement ce que veut
dire « une polyligne qui *entoure* l'objet » : un objet en forme d'anneau
(*donut*) ne produit **pas** un second contour — son trou intérieur est écarté.
(Les autres modes existent : `RETR_LIST` = tout à plat, `RETR_CCOMP` = deux
niveaux, `RETR_TREE` = l'arbre complet.)

**`CHAIN_APPROX_SIMPLE`** : comment stocker la suite de pixels d'un bord ?
- `CHAIN_APPROX_NONE` garderait **tous** les pixels de la frontière — l'encodage
  brut est un **code de chaîne de Freeman** (un point de départ + une suite de
  directions, chacune parmi les 8 voisins).
- `CHAIN_APPROX_SIMPLE` **compresse les segments** horizontaux, verticaux et
  diagonaux en ne gardant que leurs **extrémités**. Un rectangle parfait revient
  ainsi à 4 points au lieu de tout son périmètre. C'est déjà une première
  simplification, gratuite et sans perte sur les parties droites.

À la sortie de cette étape, on a donc, pour chaque objet, une liste ordonnée de
points `(x, y)` — la frontière, déjà dégrossie.

---

## 5. Étape 3 — Mesurer et compter : l'aire des contours

`findContours` peut renvoyer plusieurs contours. Il faut (a) écarter la
**poussière** — de minuscules taches de quelques pixels dues à l'anticrénelage ou
au bruit de scan — et (b) **compter les vrais objets** pour appliquer la règle
« plusieurs objets = échec ».

L'outil est **`cv2.contourArea`**, qui calcule l'**aire** délimitée par une
polyligne fermée. Il n'énumère pas les pixels : il applique la **formule du
lacet** (*shoelace*, une forme discrète du **théorème de Green**). Pour des
sommets `(x₀,y₀), …, (xₙ,yₙ)` :

```
Aire = ½ · | Σ (xᵢ · yᵢ₊₁ − xᵢ₊₁ · yᵢ) |
```

Géométriquement, chaque terme est le double de l'aire (signée) du triangle
origine–sommetᵢ–sommetᵢ₊₁ ; leur somme se télescope pour donner l'aire du
polygone. Le signe encode le **sens de parcours** (*winding*, horaire ou
trigonométrique) ; comme seule la taille nous intéresse, on prend la valeur
absolue.

On garde alors les contours dont l'aire dépasse une **fraction de l'image** :

```
aire_min = MIN_AREA_FRAC × largeur × hauteur      (MIN_AREA_FRAC = 0,5 %)
objets = [ c pour c dans contours si contourArea(c) >= aire_min ]
```

- une poussière (bien en dessous de 0,5 % de l'image) est **filtrée** ;
- s'il reste **exactement un** objet → on continue vers l'étape 4 ;
- s'il en reste **zéro** (masque vide / échec) ou **deux ou plus** (plusieurs
  objets) → repli sur le rectangle (voir §7).

Note : `contourArea` d'un contour extérieur mesure l'aire *pleine*, trou compris
— ce qui est correct ici, puisque `RETR_EXTERNAL` ne nous a de toute façon donné
que des contours externes (pas de double comptage possible).

---

## 6. Étape 4 — Simplifier : Ramer–Douglas–Peucker

Même après `CHAIN_APPROX_SIMPLE`, le bord d'un scan réel est **crénelé** : ses
diagonales anticrénelées deviennent des escaliers, et le contour peut compter des
centaines de petits segments. On veut une polyligne **lisible** — quelques
dizaines de sommets qui suivent la forme sans en épouser chaque marche d'escalier.

C'est le rôle de **`cv2.approxPolyDP`**, qui implémente l'algorithme de
**Ramer–Douglas–Peucker** (RDP). C'est un « diviser pour régner » récursif :

1. On relie le **premier** et le **dernier** point de la courbe par un segment.
2. On cherche, parmi les points intermédiaires, celui dont la **distance
   perpendiculaire** à ce segment est **maximale**.
3. Si cette distance dépasse une **tolérance ε** (*epsilon*), ce point est jugé
   *essentiel* : on le **garde**, et on relance récursivement l'algorithme sur les
   deux moitiés `[début … point]` et `[point … fin]`.
4. Sinon, tous les points intermédiaires sont à moins de ε du segment : on les
   **jette** tous, le segment les résume assez bien.

La **garantie** est nette : chaque point du contour d'origine reste à **moins de
ε** de la polyligne simplifiée. ε règle donc directement le compromis
fidélité/simplicité.

On fixe ε en **fraction du périmètre** du contour, mesuré par `cv2.arcLength`
(simple somme des distances euclidiennes entre points consécutifs) :

```
ε = APPROX_EPSILON_FRAC × arcLength(contour, fermé=True)   (APPROX_EPSILON_FRAC = 0,2 %)
approx = approxPolyDP(contour, ε, fermé=True)
```

Le prendre relatif au périmètre rend le réglage **indépendant de la taille** de
la planche. `APPROX_EPSILON_FRAC` est le principal bouton à tourner : **plus
bas** = plus fidèle aux bords déchirés (plus de sommets) ; **plus haut** =
polygone plus net (les tutoriels citent souvent 1 à 5 % ; on part plus bas pour
rester fidèle). Enfin, `fermé=True` signale une polyligne **fermée** : le premier
et le dernier sommet sont reliés implicitement (on ne duplique **pas** le premier
point en fin de liste — même convention que le rectangle de repli à 4 points).

---

## 7. Les cas de repli (le rectangle trivial)

Par sécurité, `compute_outline` retombe sur le cadre entier
`[[0,0],[0,h],[w,h],[w,0]]` dans tous les cas douteux :

- **pas 4 canaux** (image en niveaux de gris ou BGR sans alpha) → rien à détourer ;
- **masque (quasi) vide** → aucun objet ;
- **masque (quasi) plein** (`>= FULL_COVER_FRAC = 99,9 %` du cadre) → une image
  presque entièrement opaque n'a pas de contour intéressant, autant renvoyer le
  cadre ;
- **≠ 1 objet** après filtrage par l'aire → échec ou pluralité ;
- **moins de 3 sommets** après simplification → polygone dégénéré.

Ces gardes suivent la consigne stricte « plusieurs objets = échec » : on ne tente
aucune heuristique de « objet dominant », on préfère un repli explicite et lisible.

---

## 8. Lexique du traitement d'image

- **Canal alpha** — canal d'**opacité** d'un pixel (0 = transparent, 255 =
  opaque). Une image **RGBA** a quatre canaux ; OpenCV les ordonne en **BGRA**.
- **Seuillage** (*thresholding*) — binariser une image en comparant chaque pixel
  à une valeur seuil.
- **Image binaire / masque** — image à deux valeurs (dans/dehors, 1/0).
- **Anticrénelage** (*anti-aliasing*) — lissage des bords par des valeurs
  intermédiaires ; l'artefact inverse (bords en escalier) est le **crénelage**
  (*aliasing*).
- **Connexité 4 / 8** — définition du voisinage d'un pixel : 4 (arêtes) ou 8
  (arêtes + coins).
- **Voisinage de Moore** — les 8 pixels entourant un pixel (connexité 8).
- **Balayage raster** (*raster scan*) — parcours de l'image ligne par ligne, de
  gauche à droite.
- **Composante connexe** — un groupe maximal de pixels « objet » tous reliés de
  proche en proche ; ici, un « objet ».
- **Contour / bord** (*border*) — frontière entre une zone objet et une zone fond.
- **Suivi de bord** (*border following*) — tracer un contour en le longeant pixel
  à pixel.
- **Code de chaîne de Freeman** — encodage d'un contour par un point de départ +
  une suite de directions (0–7 pour les 8 voisins).
- **Contour extérieur vs contour de trou** — frontière externe d'un objet vs
  rebord d'une cavité interne.
- **Hiérarchie topologique** (*surroundness*) — relation « qui entoure qui » entre
  contours emboîtés.
- **Polyligne / polygone** — suite de sommets reliés par des segments ; **fermée**
  quand le dernier rejoint le premier.
- **Sens de parcours** (*winding*) — ordre horaire ou trigonométrique des sommets.
- **Périmètre** (`arcLength`) — longueur totale d'un contour.
- **Aire** (`contourArea`) — surface délimitée, via la **formule du lacet**
  (*shoelace*) / le **théorème de Green**.
- **Simplification de polyligne** — réduire le nombre de sommets en conservant la
  forme ; ici **Ramer–Douglas–Peucker** (RDP).
- **Distance perpendiculaire** — écart d'un point à un segment, mesuré
  perpendiculairement ; le critère de RDP.
- **Epsilon (ε) / tolérance** — écart maximal admis lors d'une simplification.

---

## 9. Récapitulatif

1. **Binariser** le canal alpha au seuil 127 → masque objet/fond.
2. **Suivre les contours** (`findContours`, Suzuki & Abe) en ne gardant que les
   bords **extérieurs** (`RETR_EXTERNAL`), déjà dégrossis (`CHAIN_APPROX_SIMPLE`).
3. **Mesurer** l'aire (`contourArea`, formule du lacet) pour filtrer la poussière
   et **compter** les objets — un seul, sinon repli.
4. **Simplifier** le contour (`approxPolyDP`, Ramer–Douglas–Peucker) à ε = 0,2 %
   du périmètre → une polyligne fermée de quelques sommets.

En cas de doute (pas d'alpha, échec, plusieurs objets), on renvoie le **rectangle
du cadre**.

---

### Sources

- Suzuki, S. & Abe, K. (1985), *Topological Structural Analysis of Digitized
  Binary Images by Border Following*, CVGIP 30(1), 32–46 — l'algorithme de
  `findContours`.
- [OpenCV : Contours — Getting Started](https://docs.opencv.org/4.x/d4/d73/tutorial_py_contours_begin.html)
- [OpenCV Contour Approximation (Ramer–Douglas–Peucker) — PyImageSearch](https://pyimagesearch.com/2021/10/06/opencv-contour-approximation/)
- [Contour Detection using OpenCV — LearnOpenCV](https://learnopencv.com/contour-detection-using-opencv-python-c/)
- Douglas, D. & Peucker, T. (1973), l'algorithme de simplification de polyligne.
