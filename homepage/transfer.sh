#!/usr/bin/env bash
set -euo pipefail

scp ${HOME}/repos/homelab/homepage/config/*.yaml root@192.168.178.56:/opt/homepage/config/
