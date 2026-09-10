#!/bin/bash
# Railway entrypoint - solo para que Railpack no falle
# El Docker real lo maneja el Dockerfile
exec "$@"
