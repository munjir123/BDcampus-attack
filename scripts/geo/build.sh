#!/usr/bin/env bash
# Rebuilds shared/geo/*.json. The game does not need this; the results are already in the project.
# Source: the npm package bangladesh-geojson (geoBoundaries upazila borders, CC BY 4.0).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="$here/../../shared/geo"; work="$(mktemp -d)"; cd "$work"
mkdir npm && (cd npm && npm pack bangladesh-geojson --silent | xargs tar xzf)
node "$here/assign-districts.cjs"   # writes upz.geojson with a district for every upazila
npx --yes mapshaper upz.geojson -clean gap-fill-area=2km2 -dissolve district_name copy-fields=division_name \
  -simplify visvalingam weighted 11% keep-shapes -clean -rename-fields name=district_name,division=division_name \
  -filter-islands min-area=2km2 -o "$out/districts.json" format=geojson precision=0.0005 \
  -dissolve division -o "$out/divisions.json" format=geojson precision=0.0005 \
  -dissolve -each 'name="Bangladesh"' -o "$out/country.json" format=geojson precision=0.001
rm -rf "$work"; echo "Wrote $out"
