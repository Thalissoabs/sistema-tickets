# Matriz de autorização — baseline

- **Versão:** 0.2 (Fases 0–2)
- **Data:** 2026-11-26
- **Código:** `main` em `c5fa0a0` + Fases C/D não commitadas
- **Objetivo:** documentar quem pode acessar cada operação e **onde** a regra é aplicada.

## Modelo de decisão

| Papel | Escopo de tickets | Escopo administrativo |
|---|---|---|
| `REQUESTER` | Apenas tickets criados por ele | Nenhum |
| `AGENT` | Todos os tickets; alterações de status/prioridade/atribuição | Lista de usuários ativos (para atribuição) |
| `ADMIN` | Todos os tickets | Usuários, branding, SMTP, configurações, listagem de inativos |

A API **não confia no papel do JWT**: `requireAuth` valida o token e recarrega
`id`, `email`, `role` e `isActive` no banco em cada requisição. Usuário inativo
recebe 401 mesmo com token ainda válido. `requireRole` aplica o papel do banco.

## Rotas públicas

| Método | Rota | Condição | Regra |
|---|---|---|---|
| GET | `/health` | Sempre | Sem dados sensíveis; service/uptime |
| GET | `/health/ready` | Sempre | Consulta o banco; usado pelo Docker |
| GET | `/api/v1/branding` | Sempre | Nome da empresa e metadados públicos |
| GET | `/api/v1/branding/logo` | Sempre | Logo público, cache imutável |
| POST | `/api/v1/auth/register` | `ALLOW_PUBLIC_REGISTRATION=true` | Cria apenas `REQUESTER`; produção default false |
| POST | `/api/v1/auth/login` | Sempre | Pode retornar `mfaRequired` sem sessão |
| POST | `/api/v1/auth/mfa/verify` | Sempre | Exige challenge válido; emite sessão só após o fator |
| POST | `/api/v1/auth/password-reset/request` | Sempre | 202 genérico; não revela existência |
| POST | `/api/v1/auth/password-reset/confirm` | Sempre | Exige token válido e não usado |
| POST | `/api/v1/auth/email-change/confirm` | Sempre | Exige token válido, não usado e não expirado; não confirma por GET |
| POST | `/api/v1/auth/refresh` | Cookie de refresh | Sem bearer; rotação/reuso detectado |
| POST | `/api/v1/auth/logout` | Cookie de refresh | Revoga o token apresentado; 204 mesmo sem token |
| GET | `/api/v1/openapi.json`, `/api/v1/docs` | `ENABLE_API_DOCS=true` | Produção default false; CSP próprio |

## Rotas autenticadas — todos os papéis

| Método | Rota | Regra adicional |
|---|---|---|
| GET | `/api/v1/auth/me` | Apenas o próprio usuário |
| PATCH | `/api/v1/auth/me/locale` | Apenas o próprio usuário; locale fechado |
| POST | `/api/v1/auth/email-change/request` | Próprio usuário; exige senha atual; rate limit; token só para o novo endereço |
| GET | `/api/v1/auth/mfa` | Apenas o próprio usuário |
| POST | `/api/v1/auth/mfa/setup` | Apenas o próprio usuário |
| POST | `/api/v1/auth/mfa/enable` | Apenas o próprio usuário |
| POST | `/api/v1/auth/mfa/disable` | Senha + TOTP/recovery do próprio usuário |
| POST | `/api/v1/auth/mfa/recovery-codes` | Senha + TOTP/recovery do próprio usuário |
| POST | `/api/v1/tickets` | `createdById` vem de `req.user.id` |
| GET | `/api/v1/tickets` | `REQUESTER` recebe filtro `createdById` |
| GET | `/api/v1/tickets/:id` | `REQUESTER` só se for o criador; 404 caso contrário |
| GET | `/api/v1/tickets/:id/comments` | Mesmo `findTicketForActor` do detalhe |
| POST | `/api/v1/tickets/:id/comments` | Mesmo acesso; `CLOSED` recusa 409 |
| GET | `/api/v1/tickets/:id/activity` | Mesmo acesso; timeline do ticket |
| POST | `/api/v1/tickets/:id/attachments` | Mesmo acesso; requester só anexa aos próprios comentários |
| GET | `/api/v1/attachments/:id/download` | `getAttachmentForDownload` revalida o ticket pelo ator |

## Rotas de staff

| Método | Rota | ADMIN | AGENT | REQUESTER | Onde é aplicado |
|---|---|---|---|---|---|
| GET | `/api/v1/tickets/stats` | ✅ | ✅ | ❌ | `requireRole("ADMIN","AGENT")` |
| GET | `/api/v1/tickets/export.csv` | ✅ | ✅ | ❌ | `requireRole("ADMIN","AGENT")` |
| PATCH | `/api/v1/tickets/:id` | ✅ | ✅ | ❌ | `requireRole("ADMIN","AGENT")` + regra de transição |
| GET | `/api/v1/users` | ✅ (inclui inativos) | ✅ (somente ativos) | ❌ | `requireRole`; `includeInactive` bloqueado para AGENT no handler |
| POST | `/api/v1/users` | ✅ | ❌ | ❌ | `requireRole("ADMIN")` |
| PATCH | `/api/v1/users/:id` | ✅ | ❌ | ❌ | `requireRole("ADMIN")` + proteção de autoadmins |
| POST | `/api/v1/users/:id/password` | ✅ | ❌ | ❌ | `requireRole("ADMIN")` |
| PUT/DELETE | `/api/v1/branding` | ✅ | ❌ | ❌ | `requireAuth, requireRole("ADMIN")` |
| GET/PUT | `/api/v1/email` | ✅ | ❌ | ❌ | `requireRole("ADMIN")` no router |
| POST | `/api/v1/email/test` | ✅ | ❌ | ❌ | Admin; destinatário fixo no e-mail do próprio admin |

## Matriz por capacidade

| Capacidade | REQUESTER | AGENT | ADMIN | Regra de negócio |
|---|---|---|---|---|
| Ver ticket | Próprio | Todos | Todos | `createdById` para requester |
| Criar ticket | ✅ | ✅ | ✅ | `createdById` do token |
| Comentar | Próprio ticket | Todos | Todos | Ticket `CLOSED` bloqueia |
| Anexar | Próprio ticket/comentário | Todos | Todos | Limite global de 5 no ticket |
| Alterar status/prioridade/atribuição | ❌ | ✅ | ✅ | Transições e assignee ativo |
| Ver dashboard | ❌ | ✅ | ✅ | Rota protegida no frontend e API |
| Exportar CSV | ❌ | ✅ | ✅ | Filtros e escape de fórmula |
| Ver usuários | ❌ | Ativos | Todos | Inativos somente ADMIN |
| Criar/editar usuário | ❌ | ❌ | ✅ | Não pode remover o último ADMIN |
| Resetar senha de outro usuário | ❌ | ❌ | ✅ | Revoga refresh; não desativa MFA |
| Editar branding | ❌ | ❌ | ✅ | Upload validado por magic bytes |
| Configurar SMTP | ❌ | ❌ | ✅ | Senha cifrada; nunca retorna |
| Gerenciar o próprio MFA | ✅ | ✅ | ✅ | Senha + fator para desativar/regenerar |

## Regras especiais e invariantes

1. **Requester nunca recebe 403 em ticket alheio:** recebe 404, para não confirmar
   a existência do recurso (`findTicketForActor`/`getTicket`).
2. **Anexo não é público:** o download exige autenticação e revalida o ticket;
   o nome de storage é aleatório e não é usado como URL pública.
3. **Último ADMIN ativo:** `updateUser` conta admins ativos e recusa rebaixar,
   desativar ou remover o último; também recusa autodemissão/autodesativação.
4. **Revogação de sessão:** desativar, mudar papel ou resetar senha revoga todos
   os refresh tokens do usuário. Ativar MFA também revoga os refresh existentes.
5. **MFA é do próprio usuário:** não há endpoint para um ADMIN desativar o MFA de
   outro usuário. Perder autenticador + recovery codes exige intervenção
   operacional (lacuna documentada).
6. **E-mail administrativo:** o teste SMTP vai apenas para `req.user.email`; não
   aceita destinatário arbitrário no corpo.
7. **Rate limits:** login 5/min (configurável), MFA 10/min, reset 5/15 min;
   implementados em memória, por processo.
8. **Flags de produção:** registro público e docs desligados por padrão quando
   `NODE_ENV=production`; a demo do compose pode ligá-los explicitamente.

## Evidência de autorização

| Área | Testes |
|---|---|
| Auth, refresh, logout, roles | `api/tests/integration/auth.test.ts` |
| Tickets, stats, CSV, isolamento | `api/tests/integration/tickets.test.ts` |
| Comentários/timeline | `api/tests/integration/comments.test.ts` |
| Anexos e acesso ao download | `api/tests/integration/attachments-email.test.ts` |
| MFA/reset | `api/tests/integration/mfa-password-reset.test.ts` |
| Troca de e-mail | `api/tests/integration/email-change.test.ts`; E2E `email-change.e2e.ts` |
| Admin/users | `api/tests/integration/admin-users.test.ts` |
| UI RBAC | `web/e2e/flows.e2e.ts`, `web/e2e/admin.e2e.ts` |

## Lacunas de autorização/auditoria

- Não há **audit log administrativo global** para criação/edição/desativação de
  usuários, alterações de branding ou SMTP; existem logs estruturados Pino, mas
  não uma trilha consultável no banco.
- Não há registro persistente de tentativas de login, MFA ou reset (apenas
  `used_at`/`revoked_at` e logs).
- O e-mail não é editável no painel admin; o próprio titular pode alterá-lo com senha atual + verificação no novo endereço (F-032). Não há username.
- MFA sem reset administrativo; necessário definir processo operacional na Fase 1/3.

## Fora do escopo desta matriz

Multi-tenancy, SSO/passkeys, portal público de cliente, permissões customizadas
por ticket, compartilhamento externo de anexos e API keys de integração.
