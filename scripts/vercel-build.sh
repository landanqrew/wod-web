#!/bin/sh
# Vercel's build command (see vercel.json). Migrates production only, so previews
# never change the schema, and only after the build passes, so a broken build
# leaves the database alone. A failed migration fails the deployment.
set -eu

: "${VERCEL_ENV:?is not set; enable access to System Environment Variables in the Vercel project settings}"

npm run build

if [ "$VERCEL_ENV" = "production" ]; then
  npm run db:migrate
else
  echo "Skipping migrations: VERCEL_ENV is $VERCEL_ENV"
fi
