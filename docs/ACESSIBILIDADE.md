# Acessibilidade

Meta: **WCAG 2.2 nível AA** nas telas principais. A auditoria combina verificação
automática (axe-core no navegador real) e checagens manuais de teclado/contraste.

## Resultado da auditoria automática

Ferramenta: **axe-core 4.10.3**, injetado no Chrome que roda o app. Telas
auditadas em 26/11/2026: login e admin contra o stack Docker, e as demais com a
API e o Vite em execução.

| Tela | Rota | Violações |
|---|---|---|
| Login | `/login` | 0 |
| Dashboard | `/dashboard` | 0 |
| Lista de tickets | `/tickets` | 0 |
| Detalhe do ticket (com anexos) | `/tickets/:id` | 0 |
| Novo ticket | `/tickets/new` | 0 |
| Página não encontrada | `/nope` | 0 |
| Usuários (admin) | `/admin/users` | 0 |
| Usuários (admin, 390 px) | `/admin/users` | 0 |
| Branding (admin) | `/admin/settings` | 0 |
| Branding (admin, 390 px) | `/admin/settings` | 0 |
| E-mail (admin) | `/admin/email` | 0 |
| E-mail (admin, 390 px) | `/admin/email` | 0 |

O script `web/scripts/axe-admin.mjs` cobre login, as três telas de admin, o
detalhe de um ticket com anexos e as telas de admin em 390 px
(`npm run audit:axe`), com login real como ADMIN.

Correções aplicadas a partir dos achados:

- contraste de texto pequeno: marca `ST` e referências de ticket passaram de
  `#0891b2` (3,68:1) para `#0e7490` (5,36:1);
- avatar pequeno com iniciais em `#0e7490` sobre `#e0f2fe`;
- nome acessível de links não pode divergir do texto visível: removidos
  `aria-label` redundantes da marca, das linhas de status e dos itens de atenção;
- login e 404 ganharam o landmark `<main>`.

## Verificações manuais

- **Skip link**: primeiro `Tab` foca “Skip to content” (posição 12×12), `Enter`
  leva a `#main` e o `Tab` seguinte já entra no conteúdo principal.
- **Foco visível**: `:focus-visible` com contorno sólido de 3 px.
- **Teclado**: navegação por links, selects, botões e formulário sem armadilhas
  de foco; o painel de ações usa `<label for>` em todos os campos.
- **Tabela no mobile**: abaixo de 640 px vira cartões com rótulos `data-label`;
  o `<thead>` fica apenas para leitores de tela (clipped, não `display:none`),
  e a tabela tem `<caption>` exclusivo para leitores.
- **Sem dependência de cor**: status e prioridade têm texto; as barras do
  dashboard têm contagem e percentual ao lado.
- **Movimento**: o spinner respeita `prefers-reduced-motion`.

## Como repetir

```bash
# stack Docker em :8080
cd web
npm run audit:axe
```

O script abre o login, autentica como ADMIN, percorre `/admin/users`,
`/admin/settings`, `/admin/email` e o detalhe de um ticket com anexos em
1280×900 e 390×844 e falha com exit 1 se houver violação. Para as seis telas
originais, o procedimento manual é carregar o axe no console e rodar
`await axe.run()`.

## Limitações conhecidas

- Não houve teste com leitor de tela real (NVDA/VoiceOver); a estrutura foi
  validada por árvore de acessibilidade e axe.
- Contraste foi medido no Chrome; fontes com renderização diferente podem
  variar marginalmente.
- O relatório cobre as telas listadas, não estados transitórios de erro.
