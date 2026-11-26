# Manual de manutenção — SistemaTickets

- **Público:** quem for alterar, operar ou revisar o sistema.
- **Objetivo:** explicar onde cada regra vive, por que ela existe e como provar que
  uma mudança não quebrou outra parte.
- **Regra:** comportamento só muda com teste; comentário explica **por que**, não
  repete o código.

## 1. Mapa mental

```text
Browser (React)
  │  Bearer access token em memória + cookie refresh HttpOnly
  ▼
nginx (web) ── /api/ ──► Express (API) ── Prisma ──► PostgreSQL
  │                         │
  └── SPA estática          ├── outbox ──► SMTP
                            └── uploads (volume)
```

- O browser nunca recebe a senha SMTP, o segredo MFA nem o hash de token.
- O nginx serve a SPA e faz proxy de `/api/`; não serve `uploads/`.
- A API é a única camada que fala com o banco e com o SMTP.

## 2. Camadas e regra de dependência

| Camada | Pasta | Pode importar | Não pode |
|---|---|---|---|
| Domínio | `api/src/domain` | tipos puros e erros de domínio controlados | Express, Prisma, filesystem |
| Aplicação | `api/src/application` | domínio, Prisma, infra | manipular `req`/`res` |
| HTTP | `api/src/http` | aplicação, schemas Zod | regra de negócio pesada |
| Infra | `api/src/infra` | libs de infraestrutura | importar rotas |
| Frontend | `web/src` | cliente HTTP, contexts, i18n | acessar banco/SMTP |

Se uma regra puder ser testada sem banco, ela pertence ao domínio. Se envolver
transação, autorização ou efeito externo, pertence à aplicação. A rota apenas
valida entrada, autentica, chama o caso de uso e escolhe o status HTTP.

## 3. Módulos e invariantes

| Módulo | Arquivo principal | Invariante que não pode cair |
|---|---|---|
| Senha | `api/src/domain/password.ts` | 12–128, maiúscula, minúscula, número e símbolo; seed demo é bypass explícito |
| SLA | `api/src/domain/sla.ts` | Prazo é calculado na criação e vira data absoluta no banco |
| Status | `api/src/domain/ticket-status.ts` | `CLOSED` é terminal; toda transição grava atividade |
| Sessão | `api/src/application/auth-service.ts` | Access token é curto; refresh é rotativo, hasheado e detecta reuso |
| MFA | `api/src/application/mfa-service.ts` | Segredo só é persistido após código válido; recovery code é single-use |
| Reset | `api/src/application/password-reset-service.ts` | Token 30 min, single-use; resposta genérica; não desativa MFA |
| Troca de e-mail | `api/src/application/email-change-service.ts` | Senha atual + link no novo endereço; endereço antigo só é alertado |
| Tickets | `api/src/application/ticket-service.ts` | Requester só enxerga o próprio ticket; `findTicketForActor` é o ACL único |
| Anexos | `api/src/application/attachment-service.ts` | Magic bytes, 5×10 MB, nome gerado, download autenticado |
| Outbox | `api/src/application/email-service.ts` | E-mail é persistido antes da rede; retry limitado; reset funciona sem notificações |
| Usuários | `api/src/application/user-service.ts` | Último ADMIN ativo protegido; reset admin invalida fluxos pendentes |
| Erros | `api/src/http/error-codes.ts` | Código é contrato estável; frontend traduz por código |

## 4. Fluxos que merecem cuidado

### Login e MFA

1. `login` normaliza o e-mail e verifica bcrypt; e-mail inexistente usa um hash
   dummy para não revelar contas pelo tempo.
2. Se MFA está ativo, a resposta é `mfaRequired` + challenge de 5 min; **não** há
   refresh cookie nessa etapa.
3. `completeMfaLogin` verifica TOTP/recovery e consome o challenge com
   `updateMany` condicional; duas requisições concorrentes não criam duas sessões.
4. Enabling MFA revoga refresh tokens antigos; a sessão anterior não pode ignorar
   o novo fator.

### Reset de senha

- A solicitação sempre responde 202, mesmo para e-mail desconhecido/inativo.
- O token é aleatório de 32 bytes; só o SHA-256 fica no banco.
- A confirmação consome o token e, na mesma transação, troca a senha, revoga
  refresh, challenges MFA e tokens de troca de e-mail pendentes.
- **Não** desative MFA no reset: o segundo fator continua valendo.

### Troca de e-mail

- Exige sessão + senha atual.
- O token vai para o novo endereço; o antigo continua sendo o login até a
  confirmação.
- A página `/confirm-email` não confirma no GET; o botão faz POST para evitar que
  scanners de link consumam o token.
- A confirmação revalida unicidade e revoga refresh/challenges/reset pendentes.
- O access token já emitido sobrevive no máximo 15 min (risco aceito AUD-007).

### Outbox

- `enqueueEmail` grava antes de tentar SMTP. Se o banco falhar, o chamador vê o
  erro; se o SMTP falhar depois, a linha permanece `PENDING` e tenta de novo.
- `transactional: true` (reset e troca de e-mail) ignora o switch de notificações
  de ticket, mas ainda exige SMTP configurado.
- O worker é single-process; múltiplas réplicas exigem coordenação/claim
  (ver AUD-008).

### Anexos

- O nome original é limpo, mas o nome em disco é gerado (`Date.now` + random).
- O tipo é decidido por magic bytes: PDF, PNG, JPEG, WebP, ZIP/Office, texto/CSV
  UTF-8. SVG é recusado.
- O download passa por `findTicketForActor`; o `Content-Disposition` é attachment
  e o `Content-Security-Policy` é `sandbox`.
- Arquivos órfãos são removidos se a transação falhar; o inverso não é prometido.

### Administração

- O admin não edita o e-mail de outro usuário; o titular usa Segurança.
- Reset administrativo invalida refresh, MFA challenges, reset e troca de e-mail
  pendentes.
- A proteção do último admin usa `pg_advisory_xact_lock(839201)`; não troque por
  um `count` fora da transação.
- Desativar ou mudar papel revoga refresh; o próximo request já lê o banco.

## 5. Códigos de erro

| Código | HTTP | Quando |
|---|---|---|
| `BAD_REQUEST` | 400 | Pedido inválido genérico |
| `INVALID_JSON` | 400 | Corpo não é JSON |
| `UNAUTHORIZED` | 401 | Sem token, token inválido ou conta inativa |
| `FORBIDDEN` | 403 | Papel insuficiente ou registro desabilitado |
| `NOT_FOUND` | 404 | Recurso inexistente ou fora do escopo do requester |
| `CONFLICT` | 409 | E-mail duplicado, transição inválida, último admin |
| `PAYLOAD_TOO_LARGE` | 413 | Upload acima do limite |
| `UNPROCESSABLE_ENTITY` | 422 | Regra de negócio/validação semântica |
| `VALIDATION_ERROR` | 422 | Schema Zod inválido |
| `UPLOAD_ERROR` | 422 | Erro de multipart |
| `RATE_LIMITED` | 429 | Limite de login/MFA/reset/troca |
| `UPSTREAM_ERROR` | 502 | SMTP indisponível no teste |
| `INTERNAL_ERROR` | 500 | Erro não mapeado; nunca expõe stack |

O frontend usa `apiErrorMessage`/i18n por código. Não altere um valor sem migrar
as chaves de tradução e os testes.

## 6. Banco e migrações

- Schema em `api/prisma/schema.prisma`; migrações versionadas em
  `api/prisma/migrations/`.
- Nunca edite uma migração já aplicada em produção; crie a próxima.
- Produção é PostgreSQL; recursos específicos (advisory lock, `to_char`) são
  intencionais e devem ser testados no banco real.
- Seed é apenas demo: não rode em produção; `admin:create` é o bootstrap.
- Migração + seed são idempotentes no fluxo Docker, mas o seed não apaga dados.

## 7. Testes e gate

| Camada | Comando | O que cobre |
|---|---|---|
| Domínio/API | `cd api && npm test` | unitários + integração PostgreSQL |
| Web | `cd web && npm test` | componentes e fluxos de UI |
| E2E | `cd web && npm run e2e` | Playwright contra o stack |
| Acessibilidade | `cd web && npm run audit:axe` | 17 telas, WCAG 2.2 AA |
| Segurança | `python scripts/security-probe.py` | RBAC, IDOR, CORS, cookies, reset, e-mail |
| Relatório HTML | `cd web && npm run audit:report` | axe desktop/mobile do artefato |
| Fase completa | `bash scripts/verify-phase.sh browser` | lint, typecheck, testes, build, E2E, axe, relatório |

O gate não reseta o demo. Depois de E2E:

```bash
docker compose down -v
./install.sh --demo --force --non-interactive
```

## 8. Runbooks curtos

### SMTP parou

1. `/admin/email` → conferir host/porta/segurança/remetente.
2. Enviar e-mail de teste; erro aparece na tela e em `smtp_last_test_error`.
3. Reset continua respondendo 202 mesmo sem SMTP; o token fica pendente?
   **Não** para troca de e-mail: ela retorna 422 e remove o token.
4. O outbox mostra pendentes/falhos; após 5 tentativas vira `FAILED`.

### Usuário perdeu MFA

- Não existe bypass silencioso. Um admin pode resetar a senha, mas **não**
  desativar MFA sem o segundo fator.
- Se o usuário perdeu o dispositivo e os recovery codes, o caminho é operacional:
  criar/atualizar a conta com `admin:create` ou intervenção no banco, documentada.

### Último admin

- O sistema recusa auto-rebaixamento e a corrida é serializada.
- Se já houver zero admins ativos, restaure por `admin:create` (com senha forte)
  ou por procedimento de banco aprovado.

### Anexo não baixa

1. Confirmar que o usuário vê o ticket certo (`404` para ticket alheio é correto).
2. Verificar o volume `uploads_data` e a linha `attachments`.
3. O download usa `path.basename`; nunca monte caminho com nome original.

## 9. Checklist de mudança

- [ ] A regra está na camada correta (domínio/aplicação/http)?
- [ ] A mudança altera contrato de erro, schema, cookie ou token? Atualize docs e
  testes de contrato.
- [ ] Há teste do caminho feliz e do caminho de falha?
- [ ] A mudança toca autorização/ACL? Teste requester, agent e admin.
- [ ] A mudança toca MFA/reset/e-mail? Teste uso único, expiração e revogação.
- [ ] A mudança toca upload? Teste magic bytes, limite e download.
- [ ] Migração é nova e reversível por deploy/rollback?
- [ ] `npm run lint`, `typecheck`, testes, build e gate passaram?
- [ ] Documentação de feature/ADR/risco foi atualizada?
- [ ] Nenhum segredo, token ou senha foi logado/commitado?

## 10. Limites conhecidos

Ver `docs/security/REGISTRO-RISCOS.md` para o registro formal. Os principais:

- access token sobrevive até 15 min após troca/reset;
- rate limit em memória, single-instance;
- bcrypt trunca em 72 bytes;
- SPA sem CSP própria;
- audit log administrativo consultável ainda não existe;
- 6 advisories high de dependências da API aceitos com justificativa.

## 11. Onde procurar

- Arquitetura: `docs/ARCHITECTURE.md`
- Funcionalidades e evidências: `docs/FUNCIONALIDADES.md`
- Autorização: `docs/security/MATRIZ-AUTORIZACAO.md`
- Auditoria: `docs/security/AUDITORIA-2026-11-26.md`
- Ameaças: `docs/security/MODELO-AMEACAS.md`
- Operação: `docs/DEPLOY.md`
- Demo: `docs/DEMO.md`
- Acessibilidade: `docs/ACESSIBILIDADE.md`
- Decisões: `docs/adr/`
