#!/usr/bin/env bash
set -euo pipefail

scp ${HOME}/repos/homelab/services/homepage/config/*.yaml root@${HOMEPAGE_CTR}:/opt/homepage/config/
