# Instalação e operação

Este é o caminho suportado para colocar o SistemaTickets em uma máquina Linux
com Docker. O repositório **não instala nada ao ser clonado**: execução de
instalador é uma ação explícita do operador.

- **Instalação em uma empresa:** `./install.sh`
- **Demonstração local:** `./install.sh --demo`
- **Windows:** use WSL2 e siga [`WINDOWS-WSL2.md`](WINDOWS-WSL2.md).
- **Produção detalhada:** [`DEPLOY.md`](DEPLOY.md).

## 1. Pré-requisitos

| Item | Requisito |
|---|---|
| Sistema | Linux x86_64 ou arm64 com Docker; os exemplos usam Bash |
| Docker | Docker Engine 24+ e plugin Compose v2 (`docker compose version`); usuário no grupo `docker` ou execução com sudo |
| Memória | 2 GB de RAM é um ponto de partida para o demo; dimensione produção pelo volume |
| Disco | 10 GB livres é um ponto de partida; anexos e backups crescem com o uso |
| DNS | Um nome público (ex.: `helpdesk.example.com`) para HTTPS |
| SMTP | Servidor SMTP para reset de senha, troca de e-mail e notificações |
| Rede | Portas 80/443 livres se usar Caddy; 8080/3002/5440 ficam em `127.0.0.1` |

O instalador exige `docker`, `docker compose`, `openssl` e `curl`. Ele não
instala o Docker; em um servidor novo, instale o Engine e o plugin Compose
conforme a documentação oficial da sua distribuição.

## 2. Demonstração em um comando

```bash
git clone <repository-url> SistemaTickets
cd SistemaTickets
./install.sh --demo
```

O script:

1. valida Docker/Compose e escreve um `.env` com permissão `600`;
2. gera `DB_PASSWORD`, `JWT_SECRET` e `SETTINGS_ENCRYPTION_KEY` aleatórios;
3. sobe PostgreSQL, API e web; o perfil `demo` sobe o Mailpit;
4. aplica migrações;
5. roda o seed de demonstração;
6. testa `/` e `/api/v1/branding`.

Abra `http://localhost:8080`. As contas seed estão em
[`DEMO.md`](DEMO.md); elas são **somente para demonstração** e usam senhas
fracas de propósito. Mailpit: `http://127.0.0.1:8025`.

## 3. Instalação de produção

```bash
git clone <repository-url> SistemaTickets
cd SistemaTickets
./install.sh
```

O modo produção pergunta o e-mail e a senha do primeiro ADMIN. A senha deve ter
12–128 caracteres, maiúscula, minúscula, número e símbolo. O script **não** roda
o seed de demonstração.

### Com domínio e HTTPS

```bash
./install.sh --domain helpdesk.example.com --https
```

Isso sobe um proxy Caddy na frente do nginx, com certificado automático. O DNS
do domínio precisa apontar para o host **antes** da emissão. As portas 80 e 443
devem estar acessíveis. Se você já tem um proxy/TLS, use `--http` e mantenha o
web em `127.0.0.1:8080` ou altere `WEB_BIND` com cuidado.

### Automação

```bash
INSTALL_ADMIN_EMAIL=admin@example.com \
INSTALL_ADMIN_PASSWORD='use-a-long-unique-password' \
./install.sh --non-interactive --domain helpdesk.example.com --https
```

O script nunca imprime a senha do ADMIN. O `.env` é ignorado pelo Git e deve
ficar fora de backups públicos.

### Depois de instalar

- Abra `/admin/settings` e configure nome/logo.
- Abra `/admin/email`, configure o SMTP e envie um e-mail de teste.
- Ative MFA para o ADMIN e guarde os recovery codes offline.
- Teste reset de senha e troca de e-mail de ponta a ponta.
- Faça o primeiro backup e um restore em banco separado.
- Revise [`DEPLOY.md`](DEPLOY.md) antes de expor na internet.

## 4. Instalação manual (avançada)

Equivalente ao que o instalador faz, para quem quer controlar cada passo:

```bash
cp .env.example .env
# edite segredos e URL; NÃO use os valores de demo em produção
docker compose up -d --build
docker compose run --rm -e ADMIN_EMAIL=admin@example.com \
  -e ADMIN_PASSWORD='use-a-long-unique-password' create-admin
```

Demonstração manual:

```bash
docker compose run --rm seed
```

O perfil `demo` inclui Mailpit. Em produção não defina `COMPOSE_PROFILES=demo`.
Use os overlays:

```bash
docker compose -f docker-compose.yml -f compose.prod.yml up -d --build
```

Com Caddy:

```bash
docker compose -f docker-compose.yml -f compose.prod.yml -f compose.https.yml up -d
```

## 5. Variáveis principais

| Variável | Uso |
|---|---|
| `DB_PASSWORD` | Senha do PostgreSQL; gerada pelo instalador |
| `JWT_SECRET` | Assinatura do access token; ≥32 caracteres |
| `SETTINGS_ENCRYPTION_KEY` | Cifra senha SMTP/segredo MFA; mantenha estável e faça backup |
| `APP_BASE_URL` | URL pública usada em links de e-mail |
| `CORS_ORIGINS` | Origem pública exata; não use `*` |
| `COOKIE_SECURE` | `true` quando HTTPS estiver ativo |
| `TRUST_PROXY` | `2` com Caddy + nginx; `1` só com nginx; `0` sem proxy |
| `ENABLE_API_DOCS` | `false` em produção |
| `ALLOW_PUBLIC_REGISTRATION` | `false` por padrão; habilite só com intenção |
| `DB_PORT`, `API_PORT`, `WEB_PORT` | Portas publicadas em `127.0.0.1` para operação local |

O arquivo `.env.example` contém valores **de demonstração** e serve para
desenvolvimento. O instalador gera valores diferentes. Nunca copie o `.env` de
uma máquina para outra sem entender a rotação de segredos.

## 6. Atualização e rollback

Atualizar não é executar o instalador de novo. O fluxo seguro é:

```bash
# 1. backup do banco e do volume de uploads — ver DEPLOY.md
# 2. pare os serviços da aplicação (db pode continuar)
docker compose stop api web
# 3. atualize o código/imagem para a tag nova
git fetch --tags
git checkout v1.0.0
# 4. aplique migrações antes de subir a API
docker compose run --rm migrate
# 5. suba e valide
docker compose up -d api web
curl -fsS http://127.0.0.1:8080/api/v1/branding >/dev/null
```

Migrações são forward-only. Rollback = imagem/tag anterior + backup prévio se a
migração não for compatível. Nunca edite `schema_migrations` manualmente.

## 7. Backup e restore

Os comandos completos estão em [`DEPLOY.md`](DEPLOY.md#database-and-file-backups).
Resumo:

```bash
# banco
docker compose exec -T db pg_dump -U tickets -d tickets -Fc > backup.dump
# uploads (ajuste o nome do projeto/volume)
docker run --rm -v sistema-tickets_uploads_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/uploads.tgz -C /data .
```

O restore precisa ser testado em um banco separado antes de ser considerado um
backup válido. Guarde uma cópia off-host e criptografe o backup.

## 8. Troubleshooting

### “port is already allocated”

Outro processo/stack está usando 8080, 3002 ou 5440. Pare-o ou use portas
alternativas no `.env`:

```bash
INSTALL_WEB_PORT=8090 INSTALL_API_PORT=3002 INSTALL_DB_PORT=5441 ./install.sh --demo
```

### Migração com “Authentication failed”

O volume do PostgreSQL mantém a senha da primeira inicialização. Se você apagou
o `.env` e gerou outra senha, o volume antigo não abre. Recupere o `.env`
anterior ou, em uma instalação **sem dados**, remova o volume deliberadamente:

```bash
docker compose down -v   # apaga TODOS os dados deste projeto
```

Nunca faça isso em produção sem backup e confirmação.

### HTTPS não emite certificado

- o DNS já aponta para o host?
- as portas 80 e 443 estão livres e acessíveis?
- `docker compose logs caddy` mostra o erro?
- Não use `--https` com um domínio que você não controla.

### A API não fica saudável

```bash
docker compose ps
docker compose logs --tail=100 migrate api
docker compose exec api wget -qO- http://127.0.0.1:3001/health/ready
```

## 9. Segurança operacional

- Não publique `5440`, `3002` ou `8025` na internet.
- Use HTTPS e `COOKIE_SECURE=true`.
- Mantenha `ENABLE_API_DOCS=false` e `ALLOW_PUBLIC_REGISTRATION=false`.
- Faça backup antes de migração e teste restore.
- Ative MFA para todos os admins.
- O seed demo não é uma configuração de produção.
