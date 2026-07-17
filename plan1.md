# Objectif general:
Avoir une solution pour realiser une grande image (une carte) jpeg issue de la composition de toutes une serie d images.

## Entree:
Un fichier input.yml qui contient:
- reference: l image de reference
- images: liste d images a composer
- scale: l echelle a appliquer a chaque image a composer avant de calculer la matrice de transformation homographique

## sortie:
Une image composée


# objectifs

## Objectif 1: il faut pouvoir calculer les matrices de transformation homographique entre l image de reference et chacune des images a composer

On va le faire, a l aide d une page web qui permet de voir simulatement l image de reference (a gauche),
et choisir dans une liste deroulante une des images a composer (a droite).

Quatres points rouge, vert, bleu et jaune sont affiches sur l image de reference, et sur l image a composer.

Avec la souris
- on peut deplacer les points sur les images.
- on peut zoomer et dezoomer, deplacer chaque images independemment pour choisir placer finement chaque point.

En appuyant sur un bouton "UPDATE", ca push les coordonnees des points aux serveurs pour l image en court.
- Cote serveur en recevant les coordonnees des 2x4 point, il calcule, la matricede transformation homographique qui transforme les points de l image a composer vers les points de l image de reference mais auquel aurait ete applique un facteur d echelle prealable.
- Cote serveur le resultat est met a jour un fichier matrix.yml qui a ce format
```yaml
matrix:
    "image_name":
        - h11
        - h12
        - h13
        - h21
        - h22
        - h23
        - h31
        - h32
        - h33
```

## Objectif 2: Generer la composition

en appuyant, sur le bouton "COMPOSE" sur la UI, le backend recoit la commande (API) de creer l imagne compose.

On commence par cree un canvas vide de la taille de l image de reference x scale

puis on consulte le fichier matrix.yml, pour ajouter les images dans le canvas en appliquant la matice de transformation.


# Cote technologie

## server
- fastapi python
- openCV
- on supporte des images jpg et png (avec tranparence)

## front
- react

