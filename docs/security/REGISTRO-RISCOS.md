# Registro de riscos aceitos

- **Data:** 2026-11-26
- **Escopo:** v1 local/Docker; ver `AUDITORIA-2026-11-26.md`.
- **Regra:** todo risco aceito tem dono, prazo de revisão e condição de reabertura.
- **Dono:** responsável técnico do SistemaTickets.

| ID | Risco | Severidade | Por que foi aceito | Condição de reabertura | Revisão |
|---|---|---|---|---|---|
| AUD-007 | Access token válido por até 15 min após troca de e-mail/reset | Medium | Token curto, em memória; refresh e challenges revogados; UI força novo login | Exigência de revogação imediata ou aumento do TTL | Fase 3/final |
| AUD-008 | Rate limit em memória por processo | Medium | Deploy single-instance; limites existem e são configuráveis | Escala horizontal ou abuso distribuído | Antes de HA |
| AUD-009 | Ausência de CSP própria na SPA | Low | Sem HTML dinâmico; API tem CSP; Swagger exige política separada | Introdução de conteúdo HTML/terceiros | Fase 4 |
| AUD-010 | bcrypt trunca em 72 bytes | Low | Custo/compatibilidade; limite documentado | Migração para Argon2id | Fase 4 |
| AUD-011 | Seed demo usa senhas simples | Low | Somente demo local, isolado; senhas reais fortes | Uso do seed em ambiente compartilhado | Imediata |
| AUD-012 | PostgreSQL/Mailpit publicados no compose demo | Info | Facilita inspeção local; não é o compose de produção | Exposição em host público | Imediata |
| AUD-013 | 409 revela e-mail já usado a usuário autenticado | Low | Requer sessão + senha atual; utilidade para o titular | Enumeração virar preocupação de produto | Fase 4 |
| AUD-014 | Sem audit log administrativo consultável | Medium | Logs Pino existem; v1 sem tabela de auditoria de conta | Requisito de compliance ou investigação | Fase 4/5 |
| AUD-015 | 6 advisories high no `npm audit` da API | High (dependência) | Zod não alcançável com schemas/body atuais; CLI Prisma fora da imagem | Nova rota que use coleções Zod grandes ou upgrade disponível | Cada release |

## Riscos fechados nesta rodada

- CORS 500 (AUD-001) — corrigido.
- Tokens pendentes após reset (AUD-002/003) — corrigidos.
- Corrida do último admin (AUD-004) — corrigida com advisory lock.
- nginx web root (AUD-005) — corrigido com imagem unprivileged.
- Versão do nginx (AUD-006) — corrigida com `server_tokens off`.

## Regra de aceite

Um risco só permanece aceito se:

1. tiver impacto e probabilidade descritos;
2. tiver mitigação compensatória verificável;
3. tiver dono e data de revisão;
4. não for Critical/High sem aprovação explícita do responsável do produto.
