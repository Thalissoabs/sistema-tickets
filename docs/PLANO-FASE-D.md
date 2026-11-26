# Plano da Fase D — idioma, identidade, auditoria e documentação

- **Versão:** 1.0
- **Data:** 2026-11-26
- **Status:** Fases 0–6 concluídas; entrega sob pedido explícito de commit
- **Base:** `main` em `c5fa0a0` + Fase C (MFA/reset) não commitada
- **Regra:** nenhum commit sem pedido explícito do usuário

## 1. Contexto

O sistema já tem autenticação, MFA TOTP, reset de senha, tickets, comentários,
timeline, anexos, dashboard, branding, SMTP, Docker e testes. A próxima fase não
é “mais uma feature”: é tornar o produto **bilíngue, auditável, explicável e
mantenível**, sem perder a postura de segurança.

Este documento organiza o trabalho em fases com entregáveis e critérios de
aceite. A Fase 0 apenas inventariou e documentou o estado atual; não alterou
comportamento.

## 2. Estado baseline (2026-11-26)

| Item | Evidência |
|---|---|
| API | 105 testes em 16 arquivos |
| Web | 35 testes em 14 arquivos |
| E2E | 10 fluxos verdes (última execução) |
| axe | 17 telas do script, 0 violações; tabela acumulada de 21 (EN + PT-BR) |
| Docker | `api`, `db`, `mailpit`, `web` healthy após reset |
| Web audit | 0 vulnerabilidades de produção |
| API audit | 6 high aceitos/documentados (Zod, zod-to-openapi, Prisma e transitivos) |
| Nodemailer | 10.x; E2E de e-mail e reset verdes |
| Demo | 5 tickets, 3 usuários, sem MFA/reset/outbox pendente |
| Git | `HEAD c5fa0a0`; Fase C não commitada |

### Lacunas que motivam a Fase D

1. i18n centralizado, mas **somente inglês**; sem PT-BR, seletor ou tradução de
   e-mails/erros da API.
2. Seed usava senhas demo abaixo da política; agora a demo é explícita e a
   política forte vale para toda senha real.
3. Login é e-mail; não existe username. A troca autoatendimento foi implementada
   na Fase 2 (D3-A).
4. Não há auditoria administrativa persistente para usuários/branding/SMTP.
5. MFA não tem reset administrativo; perda de autenticador + recovery codes exige
   intervenção operacional.
6. Não há relatório consolidado por funcionalidade e controle de segurança.
7. O código tem testes e alguns JSDoc, mas não há política uniforme de comentários
   e manutenção.

## 3. Decisões abertas

Estas decisões bloqueiam as fases correspondentes. A recomendação está primeiro.

| # | Decisão | Opções | Bloqueia |
|---|---|---|---|
| D1 | Escopo do i18n | **A. UI + e-mails + códigos de erro da API — ✅ implementado**; B/C/D não escolhidos | Fase 1 concluída |
| D2 | Credenciais demo | **A. nomes Admin/Agent/Requester + senhas `admin12345` etc., com senha forte na troca — ✅ implementado**; B/C/D não escolhidos | Fase 2 concluída |
| D3 | Edição de login/e-mail | **A. autoalteração com senha + verificação no novo e-mail — ✅ implementado**; B/C não escolhidos | Fase 2 concluída |
| D4 | Relatório | **D. HTML — escolhido**; A/B/C não escolhidos | Fase 5 |

Premissas, salvo decisão contrária:

- idioma de produto: **PT-BR + EN**; se você quiser PT-PT, o dicionário muda;
- relatório em **PT-BR**, com nomes de código/API em inglês;
- nenhuma senha real ou segredo será impresso no relatório;
- nenhuma mudança de comportamento fora do escopo aprovado.

## 4. Escopo

### Dentro

- i18n de interface e, conforme D1, e-mails/erros da API;
- identidade demo e, conforme D3, edição de e-mail/login;
- auditoria interna de segurança com evidências e correções;
- registro de funcionalidades, matriz de autorização, modelo de ameaças e riscos;
- relatório técnico por volumes e matriz de rastreabilidade;
- comentários/JSDoc e guia de manutenção;
- validação final e reset do demo.

### Fora

- multi-tenancy, SSO/passkeys, portal público de cliente, inbound/bounce;
- integração com Active Directory/LDAP;
- HA/escala horizontal, Redis, storage externo de anexos;
- auditoria externa independente ou pentest contratado — pode ser recomendação;
- publicação no GitHub e deploy de produção;
- commit sem autorização explícita.

## 5. Fases

### Fase 0 — Baseline e inventário ✅

**Entregáveis concluídos:**

- [`FUNCIONALIDADES.md`](FUNCIONALIDADES.md) — 33 funcionalidades catalogadas;
- [`security/MATRIZ-AUTORIZACAO.md`](security/MATRIZ-AUTORIZACAO.md) — rotas,
  papéis, regras de serviço e lacunas;
- este plano;
- correção de documentação obsoleta em `ARCHITECTURE.md`.

**Aceite:** inventário rastreável, sem mudança de comportamento e sem commit.

### Fase 1 — i18n PT-BR + EN ✅

**Objetivo:** trocar idioma sem tocar na lógica de negócio.

**Status:** implementada e aprovada no gate de navegador em 2026-11-26.

Entregáveis (D1-A):

1. `web/src/i18n/en.ts`, `pt-BR.ts` e tipo comum de chaves.
2. `I18nProvider`/`useI18n`; seletor no login e no header; persistência em
   `localStorage`; detecção inicial; `?lang=`; atualização de `<html lang>`.
3. `Intl` para datas, tempo relativo e números no locale ativo.
4. Códigos de erro estáveis na API; o frontend traduz, os logs permanecem em
   inglês. Não traduzir conteúdo digitado por usuários.
5. E-mails transacionais localizados (reset e, se aprovado, notificações de
   ticket), com preferência de idioma do usuário ou `Accept-Language`.
6. Teste de paridade de chaves, ausência de strings fixas e E2E de troca.
7. axe nos dois idiomas; screenshots das telas principais em PT-BR.

**Critério de aceite:** 100% das chaves nos dois dicionários; troca persiste;
e-mails de reset saem no idioma correto; lint/typecheck/testes/E2E/axe verdes.

**Evidência:** 105 API, 35 web, 10 E2E, axe 17 (0 violações). Detalhes em
[`QUALITY-GATE.md`](QUALITY-GATE.md).

**Riscos:** 23 pontos de importação, 380 linhas de dicionário, mensagens de erro
acopladas ao texto e e-mails já renderizados no outbox. Mitigação: migração
mecânica + teste de paridade + revisão por tela.

### Fase 2 — Identidade e credenciais demo ✅

**Objetivo:** exemplos simples sem enfraquecer a política.

**Status:** implementada e aprovada no gate de navegador em 2026-11-26.

Entregáveis (D2-A, D3 conforme decisão):

- nomes exibidos `Admin`, `Agent`, `Requester`;
- senhas demo simples (`admin12345`, `agent12345`, `requester12345`) somente no
  seed, com bypass explicitamente comentado;
- política real forte: 12+ caracteres, maiúscula, minúscula, número e símbolo;
- atualização de README, DEMO, E2E, helpers e `.env.example`;
- D3-A implementado: autoalteração de e-mail com senha atual, token de
  verificação no novo endereço, aviso ao antigo, expiração, uso único e
  revogação de refresh sessions;
- opções B/C/D não foram escolhidas.

**Critério de aceite:** credenciais demo válidas e documentadas; login funciona;
senhas fracas não passam no fluxo normal; alteração de e-mail tem verificação e
não permite takeover; testes e E2E verdes.

**Não fazer:** aceitar `admin` literal em produção ou reduzir a política para
acomodar demonstração.

**Evidência:** API 105 (5 novos de troca de e-mail + CORS), web 35, E2E 10 (novo fluxo
com Mailpit), axe 17 (21 acumuladas), migração `add_email_change_tokens`.

**Limite declarado:** o token de acesso já emitido continua válido até expirar
(15 min); refresh tokens são revogados e a interface força novo login.

### Fase 3 — Auditoria de segurança ✅

**Objetivo:** verificar o sistema com evidência reproduzível.

**Status:** executada em 2026-11-26; achados em `docs/security/AUDITORIA-2026-11-26.md`.

#### Método

- **Revisão estática:** rotas, middlewares, serviços, schema, Docker, nginx,
  dependências, segredos e logs.
- **Testes adversariais:** requisições reais contra o stack, incluindo IDOR,
  replay de refresh, MFA, reset, upload, CSV, headers e rate limits.
- **Revisão operacional:** Docker não-root, volumes, health, backup/restore,
  Mailpit exposto, TLS/cookies e vazamento de PII em logs.
- **Dependências:** `npm audit --omit=dev`; justificar cada aceite.

#### Entregáveis

- `docs/security/AUDITORIA-<data>.md`: escopo, método, evidências, achados
  `AUD-001...`, severidade, impacto, causa, correção e reteste;
- `docs/security/REGISTRO-RISCOS.md`: riscos aceitos com justificativa e dono;
- `docs/security/MODELO-AMEACAS.md`: STRIDE, trust boundaries e ativos;
- testes adversariais versionados;
- correções de Critical/High; Medium com plano; Low/Info documentados.

#### Critério de aceite

Nenhum Critical/High aberto sem aceite formal; todos os achados com evidência e
reteste; `SECURITY.md` atualizado; auditoria identificada como **interna**, sem
alegar independência.

**Evidência:** 27/27 checks do probe, 105 API, 35 web, 10 E2E, axe 17; containers
API `node` e web `nginx` unprivileged; 6 advisories high da API formalmente
aceitos. Correções: CORS 500, tokens pendentes após reset, corrida do último
admin, web root e versão do nginx. O `security-probe.py` é versionado em
`scripts/`.

### Fase 4 — Manutenibilidade e comentários ✅

**Objetivo:** código compreensível, sem comentários redundantes.

**Status:** executada em 2026-11-26; mapa em `docs/MANUTENCAO.md`.

Entregáveis:

- JSDoc em funções exportadas de domínio, aplicação e segurança;
- comentários de **por que** e invariantes em MFA, reset, cookies, autorização,
  uploads e outbox;
- `docs/MANUTENCAO.md`: mapa de módulos, fluxos, convenções, erros, testes,
  runbooks e checklist de mudança;
- erros tipados/códigos estáveis, constantes no lugar de strings mágicas;
- revisão de limites `domain` / `application` / `http` / `infra`;
- nenhuma refatoração de comportamento sem teste.

**Critério de aceite:** lint/typecheck/testes verdes; comentários úteis e
localizados; nenhuma mudança funcional não intencional; auditoria reexecutada se
houver refatoração relevante.

**Evidência:** JSDoc nos módulos exportados de domínio/aplicação/segurança;
códigos de erro centralizados em `api/src/http/error-codes.ts`; comentários de
invariantes em cookies, ACL, uploads e outbox; `docs/MANUTENCAO.md`; gate
`browser` aprovado com 105 API, 35 web, 10 E2E e axe 17.

### Fase 5 — Relatório técnico completo ✅

**Objetivo:** explicar o sistema para decisão técnica, operação e entrevista.

**Status:** gerado em 2026-11-26 em `docs/relatorio-tecnico.html`.

Volumes:

| Volume | Conteúdo |
|---|---|
| 0 — Sumário executivo | Produto, arquitetura, postura de segurança, riscos e limites |
| 1 — Produto e funcionalidades | Personas, jornadas, catálogo F-001…, estados, SLA, dados |
| 2 — Arquitetura e segurança | Componentes, trust boundaries, authN/Z, MFA, reset, anexos, e-mail, rate limits, STRIDE, controles e por quês |
| 3 — Operação e qualidade | Deploy, secrets, backup/restore, health, logs, CI, testes, acessibilidade, performance |
| 4 — Manutenção e rastreabilidade | Feature → arquivos → endpoints → tabelas → controles → testes → ADR; runbooks; glossário |

Cada ficha de funcionalidade contém: finalidade, atores, fluxo, dados, endpoints,
controles, ameaças mitigadas, por que, riscos residuais, testes/evidências,
limitações, arquivos e ADR.

Anexos: matriz de autorização, ERD, referência de API, índice de evidências,
glossário e mapa de testes.

**Critério de aceite:** nenhuma funcionalidade sem ficha; nenhuma afirmação de
segurança sem evidência; links/diagramas válidos; HTML offline gerado e auditado
(axe desktop e mobile).

### Fase 6 — Validação final ✅

- API lint/typecheck/test;
- web lint/typecheck/test/build;
- E2E completo, incluindo idioma e reset;
- axe nos dois idiomas;
- auditoria de dependências;
- reset do demo;
- revisão do diff;
- **commit somente sob pedido explícito**.

**Evidência:** gate `bash scripts/verify-phase.sh all` aprovado; 105 API, 35 web,
10 E2E, 17 telas no axe e 0 violações no axe do relatório; `check-report.py`
aprovado; demo resetado; `git diff --check` limpo; nenhum commit.

## 6. Estrutura do relatório e rastreabilidade

O relatório não será um README gigante. Será um conjunto de documentos com:

- índice único;
- IDs `F-###` para funcionalidades e `AUD-###` para achados;
- matriz que liga funcionalidade → arquivo → endpoint → tabela → teste → ADR;
- diagramas Mermaid (contexto, containers, auth, dados, e-mail);
- evidência de comando/teste com data;
- riscos aceitos separados de falhas corrigidas;
- limitações explícitas, sem marketing.

Formato escolhido: **HTML navegável**, em PT-BR. No Windows, `Docs` e `docs`
são o mesmo diretório (case-insensitive); o relatório será gravado em
`docs/relatorio-tecnico.html` dentro da pasta existente.

## 7. Política de comentários e manutenção

- **JSDoc** em exports públicos: propósito, parâmetros, retorno, erros e
  invariantes de segurança.
- **Comentário de intenção**: explicar decisões não óbvias (por que um token é
  opaco, por que MFA é revogado, por que o reset não desativa MFA), não repetir o
  código.
- **Sem comentários óbvios** (`// incrementa i`) e sem blocos desatualizados.
- **Código autoexplicativo** por nomes e tipos; comentário é exceção.
- **Registro vivo**: atualizar `FUNCIONALIDADES.md` e a matriz de autorização na
  mesma mudança.
- **Definition of Done:** lint + typecheck + testes + build + evidência HTTP/E2E +
  documentação + sem segredo no diff.
- **Não refatorar por estética** sem teste e sem necessidade; preservar
  rastreabilidade.

## 8. Riscos e dependências

| Risco | Impacto | Mitigação |
|---|---|---|
| i18n parcial deixar strings em inglês | UX inconsistente | teste de paridade e varredura de strings |
| tradução de erros da API acoplar texto | manutenção frágil | códigos estáveis, mensagens no frontend |
| edição de e-mail abrir account takeover | alto | verificação no novo endereço + senha + revogação |
| auditoria encontrar High | atraso de escopo | corrigir antes do relatório; registrar aceite se inevitável |
| dependências API major | retrabalho | decisão separada; não misturar com i18n |
| CI nunca executado no GitHub | falso sentimento de cobertura | validar no Actions antes de publicar |
| perda de MFA sem reset admin | bloqueio operacional | documentar runbook; avaliar endpoint admin na Fase 2/3 |
| commit acidental | quebra da regra do usuário | não executar `git commit` até instrução explícita |

## 9. Próximo passo

1. A entrega está validada e o demo está limpo.
2. O relatório fica em `docs/relatorio-tecnico.html`; regenerar com
   `python scripts/build-report.py`.
3. O commit permanece bloqueado até pedido explícito do usuário.

**As Fases 1 e 2 foram validadas pelo gate de navegador.** A Fase 0 não alterou
comportamento e teve apenas o gate documental.
