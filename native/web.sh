#!/bin/sh
# Copies the web app into www/, which Capacitor packs into the phone apps.
set -e; cd "$(dirname "$0")"; rm -rf www; mkdir www
for f in index.html privacy.html terms.html manifest.json css js data fonts icons img sounds LICENSE; do cp -r "../$f" www/; done
cp -r start www/start
