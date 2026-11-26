# Changelog

Formato baseado em Keep a Changelog. O projeto ainda não tem releases públicas
versionadas; este arquivo será atualizado no primeiro `v1.0.0`.

## Unreleased

### Added

- Instalação guiada em `install.sh`: modo demo, produção, HTTPS com Caddy,
  geração de segredos, criação do primeiro ADMIN e smoke test.
- `compose.prod.yml`, `compose.https.yml`, `Caddyfile`, `.env.example`.
- Documentação de instalação Linux e Windows/WSL2.
- Licença Apache-2.0.
- Verificação estrutural do relatório HTML.

### Security

- Compose parametrizado: banco, JWT e chave de settings deixam de usar valores
  fixos de demonstração.
- Portas de banco/API/web ligadas a `127.0.0.1` por padrão.
- Mailpit passa a existir apenas no perfil `demo`.
- `restart: unless-stopped` nos serviços persistentes.

## v1.0.0 — pendente

Primeira versão pública: helpdesk single-tenant com tickets, SLA, comentários,
anexos, dashboard, branding, SMTP/outbox, MFA TOTP, reset de senha, troca de
e-mail verificada, PT-BR/EN, Docker, testes e auditoria interna.
