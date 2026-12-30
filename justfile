default:
    @just --list

set dotenv-load

# Push service configs
update service:
    cd services/{{service}} && bash transfer.sh
