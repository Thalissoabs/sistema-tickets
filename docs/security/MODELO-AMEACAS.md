# Modelo de ameaças — SistemaTickets v1

- **Data:** 2026-11-26
- **Método:** STRIDE sobre os limites de confiança do monólito modular.
- **Escopo:** navegador, nginx, API Express, PostgreSQL, SMTP/outbox, arquivos.

## Ativos

| Ativo | Impacto se comprometido |
|---|---|
| Credenciais e hashes de senha | Account takeover |
| Refresh tokens | Sessão persistente |
| Segredos MFA e recovery codes | Bypass do segundo fator |
| Tokens de reset e troca de e-mail | Account takeover |
| Tickets, comentários e anexos | Vazamento de dados internos/PII |
| Trilha de atividades | Perda de integridade/auditoria |
| SMTP e branding | Phishing/spoofing e fraude |
| Segredos de deploy | Comprometimento total |

## Limites de confiança

```text
Browser
  │ HTTPS (produção) / HTTP (demo local)
  ▼
nginx (web) ── /api/ ──► API Express ──► PostgreSQL
  │                         │
  └── SPA estática          ├── outbox ──► SMTP/Mailpit
                            └── uploads (volume)
```

- O browser é não confiável; o token de acesso fica em memória e o refresh em
  cookie `HttpOnly`.
- nginx é confiável para `X-Forwarded-*` somente com `TRUST_PROXY` correto.
- A API é a única que fala com o banco e com o SMTP.
- O volume de uploads não é servido diretamente; todo download passa pela API.

## STRIDE

| Categoria | Ameaça | Controle | Risco residual |
|---|---|---|---|
| Spoofing | Credential stuffing, token forjado, e-mail trocado | bcrypt, JWT HS256 pinado, rate limit, senha atual + verificação no novo e-mail | AUD-007/008 |
| Tampering | Alterar ticket alheio, anexo ou papel | RBAC no servidor, isolamento por `createdById`, validação Zod, transações | — |
| Repudiation | Negar alteração de ticket | Activity log transacional; sem audit log administrativo global | AUD-014 |
| Information disclosure | IDOR, anexo público, logs com segredo | 404 para ticket alheio, download autenticado, Pino redaction, CSP `sandbox` | AUD-009 |
| Denial of service | Zod/coleções grandes, login/reset flooding, anexos grandes | Body 100 KB, limites de arquivo, rate limits, timeouts | AUD-008/015 |
| Elevation of privilege | Admin se rebaixar, último admin, MFA bypass | Proteção de autoadmin, advisory lock, MFA challenge, reset invalida tokens | AUD-007 |
| CSRF | Refresh/logout via cookie | `SameSite=Lax`, cookie restrito, token de acesso em memória; endpoints de escrita usam Bearer | Baixo |
| XSS | Título/comentário/anexo | React escapa, CSP da API, anexos forçados como download, SVG recusado | AUD-009 |
| Supply chain | Dependência comprometida | lockfile, npm audit, imagem multi-stage, runtime sem CLI Prisma | AUD-015 |

## Cenários priorizados

1. **Requester tenta ler ticket alheio:** `GET /tickets/:id` retorna 404; probe
   confirma. Anexos usam a mesma verificação.
2. **Atacante com token de reset antigo:** token é hash de 32 bytes, 30 min,
   single-use; reset/admin reset apagam tokens de e-mail pendentes.
3. **Dois admins se rebaixam ao mesmo tempo:** advisory lock serializa a checagem
   do último admin.
4. **Link scanner confirma troca de e-mail:** a página não confirma no GET; o
   token só é consumido no POST do botão.
5. **SMTP indisponível:** reset mantém resposta genérica; troca de e-mail falha
   com 422 e não deixa token pendente.

## Fora do modelo

SSO/passkeys, multi-tenancy, e-mail inbound, HA, backup/restore e compliance
formal. Esses itens exigem análise própria antes de serem prometidos.
