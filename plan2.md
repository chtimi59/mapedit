Je voudrais revoir l usage de ce projet


# Le layout UI:

J imagine maintenant le layout frontend suivant

- un header en haut, qui affiche le path du project
ici ca ferait: `mapedit -- C:\dev\zippp\cadastre_1938`

- A gauche un drawer pour le menu, qui presentera les actions possible, en pariculier (pour l instant):
    - une action "Render"
    - une action "Update registration" (quand une planche est selectionnée)
    - et en dessous avec la place restante la liste (scrollable) des planches y est presente (comme des layers) avec des options : ( ) ignore, ( ) 50%, () 100%() pour chacune. On peut cliqué sur le nom de la planche pour la "selectionner"la fera apparaitre au centre.

- Au centre (on inverse par rapport a l existant) vue de gauche la planche en court (un ecran noir si aucune planche n est selectionné) et sur la vue de droite l image de reference.

- une status bar en bas tous les messages de status
en l occurence preciser qui il y a un rendu en court cote backend et qu on attends un resultat.

# L api "/api/compose"

ComposeParameters contiendra:

- `output_path`
   Une string avec le path du fichier image a generer

- `crop`
   Contrairement a avant, on ne genere plus toute l image mais seulement une zone. Ce parametre contient les coordonnes d un rectangle { x, y, width, height} dans le referentiel de l image de reference.

- `scale`
  La mise a l echelle. L image de sortie fait donc:
  { crop.width x scale, crop.height x scale }

- `planches`
  La liste des images a "composer".
  Pour chaque element, il y a son nom et l opacité.

- `ref_image_opt`
  Un boolean, pour ajouter en fond l image de reference, sinon le fond restera transparent.

- `mask_opt`
  Un boolean, pour considere que le canal alpha des images source ne peut valoir que 2 valeurs 0 ou 255. C est une option important lors de la composition: Il s agit d ajouter une etape supplementaire apres application de la transformation homographique (alpha clamping) pour que jamais un pixel de l image d orgine sensé etre caché ne se retrouve dans la composition.


# l action "Render" cote UI

lorsque qu on appuie sur "render" une boite de dialogue d ouvre avec

- `output_path` et `scale` prealablement remplie pas la config intialement recupere via `get /api/config`

- Puisque l utilisateur peut se deplacer dans l image on "Identifie la zone visible a l ecran sur l image de reference", pour fournir `crop`. Dans la boite de dialogue on pourra afficher en info (non editable) la taille attendu de l image qui sera rendue { crop.width x scale, crop.height x scale }

- `planches` vient directement de l analyse des layers qui ne sont pas ignorés, avec l option d opacite a 0.5 ou 1.0. Dans la boite de dialogue on pourra afficher en info le nombre d images qui seront composées.

- `ref_image_opt` une coche en option (active par default) avec explication succinte

- `mask_opt` une coche en option (active par default) avec explication succinte

- enfin 2 boutons [Render] (qui appelle l API /api/compose) et [Cancel]

note: Il faut persister (pour la session en cours / RAM) les options utilisés.


# l'action "Update registration" cote UI

N est qu un deplacement de l actuel bouton "UPDATE".
Note: Il est grisé s'il n y pas de planche selectionnée

# Obsolete

"Show wrap preview" et "create current" ne servent plus.

