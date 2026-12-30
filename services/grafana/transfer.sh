#!/usr/bin/env bash
set -euo pipefail

scp ${HOME}/repos/homelab/services/grafana/provisioning/dashboards/homelab.yaml root@${GRAFANA_CTR}:/etc/grafana/provisioning/dashboards/

scp ${HOME}/repos/homelab/services/grafana/dashboards/*.json root@${GRAFANA_CTR}:/var/lib/grafana/dashboards
