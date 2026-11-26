# Quality gate por fase

**Regra:** nenhuma fase é declarada concluída sem evidência do gate correspondente.
Testes de navegador são obrigatórios quando a fase altera UI, autenticação, API
consumida pela UI, mensagens ou fluxo de e-mail.

## Matriz de gates

| Tipo de fase | Gate mínimo | Navegador |
|---|---|---|
| Documentação pura (Fase 0) | links, marcadores de truncamento, revisão do diff; declarar que não houve mudança de comportamento | **Não aplicável** — documentar a exceção |
| UI / i18n / UX | API + web lint/typecheck/tests/build; E2E; axe desktop e mobile; inspeção visual | **Obrigatório** |
| Identidade / e-mail / reset | Tudo de UI + testes negativos de auth, troca de e-mail, token, MFA, revogação de sessão | **Obrigatório** |
| Auditoria de segurança | Suíte adversarial + regressão + evidência por achado | Quando houver fluxo de UI |
| Manutenibilidade sem comportamento | API + web completos; revisão de diff; nenhuma mudança funcional | Não obrigatório se não houver UI |
| Relatório HTML | links, HTML válido, axe da página de relatório, navegação real | **Obrigatório** |
| Fechamento final | gate completo + reset do demo + revisão do diff | **Obrigatório** |

## Comandos

```bash
bash scripts/verify-phase.sh docs     # documentação pura
bash scripts/verify-phase.sh code     # API + web
bash scripts/verify-phase.sh browser  # API + web + Playwright + axe
bash scripts/verify-phase.sh all      # igual a browser
```

O modo `browser` exige o stack Docker em `http://localhost:8080` e falha se a
stack não responder. O script **não** reseta o demo automaticamente: os testes
E2E criam usuários, tickets e anexos; o reset é uma ação deliberada.


## Evidência — distribuição P0

- **Data:** 2026-11-26
- **Escopo:** instalação reproduzível para Linux/Docker, WSL2 documentado,
  Compose parametrizado, HTTPS opcional e licença Apache-2.0.
- **Instalador demo:** `./install.sh --demo` executado de ponta a ponta; containers
  saudáveis, seed 5 tickets/3 usuários e smoke HTTP 200.
- **Instalador produção:** `./install.sh --production --http --non-interactive`
  executado; `create-admin` criou o ADMIN e o smoke passou.
- **Configuração:** `docker compose config` válido para base, produção e HTTPS;
  `bash -n install.sh` válido.
- **Gate de regressão:** `bash scripts/verify-phase.sh all` aprovado depois da
  mudança de Compose (API 105, web 35, E2E 10, axe 17, relatório 0).
- **Licença:** Apache-2.0.
- **Caddy:** `caddy validate` com `caddy:2.8-alpine` aprovado; a emissão de
  certificado depende de DNS/portas reais.

## Evidência — Fase 6

- **Data:** 2026-11-26
- **Escopo:** fechamento final, regressão e revisão do diff.
- **Gate:** `bash scripts/verify-phase.sh all` — **aprovado**.
- **API:** 105/105; **Web:** 35/35; **E2E:** 10/10; **axe:** 17 telas.
- **Relatório:** `python scripts/check-report.py` e `npm run audit:report` — 0 violações em desktop e mobile.
- **Dependências:** web 0; API 6 high aceitos/documentados.
- **Demo:** resetado para 5 tickets, 3 usuários, outbox 0, SMTP desligado.
- **Diff:** `git diff --check` sem erro; nenhum segredo nos arquivos rastreados; `HEAD` em `c5fa0a0`.
- **Commit:** não realizado, conforme a regra explícita do usuário.

## Evidência — Fase 5

- **Data:** 2026-11-26
- **Escopo:** relatório técnico consolidado em HTML estático/offline.
- **Artefato:** `docs/relatorio-tecnico.html` — 93.652 bytes, 33 fichas.
- **Checagem:** `python scripts/check-report.py` — 33 features, 33 ids, 15 links
  locais, 3 imagens; nenhum link/âncora quebrado.
- **Visual:** capa e tabela revisadas em 1440×1000; capa em 390×844; sem overflow
  horizontal em 1440, 390 e 320 px.
- **Gate:** `bash scripts/verify-phase.sh docs` aprovado.
- **Natureza:** relatório interno; não é pentest nem certificação.

## Evidência — Fase 4

- **Data:** 2026-11-26
- **Escopo:** manutenibilidade, JSDoc e comentários de invariantes.
- **Gate:** `bash scripts/verify-phase.sh browser` — **aprovado**.
- **API:** 105/105; **Web:** 35/35; **E2E:** 10/10; **axe:** 17 telas.
- **Documento:** `docs/MANUTENCAO.md` (mapa de módulos, invariantes, erros,
  runbooks e checklist).
- **Código:** códigos de erro em `api/src/http/error-codes.ts`; JSDoc nos
  exports de domínio/aplicação/segurança; comentários de ACL, cookies, uploads e
  outbox.
- **Sem mudança funcional intencional.**

## Evidência — Fase 3

- **Data:** 2026-11-26
- **Escopo:** auditoria interna de segurança, prova adversarial e hardening.
- **Probe:** `python scripts/security-probe.py` — **27/27** checks.
- **API:** 105/105; **Web:** 35/35; **E2E:** 10/10; **axe:** 17 telas.
- **Containers:** API UID `node`; web UID `nginx` (imagem unprivileged).
- **Correções:** CORS 500, tokens pendentes após reset, corrida do último admin,
  web root e versão do nginx.
- **Aceites formais:** `docs/security/REGISTRO-RISCOS.md` (6 advisories high da
  API + riscos residuais).
- **Limite:** auditoria interna; não substitui pentest independente nem teste de
  carga/backup.

## Evidência — Fase 2

- **Data:** 2026-11-26
- **Escopo:** credenciais demo simples, política de senha forte, troca de e-mail
  autoatendimento com verificação no novo endereço.
- **Gate:** `bash scripts/verify-phase.sh browser` — ver resultado mais recente
  registrado no topo deste arquivo.
- **API:** 105/105 testes (5 novos de troca de e-mail + política de senha).
- **Web:** 35/35 testes.
- **E2E:** 10/10, incluindo `email-change.e2e.ts` com Mailpit e login no novo
  endereço.
- **axe:** 17 telas no script, 0 violações; 21 na tabela acumulada.
- **Migration:** `20261126174035_add_email_change_tokens`.
- **Limite declarado:** access token existente sobrevive até 15 min; refresh,
  challenges e tokens de reset são revogados na confirmação.

## Evidência — Fase 1

- **Data:** 2026-11-26
- **Escopo:** i18n PT-BR/EN, erros da API por código, locale de e-mail.
- **Gate:** `bash scripts/verify-phase.sh browser` — **aprovado**.
- **API:** 99/99 testes.
- **Web:** 32/32 testes.
- **E2E:** 9/9 fluxos verdes (inclui troca de idioma persistente).
- **axe:** 16 telas no script (0 violações), EN + PT-BR; 20 na tabela acumulada.
- **Visual:** login e painel em PT-BR revisados em 1280×900.
- **Correção encontrada pelo gate:** o limite de reset (5/15 min) era fixo e o
  teste E2E repetido recebia 429. Os limites de MFA e reset passaram a ser
  configuráveis (`MFA_RATE_LIMIT_MAX`, `PASSWORD_RESET_RATE_LIMIT_MAX`), com os
  mesmos padrões seguros de produção; o compose de demonstração usa valores
  altos para não invalidar a suíte.
- **Limite conhecido:** a Fase 0 foi somente documentação; não houve teste de
  navegador próprio. O gate de navegador da Fase 1 cobre o app atual, mas não
  substitui uma execução retroativa independente da Fase 0.

## Evidência — Fase 0 (exceção documentada)

- **Data:** 2026-11-26
- **Escopo:** inventário, matriz de autorização, plano e correção de uma seção
  obsoleta de `ARCHITECTURE.md`.
- **Testes executados:** API 97/97 e web 30/30 como baseline; verificação de links.
- **Navegador:** **não executado**, porque não houve alteração de comportamento.
- **Risco aceito:** um problema visual pré-existente não seria detectado por esse
  gate; a primeira fase com UI repetiu os testes no estado atual.

## Regra de evidência

Cada execução deve registrar:

1. data e commit/working tree;
2. comandos executados;
3. contagens e saída final;
4. falhas encontradas e correções;
5. limitações do que **não** foi testado.

Sem isso, a fase permanece **em andamento**, mesmo que o código pareça pronto.
