#!/usr/bin/env bash
# Bootstraps <working_dir>/.mapedit/config.yml from the image files already
# sitting in a project's working directory: every .png becomes a planche,
# and the first .jpg (alphabetically) becomes the reference.
#
# Only ever (re)writes config.yml — never registration.yml or colors.yml —
# so if it errors out (missing files, wrong directory, ...) you can fix the
# input and simply re-run it.

set -euo pipefail

usage() {
  echo "Usage: $0 <working_dir>" >&2
  echo "  working_dir: path to a project's working directory (e.g. /c/dev/zippp/cadastre_1938)" >&2
}

if [ "$#" -ne 1 ]; then
  usage
  exit 1
fi

working_dir="$1"

if [ ! -d "$working_dir" ]; then
  echo "error: not a directory: $working_dir" >&2
  exit 1
fi

shopt -s nullglob nocaseglob
jpgs=("$working_dir"/*.jpg)
pngs=("$working_dir"/*.png)
shopt -u nullglob nocaseglob

if [ "${#jpgs[@]}" -eq 0 ]; then
  echo "error: no .jpg found in $working_dir to use as reference" >&2
  exit 1
fi

if [ "${#pngs[@]}" -eq 0 ]; then
  echo "error: no .png found in $working_dir to use as planches" >&2
  exit 1
fi

IFS=$'\n' jpgs=($(printf '%s\n' "${jpgs[@]}" | sort)) && unset IFS
IFS=$'\n' pngs=($(printf '%s\n' "${pngs[@]}" | sort)) && unset IFS

reference="$(basename "${jpgs[0]}")"

mapedit_dir="$working_dir/.mapedit"
mkdir -p "$mapedit_dir"
config_path="$mapedit_dir/config.yml"

{
  echo "reference: $reference"
  echo "images:"
  for png in "${pngs[@]}"; do
    echo "    - $(basename "$png")"
  done
} > "$config_path"

echo "wrote $config_path"
echo "  reference: $reference"
echo "  images: ${#pngs[@]} planche(s)"
