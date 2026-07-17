# Normalisation colorimétrique des planches

## 1. Le problème

Chaque planche du cadastre est une photographie (ou un scan) distincte. D'une
prise de vue à l'autre, trois choses dérivent :

- **l'exposition** — la quantité de lumière reçue par le capteur ;
- **la balance des blancs** — la façon dont l'appareil interprète « ce qui est
  blanc », qui teinte l'ensemble de l'image ;
- **le vieillissement du papier** — un jaunissement, inégal d'une feuille à
  l'autre.

Le recalage géométrique peut être parfait : si deux planches voisines n'ont pas
le même ton, la **couture** entre elles reste visible comme une marche de
luminosité ou de teinte. C'est exactement ce qu'on observait entre les planches
08 et 09 :

| Planche | Médiane R | Médiane G | Médiane B | Luminance |
|--------:|----------:|----------:|----------:|----------:|
| 08      | 206       | 199       | 179       | 199       |
| 09      | 239       | 232       | 214       | 232       |

La planche 09 est ~33 niveaux plus claire, et son bleu est proportionnellement
plus fort (la 08 « tire vers le jaune », c'est-à-dire manque de bleu). On veut
ramener toutes les planches sur un **ton commun** avant de composer la mosaïque.

---

## 2. Le modèle : une dégradation *linéaire par canal*

L'idée-clé est de partir de la **physique** du défaut plutôt que de bricoler un
ajustement. Or les trois dérives ci-dessus ont, en première approximation, la
même forme mathématique :

- une **exposition** différente = un facteur multiplicatif appliqué aux trois
  canaux ;
- une **balance des blancs** différente = un facteur multiplicatif *différent
  par canal* R, G, B (c'est littéralement ainsi qu'un appareil applique sa
  balance des blancs) ;
- un **jaunissement** = une absorption multiplicative dépendante de la longueur
  d'onde, donc là encore un facteur par canal.

Autrement dit, la valeur observée d'un canal `c` s'écrit essentiellement

```
observé_c ≈ gain_c × vrai_c + décalage_c
```

La correction naturelle est donc l'**inverse exact** de ce modèle : une fonction
**affine (droite) appliquée indépendamment à chaque canal** :

```
corrigé_c = gain_c × observé_c + décalage_c
```

Deux paramètres par canal (`gain`, `décalage`), soit six nombres par planche.
C'est le modèle le plus simple qui capture à la fois un changement de
*contraste/exposition* (le gain) et un changement de *teinte de fond* (le
décalage, différent par canal). Pas besoin de plus compliqué : on le vérifiera
au §6, la correspondance obtenue est excellente.

---

## 3. Choisir les deux points d'ancrage

Une droite est déterminée par deux points. Pour chaque canal et chaque planche,
il faut donc choisir **deux valeurs de référence** — deux « ancres » — qu'on
saura faire correspondre à celles d'une cible commune. Le choix de ces ancres
est le cœur de la méthode.

On les prend comme **percentiles de l'histogramme** des pixels **opaques** de la
planche (les pixels de papier, pas le fond transparent du masque `_m.png`) :

- **ancre sombre = 10ᵉ percentile** — représente le bas de la dynamique : traits
  d'encre, ombres, lavis foncés ;
- **ancre claire = 90ᵉ percentile** — représente le haut de la dynamique : le
  fond papier, qui domine l'image.

Pourquoi des **percentiles** et pas, par exemple, le minimum et le maximum ? Le
min/max sont fixés par un seul pixel — une poussière, un défaut de scan, un trou
dans le masque suffisent à les faire dériver de façon absurde. Un percentile est
une **statistique d'ordre robuste** : le 90ᵉ percentile veut dire « 90 % des
pixels sont plus sombres que cette valeur ». Il faudrait corrompre ~10 % de
l'image pour le déplacer notablement. On obtient de la robustesse au bruit sans
perdre l'information sur les extrémités réelles de la dynamique.

Pourquoi 10 et 90, et pas 0 et 100 ? Justement pour ignorer les 10 % de queues
de distribution (pixels aberrants, bords) tout en couvrant l'essentiel de la
plage utile.

---

## 4. La cible : la médiane de l'ensemble

Il reste à décider **vers quoi** normaliser. On calcule, canal par canal :

```
cible_ancre_sombre = médiane, sur toutes les planches, de leurs ancres sombres
cible_ancre_claire = médiane, sur toutes les planches, de leurs ancres claires
```

La médiane (et non la moyenne) est encore un choix de robustesse : une planche
particulièrement sur- ou sous-exposée ne tire pas la cible vers elle. Le résultat
est que **la correction est minimale** — la planche « typique » bouge à peine, et
seules les planches déviantes sont ramenées vers le groupe. On ne réinvente pas
l'aspect du plan, on fait juste converger les tons.

Une fois la cible connue, le gain et le décalage de chaque planche se déduisent
en imposant que ses deux ancres tombent *exactement* sur les deux ancres cibles.
Pour un canal donné :

```
gain    = (cible_claire − cible_sombre) / (ancre_claire − ancre_sombre)
décalage = cible_sombre − gain × ancre_sombre
```

C'est simplement l'équation de la droite passant par les deux couples
(ancre_planche → ancre_cible). On applique ensuite `corrigé = gain × valeur +
décalage` à chaque pixel, on borne dans [0, 255], et on réécrit une copie de la
planche.

---

## 5. Pourquoi RGB et pas HSL (teinte/saturation/luminosité) ?

C'est une question légitime : on manipule des *couleurs*, HSL semble plus
« naturel ». Mais c'est le mauvais espace ici, pour quatre raisons.

**a) Le défaut est linéaire en RGB, pas en HSL.** On l'a vu au §2 : exposition,
balance des blancs et jaunissement sont des gains par canal *RGB*. Les corriger
par une affine par canal RGB, c'est appliquer l'inverse exact du modèle. En HSL,
cette même dégradation n'a aucune forme simple : un déséquilibre de balance des
blancs ne se traduit pas par un décalage constant de teinte — le déplacement de
la teinte dépend de la saturation et de la luminosité de *chaque* pixel. On
échangerait une correction propre à deux paramètres contre une correction
tordue, non uniforme.

**b) La teinte est numériquement instable sur ces images.** Nos planches sont
presque intégralement du papier beige très peu saturé. Or pour un pixel quasi
neutre, la teinte H est mal définie : une variation de ±2 sur R ou B fait
basculer H de plusieurs dizaines de degrés (et H est *circulaire* — 359° et 1°
sont voisins — ce qui rend percentiles et médianes délicats). Des statistiques
sur H seraient bruitées, et corriger H injecterait du bruit chromatique
précisément dans le fond papier uniforme… là où les coutures se voient le plus.
En RGB, les percentiles 10/90 sont parfaitement stables.

**c) L'affine RGB est intrinsèquement sûre.** Une droite croissante appliquée
par canal préserve l'ordre des valeurs : elle ne peut ni inverser un contraste
local ni fabriquer une teinte aberrante. Modifier S ou L puis reconvertir en RGB
peut faire sortir des valeurs du domaine [0, 255] ; l'écrêtage qui suit décale
alors la teinte de façon incontrôlée.

**d) HSL n'est même pas « perceptuel ».** On pourrait croire que HSL sépare
proprement « couleur » et « intensité ». En réalité HSL est une simple
reparamétrisation géométrique du cube RGB : son L = (max+min)/2 ne correspond pas
à la luminosité perçue, et son S ne correspond pas au chroma perçu. Le vrai
espace perceptuel serait Lab / Oklab — mais ce serait un détour inutile ici,
puisque le défaut étant linéaire en RGB, la correction y est déjà exacte.

En résumé : on corrige dans l'espace où le défaut est simple *et* où le pipeline
de composition mélange effectivement les pixels (la composition se fait en RGB).

---

## 6. Pourquoi les planches « plus bâties » ne faussent-elles pas la mesure ?

Objection naturelle : certaines planches sont denses en bâti (traits d'encre,
lavis rose des maisons), d'autres sont surtout des champs vides. Si on
échantillonne « tous les pixels », une planche très bâtie a une population de
pixels sombres plus grande — cela ne va-t-il pas biaiser les ancres, donc la
correction ?

La méthode est **largement immunisée** contre ça, par construction, et c'est le
point le plus subtil du §3 :

**a) On utilise des percentiles, pas des moyennes.** Une *moyenne* de couleur
serait tirée vers le bas dès qu'on ajoute du bâti sombre — le contenu la
polluerait directement. Un *percentile* est une statistique d'ordre : tant que le
papier reste majoritaire, la valeur au 90ᵉ percentile ne bouge quasiment pas,
qu'il y ait 5 % ou 15 % de bâti. C'est exactement pour cette robustesse au
contenu qu'on a choisi des percentiles.

**b) Le papier domine, et c'est lui qu'on veut aligner.** Sur ces planches, le
fond papier représente ~82 à 93 % des pixels opaques. L'**ancre claire (p90)
tombe donc toujours dans le papier**, quel que soit le contenu. Or c'est
précisément le ton du fond papier qui rend une couture visible : deux fonds de
tons différents côte à côte font une marche que l'œil repère immédiatement.
Aligner l'ancre claire, c'est aligner le papier — l'objectif exact.

**c) On corrige la dynamique par deux ancres, pas juste un point.** Même si
l'ancre sombre (p10) glisse un peu sur une planche très dense — parce qu'elle
commence à mordre dans la population d'encre — son influence est bornée : elle ne
fait que fixer le bas de la droite. Le gain absorbe une partie de l'écart, et le
fond papier (piloté par l'ancre claire) reste correctement recalé.

**La mesure le confirme.** Sur quatre planches au contenu volontairement
contrasté (une urbaine dense, une de champs, une très dense à 18 % de non-papier,
une intermédiaire), l'écart de ton du fond papier entre planches passe de **40
niveaux avant correction à ~8 après** — l'essentiel du problème disparaît, sans
aucune connaissance du contenu.

**La limite, en toute honnêteté.** Le résidu (~8 niveaux) provient de la planche
la plus dense (18 % de bâti), dont l'ancre sombre est la plus contaminée. Pour un
corpus où quelques planches seraient *extrêmement* chargées, on pourrait
supprimer complètement ce résidu de deux façons :

1. **Ancrer sur le papier détecté** plutôt que sur p90 global : repérer le pic
   « papier » de l'histogramme (son mode) et caler dessus. Simple, robuste même
   à contenu très déséquilibré.
2. **S'ajuster sur les zones de recouvrement** entre planches voisines :
   grâce aux homographies (voir [transformation.fr.md](transformation.fr.md)),
   on peut échantillonner *le même terrain* sur deux planches adjacentes et
   ajuster la correction sur du contenu identique — insensible par construction
   au contenu. C'est la méthode « étalon-or », mais plus lourde (il faut propager
   les corrections de proche en proche sur tout le graphe des planches).

Pour ce cadastre, la méthode simple suffit ; ces raffinements ne seraient utiles
que si des coutures subsistaient autour des planches les plus denses.

---

## 7. Récapitulatif

1. **Modéliser** le défaut : gain + décalage par canal RGB (physique de
   l'exposition / balance des blancs / jaunissement).
2. **Ancrer** sur deux percentiles robustes (p10, p90) des pixels de papier.
3. **Cibler** la médiane des ancres sur l'ensemble → correction minimale.
4. **Appliquer** l'affine par canal, borner

