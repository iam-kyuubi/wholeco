#!/usr/bin/env bash
# Encrypts results before upload, so nobody reads a possible bug in someone's project before its maintainer does.
set -euo pipefail
dir=$1 out=$2; mkdir -p "$out"
pass=$(openssl rand -hex 32)
P=$pass; export P
tar cz -C "$dir" . | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:P -out "$out/results.enc"
printf %s "$pass" | openssl pkeyutl -encrypt -pubin -inkey "$(dirname "$0")/results.pub" -pkeyopt rsa_padding_mode:oaep -out "$out/results.key"
