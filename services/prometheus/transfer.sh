#!/usr/bin/env bash
set -euo pipefail

scp ${HOME}/repos/homelab/services/prometheus/prometheus.yml root@${PROMETHEUS_CTR}:/etc/prometheus/
