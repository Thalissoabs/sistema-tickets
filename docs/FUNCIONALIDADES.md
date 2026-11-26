# Registro de funcionalidades — baseline

- **Versão:** 0.3 (Fases 0–5)
- **Data:** 2026-11-26
- **Código de referência:** `main` em `c5fa0a0` + Fase C (MFA/reset) não commitada
- **Escopo:** inventário funcional e técnico; não substitui a auditoria da Fase 3
- **Fonte de verdade:** código, schema Prisma, testes e documentação do repositório

## Como usar

Cada funcionalidade tem um ID estável (`F-###`). O relatório final da Fase 5
referencia esses IDs. Ao alterar uma funcionalidade, atualize:

1. a ficha correspondente neste arquivo;
2. os testes e a evidência;
3. a matriz de autorização, se a regra de acesso mudar;
4. o ADR, se houver decisão de arquitetura nova.

**Status:** `Implementado` · `Parcial` · `Gap` · `Fora do escopo v1`.

## Atores e superfícies

| Ator | Como entra | O que enxerga |
|---|---|---|
| Público | Login, registro (quando habilitado), reset, branding | Marca, login e páginas de recuperação |
| `REQUESTER` | Login | Próprios tickets, comentários, anexos e timeline |
| `AGENT` | Login | Todos os tickets, dashboard, comentários, anexos, CSV, lista de usuários ativos |
| `ADMIN` | Login | Tudo do agente + usuários, branding, SMTP, papéis e configurações |

A autorização detalhada está em [`security/MATRIZ-AUTORIZACAO.md`](security/MATRIZ-AUTORIZACAO.md).

---

## Identidade, sessão e conta

| ID | Funcionalidade | Atores | Superfície | Controles principais | Evidência | Estado / lacuna |
|---|---|---|---|---|---|---|
| F-001 | Login por e-mail e senha | Público | `POST /api/v1/auth/login`; `/login` | bcrypt; hash dummy para e-mail inexistente (timing); erro genérico; rate limit 5/min; JWT de acesso de 15 min em memória; cookie de refresh `HttpOnly`/`SameSite=Lax`; `Cache-Control: no-store` | `auth.test.ts`, E2E de login | Implementado |
| F-002 | Refresh com rotação e detecção de reuso | Sessão | `POST /auth/refresh` | Token de 48 bytes, hash SHA-256 no banco, 7 dias; rotação a cada uso; reuso revoga a família inteira; cookie restrito a `/api/v1/auth` | `auth.test.ts`, E2E | Implementado |
| F-003 | Logout | Sessão | `POST /auth/logout` | Revoga o refresh apresentado e limpa o cookie; não depende de access token válido | `auth.test.ts` | Implementado |
| F-004 | Registro público de requester | Público (flag) | `POST /auth/register` | Desabilitado por padrão em produção (`ALLOW_PUBLIC_REGISTRATION`); papel fixo `REQUESTER`; política forte de senha; e-mail único | `auth.test.ts`, `password.test.ts` | Implementado, condicionado à flag |
| F-005 | MFA TOTP — inscrição e gestão | Todos autenticados | `GET /auth/mfa`, `POST /auth/mfa/setup`, `/enable`, `/disable`, `/recovery-codes`; `/account/security` | Segredo AES-256-GCM em repouso; QR e chave manual; confirmação do primeiro código; 8 recovery codes hasheados; desativar/regenerar exige senha + fator; ativar revoga refresh tokens existentes | `mfa-password-reset.test.ts`, `totp.test.ts`, E2E MFA | Implementado; perda de autenticador + códigos exige reset operacional, sem UI de admin |
| F-006 | Desafio de MFA no login | Público | `POST /auth/mfa/verify`; `/login` | Challenge opaco de 32 bytes, hash no banco, 5 min, uso único; código errado não consome; 10 tentativas/min; sem sessão antes do segundo fator | `mfa-password-reset.test.ts`, E2E MFA | Implementado |
| F-007 | Códigos de recuperação | Todos com MFA | `POST /auth/mfa/verify`; `/account/security` | 8 códigos `XXXXX-XXXXX`, SHA-256, uso único; exibidos uma vez; regeneração exige fator; não há reemissão sem autenticação | `totp.test.ts`, E2E MFA | Implementado |
| F-008 | Reset de senha autoatendimento | Público | `POST /auth/password-reset/request`, `/confirm`; `/forgot-password`, `/reset-password` | Token de 32 bytes, SHA-256, 30 min, uso único; resposta 202 genérica; não revela conta; senha nova passa pela política forte; revoga refresh tokens e challenges MFA; **não desativa MFA**; e-mail transacional pelo outbox | `mfa-password-reset.test.ts`, E2E reset + Mailpit | Implementado; exige SMTP configurado |
| F-009 | Gestão de usuários pelo admin | `ADMIN` | `GET/POST/PATCH /users`, `POST /users/:id/password`; `/admin/users` | Só ADMIN cria/edita/reseta; admin não edita e-mail (o titular faz em Segurança); papel e status; admin não pode rebaixar/desativar a si; último ADMIN ativo protegido; revoga refresh ao desativar, mudar papel ou resetar senha | `admin-users` tests, E2E admin | Implementado; e-mail é autoatendimento (F-032), não edição administrativa |
| F-010 | Reset administrativo de senha | `ADMIN` | `POST /users/:id/password` | Nova senha pela política forte; revoga refresh tokens; não altera MFA | `users-branding.test.ts`, `mfa-password-reset.test.ts` | Implementado |
| F-011 | RBAC e isolamento de requester | Todos | Todas as rotas protegidas | `requireAuth` recarrega usuário/role do banco; `requireRole`; requester filtrado por `createdById` na lista, detalhe, comentários, timeline e anexos | `auth`, `tickets`, `attachments` tests | Implementado |
| F-012 | Proteção do último administrador | `ADMIN` | `PATCH /users/:id` | Não permite autodemissão/autodesativação; conta admins ativos antes de rebaixar/desativar o último | `admin-users` tests | Implementado |

## Tickets e colaboração

| ID | Funcionalidade | Atores | Superfície | Controles principais | Evidência | Estado / lacuna |
|---|---|---|---|---|---|---|
| F-013 | Criação de ticket | Todos autenticados | `POST /tickets`; `/tickets/new` | Zod; `createdById` vem do token; SLA por prioridade; timestamp; activity log na mesma transação; e-mail enfileirado após commit | `tickets.test.ts`, E2E | Implementado |
| F-014 | Lista, busca, filtros e paginação | Todos (requester vê os próprios) | `GET /tickets`; `/tickets` | Filtro de `createdById` para requester; paginação máx. 100; ordenação permitida; busca e filtros por status/prioridade | `tickets.test.ts`, E2E dashboard | Implementado |
| F-015 | Detalhe do ticket | Todos com acesso | `GET /tickets/:id`; `/tickets/:id` | Requester só o próprio; 404 em vez de 403 para não confirmar existência; inclui comentários, timeline e anexos serializados | `tickets.test.ts` | Implementado |
| F-016 | Ciclo de vida e SLA | `ADMIN`, `AGENT` | `PATCH /tickets/:id` | `OPEN → IN_PROGRESS → RESOLVED → CLOSED`; `RESOLVED → IN_PROGRESS` reabre; `CLOSED` imutável; transição inválida 409 com permitidas; `resolvedAt`/`closedAt`; SLA URGENT 4h/HIGH 8h/MEDIUM 24h/LOW 72h | `ticket-status`, `sla`, `tickets` tests | Implementado |
| F-017 | Prioridade, atribuição e categoria | `ADMIN`, `AGENT` | `PATCH /tickets/:id` | Atribuído precisa ser ADMIN/AGENT ativo; prioridade recalcula `dueAt` a partir de `createdAt`; activity log transacional | `tickets.test.ts` | Implementado |
| F-018 | Comentários | Todos com acesso | `GET/POST /tickets/:id/comments` | Requester só nos próprios; ticket `CLOSED` recusa 409; activity log na transação; notificação enfileirada após commit | `comments` tests, E2E | Implementado |
| F-019 | Timeline de atividades | Todos com acesso | `GET /tickets/:id/activity` | Acesso pelo mesmo `findTicketForActor`; ator selecionado com nome/e-mail/papel; auditoria de mudanças do ticket | `comments`/`tickets` tests | Implementado; não é um audit log administrativo global |
| F-020 | Anexos em ticket/comentário | Todos com acesso | `POST /tickets/:id/attachments`; `GET /attachments/:id/download` | 10 MB/arquivo, 5 por ticket, 5 por request; magic bytes (PDF/imagens/OOXML/texto/CSV); nome gerado; download autenticado; `nosniff`; CSP `sandbox`; `Content-Disposition: attachment`; requester só anexa aos próprios comentários | `attachments-email` tests, E2E | Implementado; sem antivírus/varredura de conteúdo |
| F-021 | Exportação CSV | `ADMIN`, `AGENT` | `GET /tickets/export.csv` | Filtros validados; BOM UTF-8; escape de fórmula (`= + - @`); `Content-Disposition`; sem dados de requester além do escopo autorizado | `tickets.test.ts` | Implementado |
| F-022 | Dashboard e métricas | `ADMIN`, `AGENT` | `GET /tickets/stats`; `/dashboard` | Rota/role; contagens por status, atrasados, tempo médio; links filtrados; estados de carregamento/erro | `dashboard` tests, E2E | Implementado |

## Comunicação, marca e administração

| ID | Funcionalidade | Atores | Superfície | Controles principais | Evidência | Estado / lacuna |
|---|---|---|---|---|---|---|
| F-023 | Branding da empresa | Público lê; `ADMIN` escreve | `GET /branding`, `/branding/logo`; `PUT/DELETE`; `/admin/settings` | Nome/logo públicos; upload 2 MB; PNG/JPEG/WebP por magic bytes; SVG recusado; nome de arquivo gerado; logo público imutável; escrita só ADMIN | `branding` tests, E2E | Implementado |
| F-024 | Configuração SMTP | `ADMIN` | `GET/PUT /email`; `/admin/email` | Senha AES-256-GCM, nunca retornada; campo em branco preserva; `clearPassword` remove; validação de host/from/porta; teste só para o e-mail do admin logado | `attachments-email` tests, E2E | Implementado |
| F-025 | Notificações e outbox de e-mail | Sistema | `email_outbox`; worker no `server.ts` | Fila persistente; retry com backoff; link do ticket, sem anexos; notificações de ticket dependem do toggle; reset é transacional e passa mesmo com notificações desligadas | `attachments-email`, `mfa-password-reset` tests, E2E Mailpit | Implementado; worker single-process; sem inbound/bounce |
| F-026 | Health e prontidão | Público | `GET /health`, `/health/ready` | Saúde sem detalhes sensíveis; readiness consulta o banco | smoke/Docker healthcheck | Implementado |
| F-027 | OpenAPI e Swagger | Público quando habilitado | `/api/v1/openapi.json`, `/docs` | Desabilitado por padrão em produção (`ENABLE_API_DOCS`); CSP para Swagger UI; `Cache-Control: no-store` | OpenAPI test, docs | Implementado, condicionado à flag |
| F-028 | i18n e idioma | UI e e-mails | `web/src/i18n/{en,pt-BR}.ts`, `I18nProvider`; `PATCH /auth/me/locale`; `/account/security` | Dois dicionários com paridade testada; `t()` com interpolação; seletor no login/header; persistência; `<html lang>`; `Intl`; erros da API por código; e-mails no locale do destinatário | i18n parity/switch, E2E i18n, axe PT/EN | **Implementado**; conteúdo digitado por usuários não é traduzido |
| F-029 | Acessibilidade e UX responsiva | UI | Todas as telas | Skip link; foco visível; landmarks; tabelas viram cartões; contraste; axe; `prefers-reduced-motion` | `ACESSIBILIDADE.md`, axe 17 scripted / 21 acumuladas, EN + PT-BR | Implementado |
| F-030 | Seed e bootstrap de admin | Operação | `prisma/seed.ts`, `admin:create` | Seed só local; nomes `Admin`/`Agent`/`Requester`; senhas demo simples por env e bypass documentado; bootstrap de produção exige política forte | README/DEMO | **Implementado** — seed demo isolado da política; credenciais reais são fortes |
| F-031 | Docker, deploy e CI | Operação | `docker-compose.yml`, Dockerfiles, workflow | Multi-stage; migrate separado; healthchecks; API `node` e web nginx unprivileged; compose local com Mailpit; CI definido, não executado no GitHub | docs/DEPLOY, Docker, auditoria | Implementado localmente; CI nunca rodou no GitHub |
| F-032 | Troca de e-mail autoatendimento | Todos autenticados | `POST /auth/email-change/request`, `/confirm`; `/account/security`, `/confirm-email` | Senha atual obrigatória; token de 32 bytes, SHA-256, 30 min, uso único; verificação no novo endereço; aviso ao antigo; revoga refresh tokens; senha e token não aparecem em logs; e-mail localizado | `email-change.test.ts`, E2E email change + Mailpit | Implementado; exige SMTP; token de acesso existente expira em até 15 min |
| F-033 | Política de senha forte | Todos com senha definida | `password.ts`; schemas de registro/reset/admin | 12–128 caracteres, maiúscula, minúscula, número e símbolo; demo seed é exceção explícita; `admin:create` valida a política | `password.test.ts`, API integration, UI hints | Implementado |

## Modelo de dados (visão de rastreabilidade)

| Tabela | Papel | Campos sensíveis/notas |
|---|---|---|
| `users` | Identidade e papel | `password_hash`; `locale`; `mfa_secret_encrypted`; `mfa_enabled`; e-mail único |
| `refresh_tokens` | Sessões de refresh | Hash, expiração, revogação, user agent/IP |
| `mfa_recovery_codes` | Fallback do MFA | Hash, `used_at` |
| `mfa_challenges` | Desafio de login | Hash, expiração, `used_at` |
| `password_reset_tokens` | Reset | Hash, expiração, `used_at` |
| `email_change_tokens` | Troca de e-mail | Novo e-mail, hash, expiração, `used_at` |
| `tickets` | Chamados | Número, status, prioridade, SLA, criador/atribuído |
| `comments` | Conversa | Corpo, autor, ticket |
| `activity_logs` | Timeline do ticket | Ação, de/para, metadados, ator |
| `attachments` | Arquivos | Nome original, nome de storage, MIME, tamanho |
| `email_outbox` | Fila de e-mail | Destinatário, assunto, texto/HTML, tentativas |
| `app_settings` | Configuração | Branding e SMTP; senha SMTP cifrada |

## Evidência baseline

| Verificação | Resultado em 2026-11-26 |
|---|---|
| API tests | **105/105**, 16 arquivos |
| Web tests | **35/35**, 14 arquivos |
| E2E | **10/10** (última execução verde) |
| axe | **17 telas do script**, 0 violações; tabela acumulada de 21 telas (EN + PT-BR) |
| `npm audit --omit=dev` web | **0** |
| `npm audit --omit=dev` API | **6 high** aceitos/documentados: zod, zod-to-openapi, Prisma e transitivos; nodemailer fixado em 10.x |
| Docker | `api`, `db`, `mailpit`, `web` healthy após reset |

## Lacunas baseline

1. **Tradução de conteúdo:** a interface e os e-mails estão localizados, mas títulos/descrições/comentários digitados por usuários permanecem no idioma original (comportamento esperado).
2. **Seed fora da política (intencional):** as senhas demo são simples; o seed bypassa `passwordIssues` e toda senha real passa pela política forte.
3. **Login é e-mail:** não existe username; o e-mail é alterado pelo próprio titular com senha atual + verificação (F-032).
4. **Auditoria administrativa ausente:** alterações de usuários, branding, SMTP e login não têm tabela de auditoria persistente; há logs Pino, mas não trilha consultável.
5. **MFA sem reset de admin:** perder autenticador + recovery codes exige intervenção operacional.
6. **TOTP replay:** tolerância de ±1 passo; rate limit reduz, mas não elimina replay dentro da janela.
7. **Rate limit em memória:** por processo; múltiplas réplicas exigem store compartilhado.
8. **Anexos sem AV:** validação por tipo/magic bytes e download forçado, mas sem varredura antimalware.
9. **Outbox single-worker:** sem lock compartilhado; múltiplas réplicas podem duplicar envio.
10. **Dependências API:** 6 advisories high aceitos; migração major de Zod/OpenAPI/Prisma pendente.
11. **CI não validado:** workflow existe, mas nunca executou no GitHub.
12. **Cobertura:** não há métrica/threshold de cobertura; a evidência é a suíte funcional.

## Fora do escopo v1

Multi-tenancy, branding por organização, SSO/passkeys, portal público de cliente,
e-mail inbound/bounce, armazenamento de anexos em objeto externo, HA/escala
horizontal, faturamento e integrações externas.
