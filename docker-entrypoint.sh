#!/bin/sh
set -e
# Never add --accept-data-loss: a schema change that would drop data must be handled by hand.
npx prisma db push --skip-generate || echo "WARNING: schema push failed, starting with the current database schema." >&2
exec node server.js
