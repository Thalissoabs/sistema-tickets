#!/usr/bin/env bash
# SistemaTickets installer.
#
# Linux/Docker first: checks the host, writes an untracked .env with fresh
# secrets, starts the Compose stack, runs migrations, creates the first ADMIN
# (production) or demo data (demo), and waits for the API to become ready.
#
# It is intentionally not auto-run by `git clone`: installation is an explicit
# operator action. For Windows, use WSL2; see docs/WINDOWS-WSL2.md.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

MODE=""
HTTPS=""
DOMAIN=""
EMAIL=""
NON_INTERACTIVE=0
FORCE=0
DRY_RUN=0
COMPOSE_FILES=(-f docker-compose.yml)

usage() {
  cat <<'EOF'
Uso: ./install.sh [opções]

Sem opções: instalação de produção interativa (HTTP local + reverse proxy opcional).

  --demo                  instala dados de demonstração e Mailpit em localhost
  --production            instalação vazia para uma empresa (padrão)
  --https                 configura HTTPS com Caddy (exige --domain)
  --domain HOST           domínio público, ex.: helpdesk.example.com
  --email EMAIL           e-mail operacional (informativo)
  --non-interactive       não pergunta nada; use INSTALL_* para os valores
  --force                 substitui um .env existente (faz backup .env.bak.*)
  --dry-run               mostra o plano sem escrever ou iniciar containers
  -h, --help              esta ajuda

Variáveis para automação:
  INSTALL_MODE=demo|production
  INSTALL_DOMAIN=... INSTALL_HTTPS=1|0 INSTALL_EMAIL=...
  INSTALL_ADMIN_EMAIL=... INSTALL_ADMIN_PASSWORD=... INSTALL_ADMIN_NAME=...

Exemplos:
  ./install.sh --demo
  ./install.sh --domain helpdesk.example.com --https
  INSTALL_ADMIN_EMAIL=admin@example.com INSTALL_ADMIN_PASSWORD='...' \
    ./install.sh --non-interactive --domain helpdesk.example.com --https
EOF
}

say() { printf '\n\033[1;36m== %s ==\033[0m\n' "$1"; }
warn() { printf '\033[1;33mAviso:\033[0m %s\n' "$1" >&2; }
die() { printf '\033[1;31mErro:\033[0m %s\n' "$1" >&2; exit 1; }

need() {
  command -v "$1" >/dev/null 2>&1 || die "comando não encontrado: $1"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --demo) MODE="demo" ;;
    --production|--prod) MODE="production" ;;
    --https) HTTPS=1 ;;
    --http) HTTPS=0 ;;
    --domain) [[ $# -ge 2 ]] || die "--domain exige um valor"; DOMAIN="$2"; shift ;;
    --email) [[ $# -ge 2 ]] || die "--email exige um valor"; EMAIL="$2"; shift ;;
    --non-interactive) NON_INTERACTIVE=1 ;;
    --force) FORCE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "opção desconhecida: $1 (use --help)" ;;
  esac
  shift
done

MODE="${MODE:-${INSTALL_MODE:-}}"
HTTPS="${HTTPS:-${INSTALL_HTTPS:-}}"
DOMAIN="${DOMAIN:-${INSTALL_DOMAIN:-}}"
EMAIL="${EMAIL:-${INSTALL_EMAIL:-}}"

if [[ -n "$MODE" && "$MODE" != "demo" && "$MODE" != "production" ]]; then
  die "MODE inválido: $MODE (use demo ou production)"
fi

if [[ -z "$MODE" ]]; then
  if [[ -t 0 && "$NON_INTERACTIVE" -eq 0 ]]; then
    printf 'Tipo de instalação:\n  1) Produção (recomendado)\n  2) Demonstração local\n'
    read -r -p 'Escolha [1]: ' choice
    case "${choice:-1}" in
      1) MODE="production" ;;
      2) MODE="demo" ;;
      *) die "escolha inválida" ;;
    esac
  else
    MODE="production"
  fi
fi

if [[ "$MODE" == "demo" && ( -n "$DOMAIN" || "$HTTPS" == "1" ) ]]; then
  die "--demo não combina com domínio/HTTPS; a demo é local e HTTP."
fi

case "$MODE" in
  demo) DOMAIN=""; HTTPS=0 ;;
  production)
    if [[ -z "$DOMAIN" && "$NON_INTERACTIVE" -eq 0 && -t 0 ]]; then
      read -r -p 'Domínio público (Enter para localhost/reverse proxy): ' DOMAIN
    fi
    if [[ -z "$DOMAIN" && "$HTTPS" == "1" ]]; then
      die "--https exige --domain (ou INSTALL_DOMAIN)"
    fi
    if [[ -n "$DOMAIN" && -z "$HTTPS" ]]; then
      if [[ "$NON_INTERACTIVE" -eq 1 || ! -t 0 ]]; then
        HTTPS=1
      else
        read -r -p "Configurar HTTPS automático com Caddy para '$DOMAIN'? [S/n]: " answer
        case "${answer:-S}" in
          n|N|no|Não|NAO) HTTPS=0 ;;
          *) HTTPS=1 ;;
        esac
      fi
    fi
    ;;
esac

if [[ -n "$DOMAIN" ]]; then
  DOMAIN="${DOMAIN#http://}"
  DOMAIN="${DOMAIN#https://}"
  DOMAIN="${DOMAIN%%/*}"
  DOMAIN="${DOMAIN%%:*}"
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || die "domínio inválido: $DOMAIN"
  [[ "$DOMAIN" == *.* ]] || die "use um domínio com ponto, ex.: helpdesk.example.com"
fi

if [[ "$HTTPS" == "1" && -z "$DOMAIN" ]]; then
  die "HTTPS exige um domínio público."
fi

say "Verificando pré-requisitos"
need docker
need openssl
need curl
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 não está disponível; instale o plugin docker compose"
docker info >/dev/null 2>&1 || die "o daemon do Docker não está acessível; inicie o Docker e confira suas permissões"

if [[ -f .env && "$FORCE" -ne 1 && "$DRY_RUN" -ne 1 ]]; then
  die "já existe .env. Use --force para substituir (um backup .env.bak.* será criado)."
fi

if [[ -f .env && "$FORCE" -eq 1 && "$DRY_RUN" -eq 0 ]]; then
  cp .env ".env.bak.$(date +%Y%m%d-%H%M%S)"
fi

WEB_PORT="${INSTALL_WEB_PORT:-8080}"
SMOKE_FILE="$ROOT/.install-smoke.$$"
CURL_OUT="$SMOKE_FILE"
if command -v cygpath >/dev/null 2>&1; then
  # Native curl on Windows does not understand MSYS paths such as /d/...
  CURL_OUT="$(cygpath -w "$SMOKE_FILE")"
fi
trap 'rm -f "$SMOKE_FILE"' EXIT
API_PORT="${INSTALL_API_PORT:-3002}"
DB_PORT="${INSTALL_DB_PORT:-5440}"
if [[ -n "$DOMAIN" ]]; then
  if [[ "$HTTPS" == "1" ]]; then
    APP_ORIGIN="https://$DOMAIN"
    COOKIE_SECURE="true"
    TRUST_PROXY="2"
    COMPOSE_FILES+=(-f compose.prod.yml -f compose.https.yml)
  else
    APP_ORIGIN="http://$DOMAIN"
    COOKIE_SECURE="false"
    TRUST_PROXY="1"
    COMPOSE_FILES+=(-f compose.prod.yml)
  fi
else
  APP_ORIGIN="http://localhost:$WEB_PORT"
  COOKIE_SECURE="false"
  TRUST_PROXY="1"
  if [[ "$MODE" == "production" ]]; then
    COMPOSE_FILES+=(-f compose.prod.yml)
  fi
fi

if [[ "$MODE" == "demo" ]]; then
  ENABLE_DOCS="true"
  ALLOW_SIGNUP="true"
  PROFILES="demo"
  LOGIN_RATE="100"
  MFA_RATE="100"
  RESET_RATE="100"
  EMAIL_RATE="100"
else
  ENABLE_DOCS="false"
  ALLOW_SIGNUP="false"
  PROFILES=""
  LOGIN_RATE="5"
  MFA_RATE="10"
  RESET_RATE="5"
  EMAIL_RATE="5"
fi

ADMIN_EMAIL="${INSTALL_ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${INSTALL_ADMIN_PASSWORD:-}"
ADMIN_NAME="${INSTALL_ADMIN_NAME:-Administrator}"

if [[ "$MODE" == "production" && "$DRY_RUN" -eq 0 ]]; then
  if [[ -z "$ADMIN_EMAIL" && "$NON_INTERACTIVE" -eq 0 && -t 0 ]]; then
    read -r -p 'E-mail do primeiro ADMIN: ' ADMIN_EMAIL
  fi
  if [[ -z "$ADMIN_PASSWORD" && "$NON_INTERACTIVE" -eq 0 && -t 0 ]]; then
    read -r -s -p 'Senha do primeiro ADMIN (mín. 12, maiúscula, minúscula, número e símbolo): ' ADMIN_PASSWORD
    printf '\n'
    read -r -s -p 'Repita a senha: ' ADMIN_PASSWORD_CONFIRM
    printf '\n'
    [[ "$ADMIN_PASSWORD" == "$ADMIN_PASSWORD_CONFIRM" ]] || die "as senhas não conferem"
  fi
  [[ -n "$ADMIN_EMAIL" ]] || die "defina o e-mail do ADMIN (INSTALL_ADMIN_EMAIL ou prompt)"
  [[ "$ADMIN_EMAIL" == *@*.* ]] || die "e-mail do ADMIN inválido"
  [[ -n "$ADMIN_PASSWORD" ]] || die "defina a senha do ADMIN (INSTALL_ADMIN_PASSWORD ou prompt)"
  if [[ ${#ADMIN_PASSWORD} -lt 12 || ${#ADMIN_PASSWORD} -gt 128 ]] ||
     [[ ! "$ADMIN_PASSWORD" =~ [a-z] || ! "$ADMIN_PASSWORD" =~ [A-Z] ]] ||
     [[ ! "$ADMIN_PASSWORD" =~ [0-9] || ! "$ADMIN_PASSWORD" =~ [^A-Za-z0-9] ]]; then
    die "a senha do ADMIN precisa de 12–128 caracteres, maiúscula, minúscula, número e símbolo"
  fi
fi

if [[ "$DRY_RUN" -eq 1 ]]; then
  say "Plano (dry-run; nenhum arquivo será escrito)"
  printf 'Modo: %s\nURL: %s\nHTTPS: %s\nProjeto: sistema-tickets\n' "$MODE" "$APP_ORIGIN" "$HTTPS"
  printf 'Compose: %s\n' "${COMPOSE_FILES[*]}"
  printf 'Perfil demo: %s\n' "${PROFILES:-nenhum}"
  printf 'Admin: %s\n' "${ADMIN_EMAIL:-<será pedido>}"
  printf 'Segredos: JWT, settings e banco serão gerados com openssl (valores não exibidos).\n'
  exit 0
fi

umask 077
# Reuse secrets when .env already exists. A database volume keeps the password
# from its first initialization; generating a new password on --force would
# make the existing volume unreachable. To rotate, remove the stack and volume
# deliberately (never as part of a normal install).
DB_PASSWORD=""
JWT_SECRET=""
SETTINGS_ENCRYPTION_KEY=""
if [[ -f .env ]]; then
  DB_PASSWORD="$(sed -n 's/^DB_PASSWORD=//p' .env | tr -d '' | head -n 1)"
  JWT_SECRET="$(sed -n 's/^JWT_SECRET=//p' .env | tr -d '' | head -n 1)"
  SETTINGS_ENCRYPTION_KEY="$(sed -n 's/^SETTINGS_ENCRYPTION_KEY=//p' .env | tr -d '' | head -n 1)"
fi
DB_PASSWORD="${DB_PASSWORD:-$(openssl rand -hex 24)}"
JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 48)}"
SETTINGS_ENCRYPTION_KEY="${SETTINGS_ENCRYPTION_KEY:-$(openssl rand -hex 32)}"

say "Gravando .env (permissão 600)"
cat > .env <<EOF
COMPOSE_PROJECT_NAME=sistema-tickets
DEPLOY_MODE=$MODE
COMPOSE_PROFILES=$PROFILES
DB_USER=tickets
DB_NAME=tickets
DB_PASSWORD=$DB_PASSWORD
DB_BIND=127.0.0.1
DB_PORT=$DB_PORT
JWT_SECRET=$JWT_SECRET
SETTINGS_ENCRYPTION_KEY=$SETTINGS_ENCRYPTION_KEY
APP_BASE_URL=$APP_ORIGIN
CORS_ORIGINS=$APP_ORIGIN
COOKIE_SECURE=$COOKIE_SECURE
TRUST_PROXY=$TRUST_PROXY
ENABLE_API_DOCS=$ENABLE_DOCS
ALLOW_PUBLIC_REGISTRATION=$ALLOW_SIGNUP
LOGIN_RATE_LIMIT_MAX=$LOGIN_RATE
MFA_RATE_LIMIT_MAX=$MFA_RATE
PASSWORD_RESET_RATE_LIMIT_MAX=$RESET_RATE
EMAIL_CHANGE_RATE_LIMIT_MAX=$EMAIL_RATE
API_BIND=127.0.0.1
API_PORT=$API_PORT
WEB_BIND=127.0.0.1
WEB_PORT=$WEB_PORT
MAILPIT_BIND=127.0.0.1
MAILPIT_UI_PORT=8025
MAILPIT_SMTP_PORT=1025
APP_DOMAIN=$DOMAIN
APP_EMAIL=$EMAIL
EOF
chmod 600 .env

say "Validando a configuração do Compose"
docker compose "${COMPOSE_FILES[@]}" config --quiet

say "Construindo e iniciando os containers"
docker compose "${COMPOSE_FILES[@]}" up -d --build

say "Aguardando a API através do proxy web"
ready=0
for _ in $(seq 1 60); do
  code="$(curl -s -o "$CURL_OUT" -w '%{http_code}' "http://127.0.0.1:$WEB_PORT/api/v1/branding" || true)"
  if [[ "$code" == "200" ]]; then ready=1; break; fi
  sleep 3
done
if [[ "$ready" -ne 1 ]]; then
  docker compose "${COMPOSE_FILES[@]}" ps || true
  die "a API não ficou pronta em 180s; veja 'docker compose ${COMPOSE_FILES[*]} logs --tail=100'"
fi

if [[ "$MODE" == "demo" ]]; then
  say "Seed de demonstração"
  docker compose "${COMPOSE_FILES[@]}" run --rm seed
else
  say "Criando o primeiro ADMIN"
  ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" ADMIN_NAME="$ADMIN_NAME" \
    docker compose "${COMPOSE_FILES[@]}" run --rm create-admin
fi

say "Smoke test"
curl -fsS -o "$CURL_OUT" "http://127.0.0.1:$WEB_PORT/"
curl -fsS -o "$CURL_OUT" "http://127.0.0.1:$WEB_PORT/api/v1/branding"
printf 'HTTP local OK\n'

if [[ "$HTTPS" == "1" ]]; then
  say "HTTPS"
  printf 'Caddy iniciado para %s. A emissão do certificado depende do DNS apontar para este host.\n' "$DOMAIN"
  printf 'Verifique com: curl -fsSI https://%s/\n' "$DOMAIN"
fi

say "Instalação concluída"
printf 'URL:        %s\n' "$APP_ORIGIN"
printf 'Admin:      %s\n' "${ADMIN_EMAIL:-admin@tickets.local (demo)}"
printf 'Arquivo:    %s/.env (600; não commite)\n' "$ROOT"
printf 'Logs:       docker compose %s logs -f\n' "${COMPOSE_FILES[*]}"
printf 'Backup:     docs/DEPLOY.md\n'
if [[ "$MODE" == "demo" ]]; then
  printf 'Demo:       docs/DEMO.md (contas seed; não use em produção)\n'
  printf 'Mailpit:    http://127.0.0.1:8025\n'
else
  printf 'Próximo:    configure brand/SMTP em /admin/settings e /admin/email; ative MFA.\n'
fi
