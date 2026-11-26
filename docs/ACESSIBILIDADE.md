# Acessibilidade

Meta: **WCAG 2.2 nível AA** nas telas principais. A auditoria combina verificação
automática (axe-core no navegador real) e checagens manuais de teclado/contraste.

## Resultado da auditoria automática

Ferramenta: **axe-core 4.x**, injetado no Chrome que roda o app em `localhost`.
Telas auditadas em 26/11/2026, com a API e o Vite em execução:

| Tela | Rota | Violações |
|---|---|---|
| Login | `/login` | 0 |
| Dashboard | `/dashboard` | 0 |
| Lista de tickets | `/tickets` | 0 |
| Detalhe do ticket | `/tickets/:id` | 0 |
| Novo ticket | `/tickets/new` | 0 |
| Página não encontrada | `/nope` | 0 |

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

1. Suba API (`:3001`) e web (`:5173`).
2. No console do navegador, carregue o axe:
   ```js
   const s = document.createElement("script");
   s.src = "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.3/axe.min.js";
   document.head.appendChild(s);
   ```
3. Rode `await axe.run()` e inspecione `violations`.

## Limitações conhecidas

- Não houve teste com leitor de tela real (NVDA/VoiceOver); a estrutura foi
  validada por árvore de acessibilidade e axe.
- Contraste foi medido no Chrome; fontes com renderização diferente podem
  variar marginalmente.
- O relatório cobre as telas listadas, não estados transitórios de erro.
