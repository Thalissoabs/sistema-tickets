# SistemaTickets — Plano detalhado do projeto

**Versão:** 1.0 · 02/11/2026
**Objetivo:** construir um helpdesk real, usável por uma organização pequena, com qualidade de engenharia suficiente para ser apresentado como projeto profissional — e não um exercício de portfólio.

---

## 1. Por que este produto existe (e por que não é "projeto de currículo")

**Problema real:** organizações pequenas (sindicatos, associações, escritórios, clínicas, PMEs) controlam chamados por e-mail, WhatsApp e planilha. Isso gera: chamado perdido, prazo esquecido, ninguém sabe quem está cuidando, histórico inexistente.

**Proposta:** um helpdesk simples e honesto — abrir chamado, priorizar, atribuir, acompanhar prazo (SLA), conversar e auditar cada mudança. Sem chatbot, sem IA, sem promessa de "transformação digital".

**Uso real possível:** piloto com uma organização de 1 admin + 2 agentes + ~10 solicitantes. Se funcionar nesse tamanho, funciona como produto.

**Personas (guiam cada tela):**

| Persona | Papel | O que precisa |
|---|---|---|
| **Ana**, analista administrativa | Solicitante | Abrir chamado em 1 minuto, ver andamento, responder sem ligar |
| **Bruno**, técnico de suporte | Agente | Fila priorizada, prazo visível, histórico completo, menos clique |
| **Carla**, coordenadora de TI | Admin | Ver carga, cumprimento de SLA, quem está sobrecarregado, exportar relatório |

**O que "humanizado" significa concretamente aqui:**
- Microcopy em linguagem simples: "Não foi possível salvar. Verifique o campo Título (mínimo 3 caracteres)" — nunca "Unprocessable Entity".
- Estados vazios com próxima ação: "Nenhum chamado atribuído a você. Ver fila geral."
- Acessibilidade WCAG 2.2 AA: teclado, foco visível, contraste ≥ 4,5:1, labels reais, `prefers-reduced-motion`.
- Datas no fuso Europe/Dublin, com "há 2 horas" ao lado da data absoluta.
- Ações destrutivas com confirmação e explicação do efeito.
- Auditoria visível: o solicitante vê o que mudou e quando — transparência, não caixa-preta.

---

## 2. Stack — escolha, alternativas e trade-offs

| Camada | Escolha | Por quê | Alternativas consideradas | Trade-off aceito |
|---|---|---|---|---|
| **Runtime** | **Node.js 22 LTS** | LTS, ecossistema, mesma linguagem no front e back; exigido em vagas irlandesas | Deno, Bun | Menos "novo", mas maduro e previsível |
| **Linguagem** | **TypeScript strict** | Contratos entre camadas, refactor seguro, padrão de mercado | JavaScript puro | Mais verboso; ganho de segurança compensa |
| **Framework HTTP** | **Express 4** | Onipresente em vagas, sem mágica, fácil de auditar; camadas impedem virar espaguete | Fastify (mais rápido), NestJS (mais estrutura) | Performance menor que Fastify; simplicidade vence para este tamanho |
| **ORM** | **Prisma 6** | Schema declarativo, migrations versionadas, tipos gerados, DX forte | Drizzle (SQL-first), Kysely | Menos controle fino de SQL; migrations e tipos valem mais aqui |
| **Banco** | **PostgreSQL 16** | Relacional, ACID, índices, `GROUP BY`/window functions para métricas; padrão de mercado | MySQL, SQLite | Exige serviço rodando; SQLite não serve para concorrência real |
| **Frontend** | **React 19 + Vite** | SPA para painel autenticado; build rápido; React é o que mais aparece em vagas | Next.js (SSR), Vue, Svelte | Sem SSR/SEO (não é necessário para app interno) |
| **Estilo** | **CSS próprio com design tokens** | Zero dependência, demonstra fundamentos, controle total de acessibilidade | Tailwind, MUI, shadcn | Mais tempo de escrita; evita "cara de template" |
| **Validação** | **Zod** | Um schema valida HTTP e gera tipos; mensagens claras | Joi, Yup, class-validator | Leve overhead em runtime; padroniza entrada |
| **Auth** | **JWT de acesso (15 min, em memória) + refresh token rotativo em cookie `httpOnly`** | Access token não fica em `localStorage` (mitiga XSS); refresh revogável e auditável no banco | Sessão server-side pura; JWT em localStorage | Complexidade de refresh; segurança e revogação compensam |
| **Logs** | **pino + pino-http** | JSON estruturado, baixo custo, redaction de segredos, request-id | Winston, Morgan | Menos "plug-and-play"; performance melhor |
| **Testes** | **Vitest + Supertest + Playwright** | Pirâmide: domínio rápido (Vitest), API real (Supertest), fluxo de usuário (Playwright) | Jest, Cypress | Playwright exige browsers instalados |
| **Qualidade** | **ESLint 9 flat + Prettier + `tsc --noEmit`** | Portões objetivos no CI; revisão sem discussão de estilo | StandardJS, Biome | Configuração inicial maior |
| **CI** | **GitHub Actions** | Roda lint, tipos, testes e build a cada push; gratuito para repo público | GitLab CI, CircleCI | Dependência do GitHub |
| **Infra local** | **Docker Compose** (Postgres + API + web) | Ambiente reprodutível; "funciona na minha máquina" deixa de ser desculpa | Postgres instalado direto | Docker Desktop é pesado; instalação única |

**Princípio:** cada peça tem uma razão de ser e uma alternativa descartada com motivo. Nada de tecnologia por moda.

---

## 3. Arquitetura

```
┌──────────────────────────────┐
│  web (React + Vite)          │
│  features: auth, tickets,    │
│  dashboard, admin            │
└──────────────┬───────────────┘
               │ HTTPS / JSON (Bearer + cookie)
┌──────────────▼───────────────┐
│  api (Express)               │
│  http/        rotas, middlewares, erros
│  application/ casos de uso (regras de orquestração)
│  domain/      SLA, transições, permissões (puro)
│  infra/       Prisma, logger, config
└──────────────┬───────────────┘
               │ Prisma
┌──────────────▼───────────────┐
│  PostgreSQL 16               │
│  users, tickets, comments,   │
│  activity_log, refresh_tokens│
└──────────────────────────────┘
```

**Regra de dependência:** `http → application → domain`; `infra` implementa o que o domínio precisa. O domínio não importa Express nem Prisma — por isso é testável em milissegundos.

**Fluxo de uma requisição:**
`request-id` → log → CORS/helmet → rate limit → validação Zod → autenticação → autorização → caso de uso → repositório (Prisma) → resposta → log com status e duração. Erros caem no handler central e saem com `{ error: { code, message, details }, requestId }`.

---

## 4. Modelo de dados (resumo)

| Tabela | Campos principais | Regras |
|---|---|---|
| `users` | id, email (único), nome, hash da senha, papel, ativo | Papéis: ADMIN, AGENT, REQUESTER |
| `refresh_tokens` | hash, user_id, expira_em, revogado_em, user_agent, ip | Rotação a cada uso; revogação em logout |
| `tickets` | number (TK-0001), título, descrição, prioridade, status, categoria, due_at, resolved_at, closed_at, criado_por, atribuído_a | `number` sequencial; índices em status/prioridade/due_at |
| `comments` | ticket_id, autor_id, corpo, criado_em | Somente leitura após criar; sem edição silenciosa |
| `activity_log` | ticket_id, ator_id, ação, de, para, metadata, criado_em | Toda mutação gera registro; nunca é apagado |

**Máquina de estados:** `OPEN → IN_PROGRESS → RESOLVED → CLOSED`; `RESOLVED → IN_PROGRESS` (reabrir). `CLOSED` é terminal. Qualquer outro salto retorna **409** com a lista de transições permitidas.

**SLA (v1):** horas corridas por prioridade — URGENT 4h, HIGH 8h, MEDIUM 24h, LOW 72h. v2: horário comercial por fuso/país.

**Permissões:**

| Ação | REQUESTER | AGENT | ADMIN |
|---|---|---|---|
| Abrir chamado | ✅ | ✅ | ✅ |
| Ver os próprios chamados | ✅ | ✅ | ✅ |
| Ver todos os chamados | ❌ | ✅ | ✅ |
| Comentar | ✅ (nos seus) | ✅ | ✅ |
| Mudar status/atribuir | ❌ | ✅ | ✅ |
| Gerenciar usuários/categorias | ❌ | ❌ | ✅ |
| Ver relatórios/exportar | ❌ | ✅ | ✅ |

---

## 5. O que instalar (e por quê)

### 5.1 Já presente nesta máquina
| Ferramenta | Versão | Status |
|---|---|---|
| Node.js | 24.14 | ✅ (CI usará 22 LTS) |
| npm | 11.9 | ✅ |
| Git | 2.56 | ✅ |
| GitHub CLI | autenticado como `Thalissoabs` | ✅ |

### 5.2 Instalar agora

| Ferramenta | Como | Por que | Alternativa |
|---|---|---|---|
| **Docker Desktop** (WSL 2) | `winget install Docker.DockerDesktop` → reiniciar → abrir e habilitar WSL 2 | Sobe Postgres, API e web iguais em qualquer máquina; é o padrão de mercado | **PostgreSQL 16 portátil** em porta 5440 (sem admin, sem tocar no PrepCert) |
| **PostgreSQL 16** (se optar sem Docker) | `winget install PostgreSQL.PostgreSQL.16` ou cluster isolado com `initdb` | Banco real para migrations e testes de integração | Docker |
| **Playwright browsers** | `npx playwright install --with-deps` (dentro de `web/`) | E2E de verdade (login → abrir → resolver) | Cypress |
| **DBeaver Community** (opcional) | `winget install dbeaver.dbeaver` | Inspecionar tabelas sem escrever SQL no terminal | TablePlus, pgAdmin |
| **VS Code extensions** | ESLint, Prettier, Prisma, Vitest, Playwright, Docker, Error Lens, GitLens | Feedback imediato; menos erro bobo | — |

### 5.3 Comandos de instalação (PowerShell)

```powershell
winget install Docker.DockerDesktop
# reinicie a máquina e abra o Docker Desktop uma vez

winget install dbeaver.dbeaver        # opcional
```

Depois, no projeto:

```bash
docker compose up -d db
cd api
cp .env.example .env
npm install
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

---

## 6. Roadmap — 8 sessões com critério de aceite

| Sessão | Entrega | Critério de aceite (prova) |
|---|---|---|
| **1 ✅** | Fundação: config, logger, erros, Prisma, domínio, health | lint + typecheck + 12 testes + `/health` 200 + 404 com requestId |
| **2** | Auth: register/login/refresh/logout/me, RBAC, cookies | Testes de integração: login inválido 401, refresh rotaciona, logout revoga |
| **3** | Tickets: CRUD, transições, paginação/filtros/ordenação | 20+ testes de integração; transição inválida → 409; paginação estável |
| **4** | Comentários, audit log, estatísticas, OpenAPI | Toda mutação gera atividade; `/docs` lista os endpoints |
| **5** | Frontend: login, lista, detalhe, criação, comentários | Fluxo completo no navegador; estados de erro/vazio |
| **6** | Dashboard, acessibilidade, polimento visual | Lighthouse a11y ≥ 95; navegação só por teclado |
| **7** | Dockerfiles, CI completo, E2E, seed demo, screenshots | `docker compose up` sobe tudo; CI verde; E2E passa |
| **8** | README, ARCHITECTURE, ADRs, revisão final | Repo apresentável; zero segredo; histórico limpo |

**Definition of Done (vale para toda sessão):**
`npm run lint` · `npm run typecheck` · `npm test` verdes · sem `console.log` · erro tratado com código · documentação da decisão registrada.

---

## 7. Qualidade — como vamos provar que é profissional

- **Pirâmide de testes:** ~60% unitários (domínio), ~30% integração (Supertest + Postgres real), ~10% E2E (Playwright).
- **CI obrigatório:** lint → typecheck → unit → integração (serviço Postgres do GitHub Actions) → build.
- **Segurança:** helmet, CORS allowlist, rate limit, senha com bcrypt (custo 12), política mínima, tokens com expiração curta, refresh rotativo, logs sem segredos.
- **Observabilidade:** request-id em toda resposta; log estruturado com método, rota, status, duração.
- **Acessibilidade:** WCAG 2.2 AA; foco visível; contraste; labels; `aria-live` para mensagens.
- **Documentação:** README (5 min para rodar), ARCHITECTURE.md, ADRs curtos para decisões (auth, Prisma, CSS próprio), OpenAPI.

---

## 8. Escopo — o que NÃO vamos fazer (para não virar brinquedo nem monstro)

- ❌ Multi-tenant/SaaS com billing
- ❌ App mobile nativo
- ❌ IA/chatbot de triagem
- ❌ Microserviços, Kafka, Kubernetes
- ❌ Integração com e-mail real na v1 (fica como v2, com fila)
- ❌ Anexos na v1 (v2, com storage local/S3)

**v2 (depois do portfólio):** e-mail de notificação, anexos, horário comercial no SLA, exportação CSV/PDF, i18n PT/EN.

---

## 9. Riscos e mitigação

| Risco | Probabilidade | Mitigação |
|---|---|---|
| Escopo crescer e nada terminar | Alta | DoD por sessão; cortar feature, não qualidade |
| Falta de banco para testar | Alta | Docker Desktop ou cluster isolado na 5440 (decidir na sessão 3) |
| Frontend virar "template" | Média | Design tokens próprios + revisão de acessibilidade |
| Tempo (trabalho/curso) | Alta | Sessões de 2–3h; cada uma entrega algo demonstrável |
| Excesso de engenharia | Média | Não-goals acima; code review a cada sessão |

---

## 10. Minha opinião honesta

Vale a pena **se o objetivo for aprender e mostrar engenharia de verdade** — e o escopo for respeitado. Um helpdesk pequeno, bem feito, com auditoria, SLA e testes, é mais convincente que três projetos superficiais. O risco é o oposto: querer colocar IA, e-mail, anexos e multi-tenant na v1 e não terminar.

**Recomendação:** seguir as 8 sessões, com Docker Desktop (ou Postgres isolado) e uma regra dura — **nenhuma feature nova antes de a sessão anterior estar verde no CI**.
