# Recalage et composition géométrique

## 1. Le problème

On dispose d'une image de **référence** (une vue d'ensemble du territoire) et de
N **planches**, chacune couvrant une sous-région, photographiées ou scannées
séparément. Chaque planche est prise sous un angle et à une distance différents :
elle est donc non seulement décalée et tournée par rapport à la référence, mais
aussi **déformée en perspective** (un rectangle du terrain devient un
quadrilatère quelconque sur la photo).

Recaler une planche = trouver la transformation géométrique qui envoie ses pixels
à leur bonne place dans le repère de la référence. La question est : *quelle
famille de transformations* ?

---

## 2. Pourquoi une homographie ?

Passons en revue les familles, de la plus pauvre à la plus riche :

| Transformation | Degrés de liberté | Ce qu'elle préserve | Ce qu'elle ne peut pas faire |
|---|---|---|---|
| Translation | 2 | tout sauf la position | tourner, redimensionner |
| Similarité (transl.+rot.+échelle) | 4 | les angles | déformer |
| Affine | 6 | le parallélisme | la perspective (fuyantes) |
| **Homographie** | **8** | l'alignement (les droites restent droites) | — |

Une planche photographiée d'un plan **plat** (une feuille de cadastre) vue sous
un angle subit une **projection perspective**. Deux droites parallèles sur la
feuille (les bords d'une rue) convergent sur la photo. Une transformation affine
conserve le parallélisme : elle est donc incapable de représenter cette
convergence. L'**homographie** est la transformation la plus générale qui envoie
un plan sur un autre plan par projection : c'est *exactement* le modèle physique
d'un plan plat photographié. Elle ne conserve que le fait que « les droites
restent droites ».

---

## 3. Coordonnées homogènes et division perspective

L'homographie ne s'exprime pas comme une simple matrice 2×2 appliquée à `(x, y)`.
On passe par les **coordonnées homogènes** : on représente un point du plan
`(x, y)` par un triplet `(x, y, 1)`, défini à un facteur d'échelle près —
c'est-à-dire que `(x, y, 1)` et `(λx, λy, λ)` désignent le même point.

L'homographie est alors une **matrice 3×3** notée `H` :

```
        ⎡ h₀  h₁  h₂ ⎤
   H =  ⎢ h₃  h₄  h₅ ⎥
        ⎣ h₆  h₇  h₈ ⎦
```

On applique `H` au point homogène, ce qui donne un nouveau triplet `(x', y', w')` :

```
   ⎡ x' ⎤       ⎡ x ⎤
   ⎢ y' ⎥ = H · ⎢ y ⎥
   ⎣ w' ⎦       ⎣ 1 ⎦
```

puis on **revient au plan** en divisant par la troisième coordonnée — c'est la
*division perspective* :

```
   X = x' / w'        Y = y' / w'
```

C'est cette division par `w' = h₆x + h₇y + h₈` (non constante, car elle dépend de
`x` et `y`) qui produit l'effet de perspective — le « rapprochement » non linéaire
des points lointains. Une transformation affine correspond au cas particulier
`h₆ = h₇ = 0, h₈ = 1` (dénominateur constant → pas de perspective).

---

## 4. Huit degrés de liberté → quatre points

La matrice `H` a 9 coefficients, mais elle est définie **à un facteur d'échelle
près** (multiplier toute la matrice par λ ne change pas le résultat après
division perspective). Il reste donc **8 degrés de liberté** — on fixe
conventionnellement `h₈ = 1`.

Chaque **correspondance de points** — « ce point de la planche doit atterrir sur
ce point de la référence » — fournit **deux équations** (une pour `X`, une pour
`Y`). Pour déterminer 8 inconnues, il faut donc **4 correspondances** :

```
   4 points × 2 équations = 8 équations  ⟺  8 degrés de liberté
```

D'où les **4 points de contrôle** qu'on place à la main sur chaque planche et sur
la référence. Deux mises en garde géométriques :

- Les 4 points doivent être **bien répartis** : plus ils couvrent la planche,
  plus `H` est stable sur toute la surface.
- Ils ne doivent pas être **alignés (colinéaires)**, ni trois d'entre eux :
  trois points alignés rendent le système dégénéré (déterminant nul) et `H`
  n'est pas calculable.

---

## 5. Résolution

Les 8 équations forment un système **linéaire** en les 8 inconnues (une fois
`h₈ = 1` fixé, la division perspective se réécrit sous forme linéaire par
multiplication croisée). OpenCV le résout directement via
`getPerspectiveTransform(points_planche, points_référence)`, qui rend la matrice
`H` envoyant les pixels de la planche vers les **pixels-originaux de la
référence**.

Point important de conception : **`H` ne contient ni échelle de rendu ni cadrage
(crop)**. Elle exprime uniquement la relation géométrique planche → référence
dans le système de pixels *natif* de la référence. L'échelle et le crop sont des
choix faits *plus tard*, au moment du rendu (§7). C'est ce qui permet de calibrer
une fois et de rendre ensuite autant de crops/échelles qu'on veut sans recalculer
`H`.

`H` (et les 4 points) est persisté dans `registration.yml`.

---

## 6. Les trois systèmes de coordonnées

C'est la partie la plus subtile à garder en tête. Trois repères coexistent :

**1. Pixels-originaux** — le système natif de chaque image, en pleine résolution.
C'est ce que `H` consomme et produit (`points_ref`, `points_target` dans
`registration.yml` y sont exprimés). Invariant : indépendant de l'affichage.

**2. Pixels-preview** — les originaux peuvent faire 100+ mégapixels ; le
navigateur reçoit une version réduite (max 4000 px de côté). Un point preview =
point original × `scale`. Ce facteur ne sert *qu'à l'affichage* — les points
de contrôle sont stockés en coordonnées originales, donc restent valides quel que
soit le niveau de zoom ou le passage preview↔pleine résolution.

**3. Pixels-canvas de rendu** — choisis *par requête de rendu*, pas configurés à
l'avance. Pour un crop d'origine `(x, y)` et une échelle `scale` :

```
   point_canvas = (point_original_référence − (x, y)) × scale
```

Conversions utiles :

- écran → original : `(écran − offset) / zoom_vue / scale`
- original référence → canvas : `(original − origine_crop) × scale`

---

## 7. Composer l'échelle et le crop avec `H`

Au rendu, on ne réapplique pas `H` puis un post-traitement : on **compose les
matrices**. Le passage « pixel-original de la référence → pixel-canvas » est
lui-même une transformation (affine, en fait) qu'on écrit sous forme de matrice
3×3, `crop_transform` :

```
                  ⎡ scale    0     −x·scale ⎤
 crop_transform = ⎢   0    scale   −y·scale ⎥
                  ⎣   0      0         1     ⎦
```

La transformation totale planche → canvas est alors le simple **produit
matriciel** :

```
   H_total = crop_transform · H
```

C'est toute l'élégance des coordonnées homogènes : recalage (`H`), cadrage et
mise à l'échelle (`crop_transform`) s'enchaînent par une multiplication de
matrices 3×3, et on n'applique qu'**un seul warp** par planche avec `H_total`.

---

## 8. Le warp : échantillonnage et anti-aliasing

Appliquer `H_total` à une image ne consiste pas à « pousser » les pixels sources
vers l'avant (cela laisserait des trous). On procède à l'envers : pour chaque
pixel *destination* du canvas, on calcule son antécédent dans la planche par
`H_total⁻¹` et on y **échantillonne** la couleur (interpolation bilinéaire,
`INTER_LINEAR`).

Un piège classique : quand le warp **réduit** fortement l'image (une grande
planche compressée dans un petit canvas), l'interpolation bilinéaire ne lit qu'un
petit voisinage et **saute** des pixels sources → crénelage (*aliasing*). La
parade est de **pré-réduire** la planche avant le warp par une opération qui
moyenne les pixels (`INTER_AREA`), de sorte qu'un pixel destination corresponde
à peu près à un pixel de l'image pré-réduite. C'est l'équivalent d'un filtre
anti-repliement avant sous-échantillonnage.

Enfin, les pixels du canvas hors de la planche reçoivent une **bordure
transparente** (alpha = 0), ce qui prépare la composition.

---

## 9. La composition : mélange alpha « source-over »

Chaque planche warpée est une image **BGRA** (avec canal alpha). On les empile
sur le canvas par le mélange *source-over* standard, pixel par pixel. En notant
`a` l'alpha de la source (∈ [0, 1]) :

```
   sortie_rgb = source_rgb · a + fond_rgb · (1 − a)
   sortie_a   = a + fond_a · (1 − a)
```

- Là où la planche est opaque (`a = 1`), elle **recouvre** le fond.
- Là où elle est transparente (`a = 0`), le **fond** transparaît.
- Entre les deux (bords), les couleurs se **mélangent** proportionnellement.

Chaque planche a de plus une **opacité** de calque (par ex. 50 % ou 100 %) qui
multiplie son alpha source avant le mélange — pratique pour vérifier
visuellement un recalage en laissant transparaître la planche du dessous.

**Option « masque » (`mask_opt`).** L'anti-aliasing du §8 crée des bords à alpha
partiel (0 < a < 1) tout autour de chaque planche. À la jointure de deux planches,
ces bords semi-transparents se superposent et laissent apparaître un liseré
fantôme. L'option masque **binarise** l'alpha (tout ce qui n'est pas parfaitement
opaque est forcé à transparent), supprimant ces bords adoucis au prix d'un
contour légèrement plus dur — un compromis utile pour des coutures nettes.

---

## 10. Récapitulatif du pipeline

1. **Calibrer** : 4 points de contrôle par planche → `H` via
   `getPerspectiveTransform` (persisté, sans échelle ni crop).
2. **Cadrer** : choisir crop `(x, y, w, h)` et `scale` au rendu →
   `crop_transform`.
3. **Composer les matrices** : `H_total = crop_transform · H`.
4. **Warper** chaque planche avec anti-aliasing → BGRA sur bordure transparente.
5. **Mélanger** en *source-over*, opacité par calque, option masque.
6. **Écrire** le canvas en JPEG/PNG.

La normalisation colorimétrique (voir [couleur.fr.md](couleur.fr.md)) est une
passe de **prétraitement** appliquée aux planches *avant* l'étape 4 : elle laisse
la géométrie totalement intacte et ne touche qu'aux valeurs des pixels.
