#!/usr/bin/env bash
# Genera gli XML di prova e li valida contro lo schema ufficiale FatturaPA 1.2.4 (serve xmllint).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="${1:-/tmp/nestin-fatturapa}"
npx esbuild "$here/samples.ts" --bundle --platform=node --loader:.png=empty --loader:.svg=empty --loader:.css=empty --define:import.meta.env='{}' --log-level=error | node - "$dir"
xmllint --noout --schema "$here/Schema_VFPA12_v1.2.4.xsd" "$dir"/*.xml
