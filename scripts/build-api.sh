#!/bin/bash
set -e

echo "Building API for production..."

# Solo build de la API, sin Turbo
cd apps/api
npm run build

echo "API build completed successfully"
