# mapedit

Image registration / mosaicking tool — see README.md for architecture,
usage, and terminology.

## Didactic vocation

This project exists as much to teach homography-based image registration
and compositing as to produce the composed map. Favor clarity and explicit
naming over cleverness or premature optimization so the code stays
approachable to someone learning the concepts.

## Terminology

"Registration" means *image registration* (geometric alignment of an image
onto a reference via a homography) — not user/account registration. See
README.md's "Terminology" section before renaming or touching
`registration.py` / `registration.yml`.
