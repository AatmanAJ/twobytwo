#!/bin/sh
# Passes only when every unit + e2e test passes and the typecheck is clean.
score=$(node scripts/check.mjs | tail -1)
echo "spec score $score"
[ "$score" = "0" ]
