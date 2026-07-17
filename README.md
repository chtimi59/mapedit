# mapedit

Compose a large JPEG map by stitching together a series of images, each
aligned to a common reference image via a 4-point homography.

This project also has a didactic purpose: it's meant to be a readable,
approachable example of homography-based image registration and
compositing

## Terminology

**Registration** here means *image registration*: the geometric alignment
of an image onto a reference frame (4 control points + the resulting
homography matrix) — not user/account registration. The persisted data for
one image (its control points and matrix) is a **registration entry**; the
collection of all entries for the working directory is the
**registration store**, persisted to `.mapedit/registration.yml`.

## Use case

You have one **reference** image (an overview map) and N **planches** that
each cover a sub-region of it. For every planche, you visually pick 4
matching landmark points on both the reference and the planche; the
backend computes the homography that warps the planche directly into the
reference's original-pixel frame. A **Render** step then crops a chosen
rectangle of the reference at a chosen scale, composites every selected
planche onto it at a chosen opacity, and writes an image file.

The bundled example assembles 54 planches of the 1938 cadastre of a
French town.

## Working directory layout

Use `init.sh` to initialize Working a directory layout
```bash
./init.sh /c/dev/zippp/cadastre_1938
# bash ./init.sh /mnt/c/dev/zippp/cadastre_1938
```

A **project** is a folder under a shared `PROJECT_ROOT` (currently the
`PROJECT_ROOT` constant in `backend/app/config.py`, e.g. `C:\dev\zippp`).

The project name is the folder name (e.g. `cadastre_1938`); the API keys
every route off it and returns 404 if the folder or its `.mapedit`
subfolder doesn't exist.

```
<PROJECT_ROOT>\<project>\
    base.jpg                     # reference image, and every planche image
    planche_01.jpg                # (paths in config.yml, relative to this folder)
    ...
    .mapedit\
        config.yml                # reference + planche list (see below)
        registration.yml           # per-planche control points + homography matrix
        colors.yml                 # per-planche color analysis (see couleur.fr.md)
        .cache\preview\             # generated preview JPEGs, safe to delete
```

## Local usage

[Backend](backend/README.md)
[Frontend](frontend/README.md)



