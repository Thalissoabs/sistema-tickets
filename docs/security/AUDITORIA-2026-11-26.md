# Auditoria interna de segurança — 2026-11-26

- **Tipo:** auditoria interna (não independente)
- **Escopo:** API Express, SPA React, PostgreSQL, imagens Docker, nginx, fluxos de autenticação, MFA, reset de senha, troca de e-mail, anexos, SMTP e CI.
- **Regra:** nenhum achado Critical/High fica aberto sem aceite formal; Medium tem correção ou plano; Low/Info documentados.
- **Código:** `HEAD c5fa0a0` + Fases C/D não commitadas. Este relatório não implica commit.

## Método

1. Revisão estática de rotas, middlewares, serviços, schema Prisma, Dockerfiles, nginx, dependências e logs.
2. Prova adversarial HTTP com `scripts/security-probe.py` contra o stack Docker em `:8080`.
3. Suítes existentes: API Vitest/Supertest, web Testing Library, Playwright/Mailpit e axe.
4. Verificação operacional: usuários dos containers, headers, portas, healthchecks, `npm audit --omit=dev`.
5. Reteste de cada correção com teste automatizado/probe.

## Evidência executada

| Verificação | Resultado |
|---|---|
| `scripts/security-probe.py` | 27/27 checks (26/11/2026) |
| API tests | 105/105 |
| Web tests | 35/35 |
| Playwright | 10/10 |
| axe | 17 telas, 0 violações |
| API container | UID 1000 (`node`), `/app/uploads` de `node` |
| Web container | UID 101 (`nginx`), imagem unprivileged |
| `npm audit --omit=dev` web | 0 |
| `npm audit --omit=dev` API | 6 high aceitos/documentados (Zod, zod-to-openapi, Prisma/effect/deepmerge-ts) |

## Achados

### Corrigidos

| ID | Severidade | Achado | Correção | Reteste |
|---|---|---|---|---|
| AUD-001 | Medium | Origem CORS não permitida caía no error handler e retornava **500**, em vez de apenas não refletir o header | `cors` callback retorna `null, false`; browser bloqueia a resposta, API mantém o status normal | `auth.test.ts` (CORS) + probe check |
| AUD-002 | Medium | Reset de senha autoatendimento não apagava tokens de **troca de e-mail** pendentes | `resetPassword` apaga `emailChangeToken` na mesma transação | API test + revisão de transação |
| AUD-003 | Medium | Reset administrativo revogava refresh, mas deixava challenges MFA e tokens de reset/e-mail pendentes | Transação apaga `mfaChallenge`, `passwordResetToken` e `emailChangeToken` | `users-branding.test.ts` verifica contagens zero |
| AUD-004 | Medium | Proteção do último ADMIN ativo era check-then-update, sujeita a corrida entre duas demissões simultâneas | Transação com `pg_advisory_xact_lock(839201)`; check e update na mesma seção crítica | API tests de admin; revisão estática |
| AUD-005 | Medium | Container web nginx rodava como **root** | Imagem `nginxinc/nginx-unprivileged:1.27-alpine`, listen 8080, healthcheck e compose atualizados | `id` no container = `nginx`; health 200 |
| AUD-006 | Low | `Server` expunha a versão exata do nginx | `server_tokens off;` no nginx | Header após rebuild do web |

### Aceitos / com plano

| ID | Severidade | Achado | Decisão |
|---|---|---|---|
| AUD-007 | Medium | Access token emitido antes da troca de e-mail continua válido até 15 min; refresh, challenges e tokens de reset são revogados | Aceito: access token é curto e em memória; revogação global exigiria token version/denylist. Registrado em `REGISTRO-RISCOS.md`. |
| AUD-008 | Medium | Rate limits são em memória, por processo; múltiplas réplicas exigem store compartilhado | Aceito para single-instance; plano de Redis/edge antes de escala horizontal. |
| AUD-009 | Low | SPA não tem CSP próprio (o `/api/` tem CSP para Swagger) | Aceito: não há `dangerouslySetInnerHTML`; CSP estrita exige separar a política do Swagger. |
| AUD-010 | Low | bcrypt trunca acima de 72 bytes, mas a política aceita 128 caracteres | Aceito e documentado; migrar para Argon2id antes de permitir passphrases longas. |
| AUD-011 | Low | Seed demo usa senhas simples e bypassa a política | Intencional e isolado no seed local; toda senha real passa pela política forte; documentado em README/DEMO. |
| AUD-012 | Info | Compose demo publica PostgreSQL e Mailpit em `0.0.0.0` | Aceito apenas para demo local; documentar que não deve ir para host público. |
| AUD-013 | Low | Troca de e-mail retorna 409 para endereço já usado, revelando existência a um usuário autenticado | Aceito: requer sessão + senha atual; o risco de enumeração é limitado. |
| AUD-014 | Medium | Sem audit log administrativo persistente para usuários/branding/SMTP/login | Aceito para v1; coberto por logs Pino, mas não por trilha consultável. Plano na Fase 4/5. |
| AUD-015 | High (dependências) | 6 advisories high no `npm audit` da API (Zod, zod-to-openapi, Prisma/effect/deepmerge-ts) | Aceite formal: Zod não alcançável com os schemas atuais + body 100 KB; CLI Prisma não está na imagem runtime. Migração major planejada. |

## Controles verificados

- JWT HS256, issuer/audience/algorithm pinados; role recarregada do banco.
- Refresh opaco com hash, rotação, detecção de reuso e revogação em cascata.
- Cookies `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Secure` em produção.
- RBAC e isolamento de requester (404 para ticket alheio); probe confirmou 403/404.
- CORS restrito; origem maliciosa não recebe header e não derruba a API.
- Reset genérico para e-mail conhecido/desconhecido; ambos 202.
- Troca de e-mail exige senha atual e token de uso único no novo endereço; GET não confirma.
- Anexos por magic bytes, download autenticado, CSP `sandbox`, `nosniff`, nome gerado.
- Containers: API não-root; web não-root; nenhum socket Docker montado.
- Headers de segurança e ausência de `X-Powered-By`.
- Migrações e seed resetáveis; demo tem 5 tickets e 3 usuários.

## Limitações

- Auditoria **interna**, não substitui pentest independente.
- Probe usa HTTP contra o stack local; não cobre browser real para CSRF/XSS, embora E2E/axe cubram fluxos e acessibilidade.
- Sem teste de carga/DoS, sem fuzzing de upload e sem teste com leitor de tela real.
- Não foram testadas múltiplas réplicas, Redis, TLS real, HSTS no proxy nem restauração de backup nesta rodada.
- O relatório não afirma conformidade com ISO 27001, SOC 2 ou LGPD; apenas evidência técnica do escopo.

## Reprodução

```bash
export PATH="/c/Program Files/Docker/Docker/resources/bin:$PATH"
DB_PORT=5440 API_PORT=3002 WEB_PORT=8080 docker compose -p sistema-tickets-e2e up -d
python scripts/security-probe.py http://localhost:8080
bash scripts/verify-phase.sh browser
cd api && npm audit --omit=dev
cd ../web && npm audit --omit=dev
```
