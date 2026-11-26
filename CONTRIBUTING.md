# Contributing

Obrigado pelo interesse. Este projeto tem regras explícitas de segurança e de
operação; mudanças pequenas e verificáveis são mais fáceis de aceitar.

## Antes de abrir uma mudança

- Leia [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e
  [`docs/MANUTENCAO.md`](docs/MANUTENCAO.md).
- Para vulnerabilidades, **não** abra issue pública; siga [`SECURITY.md`](SECURITY.md).
- Descreva o problema, o comportamento esperado e o impacto em autorização,
  tokens, e-mail, anexos ou banco, quando houver.

## Desenvolvimento

```bash
cd api && npm ci && npm test
cd ../web && npm ci && npm test
```

O gate completo (inclui Docker, E2E e axe) está em
[`docs/QUALITY-GATE.md`](docs/QUALITY-GATE.md). Use um banco/volume descartável;
não rode `down -v` em um ambiente com dados reais.

## Regras de código

- Mantenha a regra de dependência das camadas (`domain` → `application` →
  `http`/`infra`); veja `docs/MANUTENCAO.md`.
- Comentários explicam **por que**, não repetem o código.
- Mudança de comportamento exige teste feliz e teste de falha.
- Mudança em autenticação, ACL, upload, token ou e-mail exige teste negativo.
- Não inclua segredos, `.env`, dumps, anexos reais ou dados de clientes.
- Novas decisões de arquitetura entram como ADR numerado.

## Pull request

Inclua:

1. problema e decisão;
2. arquivos/rotas/tabelas afetados;
3. evidência de teste (comando e resultado);
4. impacto em segurança e migração;
5. documentação atualizada.

Commits e PRs devem ser pequenos o suficiente para revisão. O mantenedor pode
pedir uma prova adicional antes de aceitar alterações em autenticação ou dados.

## Licença

Ao contribuir, você concorda que a contribuição é licenciada sob Apache-2.0,
conforme [`LICENSE`](LICENSE).
