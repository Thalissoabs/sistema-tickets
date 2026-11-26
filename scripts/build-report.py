#!/usr/bin/env python3
"""Build the static HTML technical report in Docs/ from the repository docs.

The report is intentionally self-contained: CSS, SVG and a small search script
are embedded, so it opens from a USB stick or an offline folder. The feature
catalog is parsed from docs/FUNCIONALIDADES.md to avoid hand-copying rows.
"""
from __future__ import annotations

import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
OUT = ROOT / "docs" / "relatorio-tecnico.html"
OUT.parent.mkdir(parents=True, exist_ok=True)

FEATURES_SOURCE = DOCS / "FUNCIONALIDADES.md"


def inline(value: str) -> str:
    value = html.escape(value.strip())
    value = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", value)
    value = re.sub(r"`(.+?)`", r"<code>\1</code>", value)
    return value


def badge(status: str) -> str:
    plain = re.sub(r"<[^>]+>", "", status).lower()
    if plain.startswith("implementado"):
        return f'<span class="badge badge--ok">{status}</span>'
    if "parcial" in plain:
        return f'<span class="badge badge--warn">{status}</span>'
    if "fora" in plain:
        return f'<span class="badge badge--muted">{status}</span>'
    return f'<span class="badge badge--info">{status}</span>'


def parse_features() -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for line in FEATURES_SOURCE.read_text(encoding="utf-8").splitlines():
        if not line.startswith("| F-"):
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if len(cells) < 7:
            continue
        rows.append(
            {
                "id": cells[0],
                "name": cells[1],
                "actors": cells[2],
                "surface": cells[3],
                "controls": cells[4],
                "evidence": cells[5],
                "status": cells[6],
            }
        )
    return rows


FEATURES = parse_features()
FEATURE_ROWS = "\n".join(
    f"""<tr class="feature-row" data-search="{html.escape(' '.join(row.values()).lower(), quote=True)}">
      <td data-label="ID"><code>{inline(row['id'])}</code></td>
      <td data-label="Funcionalidade"><strong>{inline(row['name'])}</strong></td>
      <td data-label="Atores">{inline(row['actors'])}</td>
      <td data-label="Superfície">{inline(row['surface'])}</td>
      <td data-label="Controles">{inline(row['controls'])}</td>
      <td data-label="Evidência">{inline(row['evidence'])}</td>
      <td data-label="Estado">{badge(inline(row['status']))}</td>
    </tr>"""
    for row in FEATURES
)

CSS = r"""
:root {
  --navy: #050e1f;
  --navy-2: #0b1830;
  --navy-3: #12233f;
  --ink: #14243c;
  --muted: #5d6d82;
  --line: #dce4ee;
  --paper: #f6f9fc;
  --white: #ffffff;
  --cyan: #06b6d4;
  --cyan-ink: #06758a;
  --blue: #3b82f6;
  --purple: #8b5cf6;
  --amber: #f59e0b;
  --green: #10b981;
  --red: #ef4444;
  --radius: 16px;
  --shadow: 0 16px 40px rgba(5, 14, 31, .09);
  --mono: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --sans: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: var(--sans);
  font-size: 15px;
  line-height: 1.65;
}
a { color: #087ea4; text-decoration-thickness: 1px; text-underline-offset: 3px; }
a:hover { color: var(--purple); }
code {
  font-family: var(--mono); font-size: .84em; background: #eaf0f7;
  border: 1px solid #d7e1ed; border-radius: 5px; padding: .1em .38em;
  overflow-wrap: anywhere;
}
pre {
  margin: 0; padding: 18px 20px; overflow: auto; border-radius: 12px;
  background: #071326; color: #dce9f8; border: 1px solid #1b3557;
  font: .84rem/1.65 var(--mono);
}
pre code { background: none; border: 0; padding: 0; color: inherit; }
h1, h2, h3, h4 { line-height: 1.15; letter-spacing: -.025em; color: var(--navy); }
h2 { font-size: clamp(1.75rem, 3vw, 2.5rem); margin: 0 0 12px; }
h3 { font-size: 1.25rem; margin: 32px 0 12px; }
h4 { font-size: 1rem; margin: 22px 0 8px; }
p { margin: 0 0 14px; }
ul, ol { margin: 0 0 16px; padding-left: 22px; }
li { margin: 5px 0; }
hr { border: 0; border-top: 1px solid var(--line); margin: 30px 0; }
.shell { display: grid; grid-template-columns: 258px minmax(0, 1fr); min-height: 100vh; }
.sidebar {
  position: sticky; top: 0; height: 100vh; overflow: auto;
  background: var(--navy); color: #d8e5f4; padding: 26px 20px 28px;
  border-right: 1px solid #1c3557;
}
.brand { display: flex; gap: 10px; align-items: center; margin-bottom: 24px; }
.logo {
  width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center;
  background: linear-gradient(135deg, var(--cyan), var(--blue));
  color: var(--navy); font-weight: 900; font-size: .85rem;
}
.brand strong { color: #fff; font-size: .98rem; display: block; }
.brand small { color: #88a3c1; font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; }
.side-label { color: #9ab5ce; font-size: .66rem; letter-spacing: .14em; text-transform: uppercase; margin: 20px 0 7px; font-weight: 700; }
.sidebar nav a {
  display: block; color: #b9cee4; text-decoration: none; padding: 6px 9px;
  border-radius: 7px; font-size: .82rem; border-left: 2px solid transparent;
}
.sidebar nav a:hover, .sidebar nav a.active {
  color: #fff; background: #102746; border-left-color: var(--cyan);
}
.sidebar footer { margin-top: 26px; padding-top: 15px; border-top: 1px solid #1c3557; color: #9ab5ce; font-size: .68rem; line-height: 1.5; }
main { min-width: 0; }
.cover {
  position: relative; overflow: hidden; color: #eef7ff;
  background:
    radial-gradient(circle at 78% 12%, rgba(6, 182, 212, .22), transparent 30%),
    radial-gradient(circle at 92% 68%, rgba(139, 92, 246, .18), transparent 34%),
    linear-gradient(135deg, #050e1f 0%, #0a1b34 62%, #112849 100%);
  padding: clamp(42px, 7vw, 84px) clamp(24px, 7vw, 90px) 48px;
}
.cover:after {
  content: ""; position: absolute; right: -80px; bottom: -140px; width: 430px;
  height: 430px; border: 1px solid rgba(6, 182, 212, .22); border-radius: 50%;
  box-shadow: 0 0 0 36px rgba(6, 182, 212, .035), 0 0 0 74px rgba(6, 182, 212, .025);
}
.cover-inner { position: relative; z-index: 1; max-width: 1040px; }
.eyebrow { color: var(--cyan); font-size: .72rem; letter-spacing: .18em; text-transform: uppercase; font-weight: 800; margin-bottom: 20px; }
.cover h1 { color: #fff; font-size: clamp(2.5rem, 6vw, 5.1rem); margin: 0 0 18px; max-width: 850px; }
.cover h1 span { color: var(--cyan); }
.cover .lead { color: #b9cce0; font-size: clamp(1rem, 1.6vw, 1.25rem); max-width: 720px; margin: 0 0 30px; }
.cover-meta { display: flex; flex-wrap: wrap; gap: 9px 18px; color: #9cb4ca; font-size: .78rem; }
.cover-meta strong { color: #e8f4ff; font-weight: 600; }
.cover-meta code { color: #d8f7fd; background: #16344f; border-color: #315a7a; }
.cover-stats {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 11px;
  margin-top: 38px; max-width: 860px;
}
.stat { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 15px 16px; }
.stat strong { display: block; color: var(--navy); font-size: 1.45rem; letter-spacing: -.03em; }
.stat span { color: var(--muted); font-size: .71rem; }
.cover .stat { background: rgba(255,255,255,.055); border-color: rgba(160,205,235,.18); }
.cover .stat strong { color: #fff; }
.cover .stat span { color: #b8cce0; }
.content { max-width: 1180px; padding: clamp(26px, 4vw, 60px) clamp(20px, 5vw, 68px) 90px; }
.volume { margin: 0 0 50px; scroll-margin-top: 20px; }
.volume-head { display: flex; gap: 14px; align-items: flex-start; border-bottom: 1px solid var(--line); padding-bottom: 13px; margin-bottom: 22px; }
.volume-num { min-width: 42px; height: 42px; display: grid; place-items: center; border-radius: 11px; background: var(--navy); color: var(--cyan); font: 800 .92rem var(--mono); }
.volume-head h2 { margin: 0; }
.volume-head p { margin: 3px 0 0; color: var(--muted); font-size: .86rem; }
.grid-2, .grid-3, .grid-4 { display: grid; gap: 14px; }
.grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.card { background: var(--white); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; box-shadow: 0 5px 18px rgba(5, 14, 31, .035); }
.card h4 { margin-top: 0; }
.card p:last-child, .card ul:last-child { margin-bottom: 0; }
.card--accent { border-top: 3px solid var(--cyan); }
.card--warn { border-top: 3px solid var(--amber); background: #fffdf7; }
.card--dark { background: var(--navy-2); border-color: #1b3557; color: #c9d9e9; }
.card--dark h4 { color: #fff; }
.callout { border-radius: 12px; padding: 15px 18px; margin: 18px 0; border: 1px solid #bfe9f0; background: #effbfd; }
.callout strong { color: #075e70; }
.callout a { color: #075e70; }
.callout--dark a { color: #7dd3fc; }
.callout--warn { border-color: #f6dfb2; background: #fffaf0; }
.callout--warn strong { color: #925b08; }
.callout--dark { border-color: #203c60; background: #0a1a31; color: #c6d8e9; }
.callout--dark strong { color: #fff; }
.badge { display: inline-block; border-radius: 999px; padding: 2px 8px; font-size: .7rem; font-weight: 700; line-height: 1.5; white-space: normal; }
.badge--ok { color: #087a5b; background: #d9f7ed; border: 1px solid #a6e8d2; }
.badge--warn { color: #8a5a09; background: #fff1cf; border: 1px solid #f3d58f; }
.badge--info { color: #1b5fa8; background: #e4f1ff; border: 1px solid #b6d7fb; }
.badge--muted { color: #5d6d82; background: #edf2f8; border: 1px solid #d6e0ec; }
.pill-row { display: flex; flex-wrap: wrap; gap: 7px; margin: 12px 0 0; }
.pill { display: inline-block; border: 1px solid #cbdbea; background: #f4f8fc; color: #46627f; border-radius: 999px; padding: 3px 9px; font-size: .72rem; }
.kicker { color: var(--cyan-ink); font-size: .7rem; font-weight: 800; letter-spacing: .15em; text-transform: uppercase; margin-bottom: 6px; }
.muted { color: var(--muted); }
.small { font-size: .8rem; }
.nowrap { white-space: nowrap; }
.mono { font-family: var(--mono); font-size: .82em; }
.table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 13px; background: var(--white); margin: 16px 0 22px; }
.table-wrap:focus-visible { outline: 3px solid var(--cyan-ink); outline-offset: 3px; }
table { width: 100%; border-collapse: collapse; min-width: 700px; }
th, td { text-align: left; vertical-align: top; padding: 10px 12px; border-bottom: 1px solid #e8eef6; font-size: .79rem; }
th { background: #eef4fa; color: #334f6d; font-size: .69rem; text-transform: uppercase; letter-spacing: .07em; white-space: nowrap; }
tbody tr:last-child td { border-bottom: 0; }
tbody tr:hover { background: #f8fbfe; }
.feature-table { min-width: 900px; table-layout: fixed; }
.feature-table th:nth-child(1), .feature-table td:nth-child(1) { width: 8%; white-space: nowrap; }
.feature-table th:nth-child(2), .feature-table td:nth-child(2) { width: 15%; }
.feature-table th:nth-child(3), .feature-table td:nth-child(3) { width: 9%; }
.feature-table th:nth-child(4), .feature-table td:nth-child(4) { width: 16%; }
.feature-table th:nth-child(5), .feature-table td:nth-child(5) { width: 28%; }
.feature-table th:nth-child(6), .feature-table td:nth-child(6) { width: 15%; }
.feature-table th:nth-child(7), .feature-table td:nth-child(7) { width: 9%; }



.feature-tools { display: flex; gap: 10px; align-items: center; margin: 10px 0 0; }
.feature-tools input {
  width: min(360px, 100%); border: 1px solid #c8d8e7; border-radius: 9px;
  padding: 9px 11px; font: inherit; color: var(--ink); background: #fff;
}
.feature-tools span { color: var(--muted); font-size: .78rem; }
.diagram { background: var(--white); border: 1px solid var(--line); border-radius: var(--radius); padding: 17px; margin: 16px 0 20px; }
.diagram svg { display: block; width: 100%; height: auto; }
.diagram figcaption, figure figcaption { color: var(--muted); font-size: .76rem; margin-top: 8px; }
figure { margin: 16px 0; }
figure img { display: block; width: 100%; border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow); }
.shots { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
.flow { display: grid; gap: 10px; }
.flow-step { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 11px; align-items: start; }
.flow-num { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: #e5f8fb; color: #087f94; font-weight: 800; font-size: .78rem; }
.flow-step h4 { margin: 2px 0 3px; }
.flow-step p { margin: 0; color: var(--muted); font-size: .84rem; }
.split { display: grid; grid-template-columns: 1.05fr .95fr; gap: 16px; align-items: start; }
.checklist { list-style: none; padding: 0; }
.checklist li { padding-left: 25px; position: relative; }
.checklist li:before { content: "✓"; position: absolute; left: 0; color: var(--green); font-weight: 900; }
.checklist li.no:before { content: "—"; color: var(--muted); }
pre + .callout { margin-top: 14px; }
.footer { margin-top: 50px; padding-top: 18px; border-top: 1px solid var(--line); color: var(--muted); font-size: .75rem; }
.footer strong { color: var(--ink); }
.mobile-toc { display: none; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
@media (max-width: 980px) {
  .shell { display: block; }
  .sidebar { position: relative; height: auto; padding: 16px 18px; }
  .sidebar .desktop-nav { display: none; }
  .sidebar footer { display: none; }
  .mobile-toc { display: block; margin: 8px 0 4px; border: 1px solid #274463; border-radius: 9px; background: #081a31; }
  .mobile-toc summary { color: #d8e8f7; cursor: pointer; padding: 9px 12px; font-size: .82rem; font-weight: 700; }
  .mobile-toc nav { display: grid; gap: 2px; padding: 0 8px 9px; }
  .mobile-toc nav a { padding: 6px 8px; border-radius: 6px; }
  .side-label { display: none; }
  .brand { margin-bottom: 13px; }
  .cover-stats { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .grid-4 { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@media (max-width: 700px) {
  .grid-2, .grid-3, .grid-4, .split, .shots { grid-template-columns: 1fr; }
  .cover { padding: 40px 21px 34px; }
  .content { padding: 26px 18px 60px; }
  .feature-table { min-width: 0; }
  .feature-table thead { display: none; }
  .feature-table, .feature-table tbody, .feature-table tr, .feature-table td { display: block; width: 100%; }
  .feature-table tr { border-bottom: 1px solid var(--line); padding: 10px 0; }
  .feature-table td { border: 0; padding: 6px 12px; }
  .feature-table td:before { content: attr(data-label); display: block; color: var(--muted); font-size: .66rem; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; margin-bottom: 2px; }
  .feature-table td:first-child { padding-top: 12px; }
  .feature-table td:last-child { padding-bottom: 12px; }
  .feature-tools { align-items: stretch; flex-direction: column; }
  .feature-tools input { width: 100%; }
  .cover-meta { display: block; }
  .cover-meta span { display: block; margin-bottom: 4px; }
  .eyebrow { font-size: .62rem; letter-spacing: .1em; }
  .nowrap { white-space: nowrap; }
}
@media print {
  .sidebar, .feature-tools { display: none; }
  .shell { display: block; }
  body { background: #fff; font-size: 10pt; }
  .cover { padding: 28px 30px; }
  .content { max-width: none; padding: 24px 30px; }
  .card, .table-wrap, figure img { box-shadow: none; break-inside: avoid; }
  h2, h3 { break-after: avoid; }
  a { color: inherit; text-decoration: none; }
  .volume { break-before: page; }
  .cover { break-after: page; }
}
"""


def section_volume(number: str, title: str, lead: str, body: str) -> str:
    return f"""
    <section class="volume" id="volume-{number}">
      <div class="volume-head">
        <div class="volume-num">{number}</div>
        <div><h2>{title}</h2><p>{lead}</p></div>
      </div>
      {body}
    </section>"""


EXECUTIVE = """
<div class="grid-3">
  <article class="card card--accent">
    <div class="kicker">Produto</div>
    <h4>Helpdesk completo para uma equipe pequena</h4>
    <p>Chamados com SLA, comentários, anexos, dashboard, branding, e-mail, MFA e troca de e-mail verificada. Uma instalação atende uma organização.</p>
  </article>
  <article class="card card--accent">
    <div class="kicker">Arquitetura</div>
    <h4>Monólito modular, sem serviços prematuros</h4>
    <p>React + Express + PostgreSQL + nginx. Domínio puro, aplicação transacional, HTTP fino e infraestrutura isolada. O desenho favorece operação simples e auditoria.</p>
  </article>
  <article class="card card--accent">
    <div class="kicker">Confiança</div>
    <h4>Evidência antes de afirmação</h4>
    <p>105 testes de API, 35 de UI, 10 fluxos E2E, 17 telas no axe e 27 checagens adversariais. A auditoria é interna e não substitui um pentest independente.</p>
  </article>
</div>
<div class="callout">
  <strong>Leitura executiva.</strong> O sistema já cobre o ciclo operacional de um helpdesk pequeno e tem controles de sessão, MFA, reset, ACL e e-mail acima do comum em projetos desse porte. As principais limitações são deliberadas: single-tenant, rate limit em memória, sem audit log administrativo consultável e dependências da API com advisories altos aceitos e documentados.
</div>
<div class="grid-2">
  <div>
    <h3>O que está pronto</h3>
    <ul class="checklist">
      <li>Login, refresh rotativo, logout e RBAC com papel lido do banco.</li>
      <li>MFA TOTP com oito recovery codes e revogação de sessões.</li>
      <li>Reset de senha e troca de e-mail com token de uso único.</li>
      <li>Tickets, SLA, comentários, timeline, anexos e CSV.</li>
      <li>Dashboard, administração de usuários, branding e SMTP.</li>
      <li>PT-BR/EN em UI, e-mails e erros por código.</li>
    </ul>
  </div>
  <div>
    <h3>O que não é prometido</h3>
    <ul class="checklist">
      <li class="no">Multi-tenancy, SSO/passkeys ou portal público de cliente.</li>
      <li class="no">Antivírus/varredura de anexos ou storage de objetos externo.</li>
      <li class="no">Auditoria administrativa global em banco.</li>
      <li class="no">Alta disponibilidade, escala horizontal ou fila compartilhada.</li>
      <li class="no">Conformidade formal ISO/SOC/LGPD por este relatório.</li>
      <li class="no">Cobertura de testes medida por threshold.</li>
    </ul>
  </div>
</div>
"""

ARCH_DIAGRAM = """
<figure class="diagram">
<svg viewBox="0 0 920 410" role="img" aria-labelledby="arch-title arch-desc">
  <title id="arch-title">Arquitetura em tempo de execução</title>
  <desc id="arch-desc">Navegador acessa nginx; nginx entrega a SPA e encaminha /api para a API Express; a API usa PostgreSQL, volume de uploads e SMTP/outbox.</desc>
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M0 0 L10 5 L0 10 z" fill="#5f7894"/>
    </marker>
    <linearGradient id="api-grad" x1="0" x2="1">
      <stop offset="0" stop-color="#0b1830"/><stop offset="1" stop-color="#122b4d"/>
    </linearGradient>
  </defs>
  <rect x="18" y="126" width="160" height="96" rx="13" fill="#eaf8fb" stroke="#8ed8e4"/>
  <text x="98" y="160" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700" fill="#0b3c4c">Browser</text>
  <text x="98" y="182" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="11" fill="#46627f">React SPA</text>
  <text x="98" y="199" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#5d6d82">access token em memória</text>
  <rect x="235" y="110" width="180" height="128" rx="13" fill="#f1edff" stroke="#c9baf7"/>
  <text x="325" y="145" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="700" fill="#432d79">nginx</text>
  <text x="325" y="168" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="11" fill="#5e4d8a">SPA estática</text>
  <text x="325" y="185" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="11" fill="#5e4d8a">proxy /api/</text>
  <text x="325" y="202" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#5d6d82">non-root</text>
  <rect x="472" y="75" width="208" height="198" rx="15" fill="url(#api-grad)" stroke="#244b73"/>
  <text x="576" y="108" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="15" font-weight="700" fill="#fff">Express API</text>
  <text x="576" y="130" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#a9c4de">auth · MFA · tickets · admin</text>
  <rect x="494" y="148" width="164" height="28" rx="6" fill="#16385b" stroke="#2d5b87"/>
  <text x="576" y="166" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#cde8f4">validação + autorização</text>
  <rect x="494" y="183" width="164" height="28" rx="6" fill="#16385b" stroke="#2d5b87"/>
  <text x="576" y="201" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#cde8f4">transações de aplicação</text>
  <rect x="494" y="218" width="164" height="28" rx="6" fill="#16385b" stroke="#2d5b87"/>
  <text x="576" y="236" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#cde8f4">erros por código</text>
  <rect x="750" y="84" width="150" height="82" rx="12" fill="#ecfdf5" stroke="#a7e4c8"/>
  <text x="825" y="113" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="#087a5b">PostgreSQL</text>
  <text x="825" y="134" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#3e6b5d">Prisma · migrations</text>
  <rect x="750" y="184" width="150" height="74" rx="12" fill="#fffaf0" stroke="#f0d28e"/>
  <text x="825" y="210" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="#8a5a09">SMTP / outbox</text>
  <text x="825" y="231" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#7d6a3e">retry persistente</text>
  <rect x="750" y="276" width="150" height="74" rx="12" fill="#eff6ff" stroke="#b8d4f7"/>
  <text x="825" y="302" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="700" fill="#1b5fa8">uploads</text>
  <text x="825" y="323" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="10" fill="#4d6d91">volume privado</text>
  <line x1="178" y1="174" x2="228" y2="174" stroke="#5f7894" stroke-width="1.5" marker-end="url(#arrow)"/>
  <text x="202" y="162" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="9" fill="#5d6d82">HTTPS</text>
  <line x1="415" y1="150" x2="465" y2="150" stroke="#5f7894" stroke-width="1.5" marker-end="url(#arrow)"/>
  <text x="440" y="138" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="9" fill="#5d6d82">/api/</text>
  <line x1="680" y1="125" x2="743" y2="125" stroke="#5f7894" stroke-width="1.5" marker-end="url(#arrow)"/>
  <line x1="680" y1="220" x2="743" y2="220" stroke="#5f7894" stroke-width="1.5" marker-end="url(#arrow)"/>
  <line x1="680" y1="300" x2="743" y2="300" stroke="#5f7894" stroke-width="1.5" marker-end="url(#arrow)"/>
  <text x="711" y="113" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="9" fill="#5d6d82">SQL</text>
  <text x="711" y="208" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="9" fill="#5d6d82">envio</text>
  <text x="711" y="288" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="9" fill="#5d6d82">arquivos</text>
</svg>
<figcaption>Topologia lógica. Em produção, TLS fica no edge ou no proxy; PostgreSQL, SMTP e uploads nunca são públicos.</figcaption>
</figure>
"""

FEATURE_SECTION = f"""
<p>O catálogo abaixo usa os IDs estáveis de <code>docs/FUNCIONALIDADES.md</code>. Cada linha é uma ficha resumida: atores, superfície, controles, evidência e estado. Use a busca para filtrar sem perder a rastreabilidade.</p>
<div class="feature-tools">
  <label class="sr-only" for="feature-search">Filtrar funcionalidades</label>
  <input id="feature-search" type="search" placeholder="Filtrar por ID, ator, endpoint ou controle…" autocomplete="off">
  <span id="feature-count">{len(FEATURES)} funcionalidades</span>
</div>
<div class="table-wrap">
<table class="feature-table">
  <thead><tr><th>ID</th><th>Funcionalidade</th><th>Atores</th><th>Superfície</th><th>Controles</th><th>Evidência</th><th>Estado</th></tr></thead>
  <tbody id="feature-body">
    {FEATURE_ROWS}
  </tbody>
</table>
</div>
<div class="callout">
  <strong>Como ler o estado.</strong> “Implementado” significa que o comportamento existe e tem evidência versionada; “implementado, condicionado à flag” depende de configuração; “fora do escopo” é uma decisão de produto, não uma promessa implícita. O catálogo não substitui a auditoria de segurança.
</div>
"""

DATA_MODEL = """
<div class="table-wrap">
<table>
  <thead><tr><th>Tabela</th><th>Papel</th><th>Invariante / dado sensível</th></tr></thead>
  <tbody>
    <tr><td><code>users</code></td><td>Identidade e papel</td><td>E-mail único, hash bcrypt, locale, segredo MFA cifrado</td></tr>
    <tr><td><code>refresh_tokens</code></td><td>Sessões rotativas</td><td>Hash SHA-256, expiração, revogação, user-agent/IP</td></tr>
    <tr><td><code>mfa_recovery_codes</code></td><td>Fallback do MFA</td><td>Hash SHA-256; cada código é consumido uma vez</td></tr>
    <tr><td><code>mfa_challenges</code></td><td>Desafio de login</td><td>Hash, 5 min, uso único; não emite sessão antes do fator</td></tr>
    <tr><td><code>password_reset_tokens</code></td><td>Reset por e-mail</td><td>Hash, 30 min, uso único; resposta genérica</td></tr>
    <tr><td><code>email_change_tokens</code></td><td>Troca de e-mail</td><td>Novo endereço + hash; 30 min; confirmação só por POST</td></tr>
    <tr><td><code>tickets</code></td><td>Chamados</td><td>Status terminal, SLA absoluto, criador/atribuído</td></tr>
    <tr><td><code>comments</code></td><td>Conversa</td><td>ACL do ticket; ticket fechado recusa</td></tr>
    <tr><td><code>activity_logs</code></td><td>Timeline do ticket</td><td>Escrita na mesma transação da mudança</td></tr>
    <tr><td><code>attachments</code></td><td>Arquivos</td><td>Nome de storage gerado; download autenticado</td></tr>
    <tr><td><code>email_outbox</code></td><td>Fila de e-mail</td><td>Grava antes da rede; retry limitado</td></tr>
    <tr><td><code>app_settings</code></td><td>Configuração singleton</td><td>Branding e SMTP; senha cifrada e nunca retornada</td></tr>
  </tbody>
</table>
</div>
"""

HTTP_API = """
<div class="table-wrap">
<table>
  <thead><tr><th>Área</th><th>Superfície principal</th><th>Contrato</th></tr></thead>
  <tbody>
    <tr><td>Auth</td><td><code>/auth/login</code>, <code>/auth/refresh</code>, <code>/auth/logout</code>, <code>/auth/me</code></td><td>Access token curto + refresh cookie; erros por código</td></tr>
    <tr><td>MFA</td><td><code>/auth/mfa/setup</code>, <code>/enable</code>, <code>/verify</code>, <code>/disable</code>, <code>/recovery-codes</code></td><td>Challenge de 5 min; TOTP ou recovery single-use</td></tr>
    <tr><td>Conta</td><td><code>/auth/password-reset/*</code>, <code>/auth/email-change/*</code>, <code>/auth/me/locale</code></td><td>Token de 30 min, uso único e respostas genéricas</td></tr>
    <tr><td>Usuários</td><td><code>GET/POST /users</code>, <code>PATCH /users/:id</code>, <code>POST /users/:id/password</code></td><td>ADMIN; último admin protegido</td></tr>
    <tr><td>Tickets</td><td><code>GET/POST /tickets</code>, <code>GET/PATCH /tickets/:id</code>, <code>/stats</code>, <code>/export.csv</code></td><td>Requester escopado por <code>createdById</code></td></tr>
    <tr><td>Colaboração</td><td><code>/tickets/:id/comments</code>, <code>/tickets/:id/activity</code>, <code>/attachments/:id/download</code></td><td>ACL única; download privado</td></tr>
    <tr><td>Marca</td><td><code>GET /branding</code>, <code>PUT/DELETE /branding</code></td><td>Leitura pública; escrita ADMIN; magic bytes</td></tr>
    <tr><td>E-mail</td><td><code>GET/PUT /email</code>, <code>POST /email/test</code></td><td>ADMIN; senha cifrada; teste para o próprio admin</td></tr>
    <tr><td>Ops/Docs</td><td><code>/health</code>, <code>/health/ready</code>, <code>/openapi.json</code>, <code>/docs</code></td><td>Docs desligados por padrão em produção</td></tr>
  </tbody>
</table>
</div>
"""

AUTH_MATRIX = """
<div class="table-wrap">
<table>
  <thead><tr><th>Capacidade</th><th>REQUESTER</th><th>AGENT</th><th>ADMIN</th><th>Onde é aplicado</th></tr></thead>
  <tbody>
    <tr><td>Ver ticket</td><td>Próprio</td><td>Todos</td><td>Todos</td><td><code>findTicketForActor</code></td></tr>
    <tr><td>Criar ticket</td><td>Sim</td><td>Sim</td><td>Sim</td><td><code>createdById</code> do token</td></tr>
    <tr><td>Comentar / anexar</td><td>Próprio</td><td>Todos</td><td>Todos</td><td>ACL + ticket não fechado</td></tr>
    <tr><td>Status / prioridade / atribuição</td><td>Não</td><td>Sim</td><td>Sim</td><td><code>requireRole</code> + state machine</td></tr>
    <tr><td>Dashboard / CSV</td><td>Não</td><td>Sim</td><td>Sim</td><td><code>requireRole</code></td></tr>
    <tr><td>Listar usuários</td><td>Não</td><td>Ativos</td><td>Todos</td><td><code>requireRole</code>; inativos só ADMIN</td></tr>
    <tr><td>Criar / editar / resetar usuário</td><td>Não</td><td>Não</td><td>Sim</td><td>ADMIN + proteção do último admin</td></tr>
    <tr><td>Branding / SMTP</td><td>Não</td><td>Não</td><td>Sim</td><td>ADMIN</td></tr>
  </tbody>
</table>
</div>
"""

AUDIT = """
<div class="callout callout--warn">
  <strong>Escopo honesto.</strong> Esta é uma auditoria interna, feita no mesmo repositório, com prova adversarial e reteste. Não é um pentest independente, não cobre carga/DoS, fuzzing de upload nem leitor de tela real. Os riscos aceitos estão registrados com dono e gatilho de revisão.
</div>
<div class="table-wrap">
<table>
  <thead><tr><th>ID</th><th>Severidade</th><th>Achado / decisão</th><th>Status</th></tr></thead>
  <tbody>
    <tr><td>AUD-001</td><td>Medium</td><td>Origem CORS não permitida retornava 500; agora não recebe header e não derruba a API.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-002</td><td>Medium</td><td>Reset autoatendimento deixava token de troca de e-mail pendente; agora limpa na transação.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-003</td><td>Medium</td><td>Reset administrativo não limpava challenge MFA/reset/e-mail pendentes; corrigido.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-004</td><td>Medium</td><td>Corrida do último admin; check + update serializados com advisory lock.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-005</td><td>Medium</td><td>Container web rodava como root; imagem nginx unprivileged.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-006</td><td>Low</td><td>Versão do nginx exposta; <code>server_tokens off</code>.</td><td><span class="badge badge--ok">Corrigido</span></td></tr>
    <tr><td>AUD-007</td><td>Medium</td><td>Access token sobrevive até 15 min após troca/reset; refresh é revogado.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-008</td><td>Medium</td><td>Rate limit em memória por processo; single-instance.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-009</td><td>Low</td><td>SPA sem CSP própria; API tem CSP para Swagger.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-010</td><td>Low</td><td>bcrypt trunca em 72 bytes; política aceita 128 caracteres.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-011</td><td>Low</td><td>Seed demo usa senhas simples e bypassa a política; intencional e local.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-012</td><td>Info</td><td>Compose demo publica PostgreSQL/Mailpit; não é produção.</td><td><span class="badge badge--info">Info</span></td></tr>
    <tr><td>AUD-013</td><td>Low</td><td>409 de e-mail já usado revela existência a usuário autenticado.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-014</td><td>Medium</td><td>Sem audit log administrativo consultável; logs Pino existem.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
    <tr><td>AUD-015</td><td>High (dep.)</td><td>6 advisories high da API (Zod/OpenAPI/Prisma/transitivos); aceite formal e plano de major.</td><td><span class="badge badge--warn">Aceito</span></td></tr>
  </tbody>
</table>
</div>
<figure>
  <img src="screenshots/security-email-change.png" alt="Tela de Segurança com o formulário de troca de e-mail e MFA">
  <figcaption>Segurança da conta: troca de e-mail autoatendimento e MFA no mesmo lugar; a captura é de 1280×900.</figcaption>
</figure>
"""

DECISIONS = """
<div class="table-wrap">
<table>
  <thead><tr><th>ADR</th><th>Decisão</th><th>Por que importa</th></tr></thead>
  <tbody>
    <tr><td><a href="adr/0001-modular-monolith.md">0001</a></td><td>Monólito modular + SPA separada</td><td>Menos superfície operacional que microserviços, com fronteiras explícitas.</td></tr>
    <tr><td><a href="adr/0002-postgresql-prisma.md">0002</a></td><td>PostgreSQL + Prisma</td><td>Transações, constraints e migrações versionadas.</td></tr>
    <tr><td><a href="adr/0003-session-model.md">0003</a></td><td>Access em memória + refresh rotativo</td><td>Reduz exposição de token persistente e permite revogação.</td></tr>
    <tr><td><a href="adr/0004-same-origin-proxy.md">0004</a></td><td>Proxy same-origin</td><td>Evita CORS amplo e simplifica cookies.</td></tr>
    <tr><td><a href="adr/0005-single-tenant.md">0005</a></td><td>Single-tenant</td><td>Modelo de dados e operação simples; segundo cliente = segundo deploy.</td></tr>
    <tr><td><a href="adr/0008-mfa-password-reset.md">0008</a></td><td>TOTP + reset por e-mail</td><td>Segundo fator e recuperação sem suporte telefônico.</td></tr>
    <tr><td><a href="adr/0009-i18n-locale.md">0009</a></td><td>PT-BR/EN</td><td>Interface e e-mails no idioma do destinatário.</td></tr>
    <tr><td><a href="adr/0010-email-change.md">0010</a></td><td>Troca de e-mail verificada</td><td>O login não é imutável, mas a identidade não pode ser sequestrada.</td></tr>
  </tbody>
</table>
</div>
"""

TEST_TABLE = """
<div class="table-wrap">
<table>
  <thead><tr><th>Camada</th><th>Ferramenta</th><th>Evidência atual</th><th>Limite</th></tr></thead>
  <tbody>
    <tr><td>Domínio/API</td><td>Vitest + Supertest + PostgreSQL</td><td><strong>105/105</strong> em 16 arquivos</td><td>Sem threshold de cobertura</td></tr>
    <tr><td>Web</td><td>Testing Library</td><td><strong>35/35</strong> em 14 arquivos</td><td>Sem browser real nos componentes</td></tr>
    <tr><td>E2E</td><td>Playwright/Chromium</td><td><strong>10/10</strong>, inclui Mailpit</td><td>Sem Firefox/WebKit</td></tr>
    <tr><td>Acessibilidade</td><td>axe-core</td><td><strong>17 telas do script</strong>, 0 violações; 21 acumuladas</td><td>Não substitui leitor de tela</td></tr>
    <tr><td>Segurança</td><td>Probe stdlib</td><td><strong>27/27</strong> checks</td><td>Não é pentest/carga</td></tr>
    <tr><td>Build</td><td>tsc + Vite + ESLint</td><td>Verde no gate</td><td>CI nunca rodou no GitHub</td></tr>
  </tbody>
</table>
</div>
"""


def build() -> str:
    nav = """
<aside class="sidebar">
  <div class="brand"><div class="logo">ST</div><div><strong>SistemaTickets</strong><small>Relatório técnico</small></div></div>
  <details class="mobile-toc">
    <summary>Conteúdo do relatório</summary>
    <nav aria-label="Seções do relatório no mobile">
      <a href="#volume-0">0 · Sumário executivo</a>
      <a href="#volume-1">1 · Produto e funcionalidades</a>
      <a href="#volume-2">2 · Arquitetura e segurança</a>
      <a href="#volume-3">3 · Operação e qualidade</a>
      <a href="#volume-4">4 · Manutenção e rastreabilidade</a>
      <a href="#annexes">Anexos</a>
      <a href="#evidence">Índice de evidências</a>
      <a href="#limits">Limites e riscos</a>
    </nav>
  </details>
  <div class="side-label">Conteúdo</div>
  <nav class="desktop-nav" aria-label="Seções do relatório">
    <a href="#volume-0">0 · Sumário executivo</a>
    <a href="#volume-1">1 · Produto e funcionalidades</a>
    <a href="#volume-2">2 · Arquitetura e segurança</a>
    <a href="#volume-3">3 · Operação e qualidade</a>
    <a href="#volume-4">4 · Manutenção e rastreabilidade</a>
    <a href="#annexes">Anexos</a>
    <a href="#evidence">Índice de evidências</a>
    <a href="#limits">Limites e riscos</a>
  </nav>
  <div class="side-label">Fonte</div>
  <nav class="desktop-nav" aria-label="Documentos do repositório">
    <a href="ARCHITECTURE.md">Arquitetura</a>
    <a href="MANUTENCAO.md">Manutenção</a>
    <a href="security/AUDITORIA-2026-11-26.md">Auditoria</a>
    <a href="security/REGISTRO-RISCOS.md">Riscos</a>
    <a href="QUALITY-GATE.md">Quality gate</a>
  </nav>
  <footer>Relatório estático · offline<br>2026-11-26<br><span class="mono">HEAD c5fa0a0 + fases não commitadas</span></footer>
</aside>"""

    volume0 = section_volume(
        "0",
        "Sumário executivo",
        "O que o produto é, o que já foi provado e o que não deve ser prometido.",
        EXECUTIVE
        + """
        <div class="grid-4">
          <div class="stat"><strong>33</strong><span>funcionalidades catalogadas</span></div>
          <div class="stat"><strong>105</strong><span>testes de API</span></div>
          <div class="stat"><strong>10</strong><span>fluxos E2E</span></div>
          <div class="stat"><strong>27</strong><span>checks adversariais</span></div>
        </div>
        <div class="callout callout--dark">
          <strong>Decisão de produto.</strong> O SistemaTickets é single-tenant por desenho: uma instalação atende uma organização. Para um segundo cliente, o caminho é um segundo deployment — não uma coluna “tenant” adicionada às pressas.
        </div>""",
    )

    volume1 = section_volume(
        "1",
        "Produto, personas e funcionalidades",
        "Atores, jornadas, catálogo F-001…F-033 e modelo de dados.",
        """
        <div class="grid-3">
          <article class="card"><div class="kicker">Público</div><h4>Entra e recupera a conta</h4><p>Login, registro condicionado à flag, reset e troca de e-mail. Vê marca, login e páginas de recuperação.</p></article>
          <article class="card"><div class="kicker">Requester</div><h4>Abre e acompanha chamados</h4><p>Vê somente os próprios tickets, comentários, anexos e timeline. Não acessa dashboard, usuários ou CSV.</p></article>
          <article class="card"><div class="kicker">Agent / Admin</div><h4>Opera a fila e a instalação</h4><p>Agent atende todos os tickets. Admin acrescenta usuários, branding, SMTP, papéis e configurações.</p></article>
        </div>
        <h3 id="features">Catálogo de funcionalidades</h3>
        """
        + FEATURE_SECTION
        + """
        <h3>Fluxo operacional principal</h3>
        <div class="flow">
          <div class="flow-step"><div class="flow-num">1</div><div><h4>Requester abre o chamado</h4><p>Título, descrição, prioridade e categoria; SLA calculado; atividade e e-mail enfileirados.</p></div></div>
          <div class="flow-step"><div class="flow-num">2</div><div><h4>Staff assume e conversa</h4><p>Agent/Admin muda status e atribuição; comentários e anexos ficam na timeline do ticket.</p></div></div>
          <div class="flow-step"><div class="flow-num">3</div><div><h4>Resolve e fecha</h4><p>OPEN → IN_PROGRESS → RESOLVED → CLOSED; RESOLVED pode reabrir; CLOSED é terminal.</p></div></div>
          <div class="flow-step"><div class="flow-num">4</div><div><h4>Mede e exporta</h4><p>Dashboard, próximos prazos e CSV com escape de fórmula; tudo escopado por papel.</p></div></div>
        </div>
        <h3 id="data-model">Modelo de dados</h3>
        """
        + DATA_MODEL
        + """
        <div class="callout">
          <strong>SLA.</strong> URGENT 4 h · HIGH 8 h · MEDIUM 24 h · LOW 72 h. O prazo é calculado na criação (e recalculado quando a prioridade muda, a partir da criação original) e persistido como data absoluta no banco.
        </div>""",
    )

    volume2 = section_volume(
        "2",
        "Arquitetura e segurança",
        "Topologia, ciclo de request, sessão, MFA, reset, ACL, anexos, outbox e auditoria.",
        ARCH_DIAGRAM
        + """
        <h3 id="request-lifecycle">Ciclo de uma requisição</h3>
        <div class="grid-2">
          <div class="card">
            <h4>Entrada</h4>
            <p><code>helmet</code> → CORS allow-list → compressão → JSON 100 KB → cookie parser → request id → log/rate limit global.</p>
          </div>
          <div class="card">
            <h4>Saída</h4>
            <p>Validação Zod, caso de uso transacional, resposta JSON. Erros têm <code>code</code> estável; stack nunca vaza.</p>
          </div>
        </div>
        <h3 id="auth">Sessão e autenticação</h3>
        <div class="grid-2">
          <div>
            <ul>
              <li><strong>Access token:</strong> JWT HS256, 15 min, issuer/audience fixos, guardado em memória.</li>
              <li><strong>Refresh:</strong> 48 bytes opacos, hash SHA-256 no banco, 7 dias, rotação a cada uso.</li>
              <li><strong>Reuso:</strong> apresentar token já rotacionado revoga a família inteira.</li>
              <li><strong>Autorização:</strong> <code>requireAuth</code> recarrega papel e <code>isActive</code> do banco em cada request.</li>
            </ul>
          </div>
          <div class="card card--dark">
            <h4>Por que não confiar no JWT para papel?</h4>
            <p>Um token emitido antes de uma demissão continuaria dizendo “ADMIN” por até 15 min. Ler o banco elimina essa janela para autorização e desativação; o custo é uma consulta indexada por request autenticado.</p>
          </div>
        </div>
        <h3 id="mfa-reset">MFA, reset e troca de e-mail</h3>
        <div class="grid-3">
          <article class="card"><div class="kicker">MFA</div><h4>TOTP + recovery codes</h4><p>Challenge de 5 min, uso único; segredo AES-256-GCM; 8 códigos hasheados; ativar revoga refresh antigos. Reset não desativa MFA.</p></article>
          <article class="card"><div class="kicker">Reset</div><h4>Link de 30 min</h4><p>Resposta 202 genérica; token single-use; troca senha e revoga refresh/challenges/tokens de e-mail na mesma transação.</p></article>
          <article class="card"><div class="kicker">E-mail</div><h4>Prova no novo endereço</h4><p>Senha atual + link enviado ao novo e-mail; o antigo só é alertado após a confirmação; GET nunca confirma.</p></article>
        </div>
        <h3 id="acl">ACL de tickets e anexos</h3>
        <div class="split">
          <div>
            <p><code>findTicketForActor</code> é o único ponto de decisão para detalhe, comentários, timeline e download. Um requester recebe <strong>404</strong>, não 403, quando tenta um ticket alheio — não confirmamos a existência.</p>
            <p>Anexos passam por magic bytes, limites 5×10 MB, nome de storage gerado e download com <code>Content-Disposition: attachment</code> e CSP <code>sandbox</code>. O volume não é servido pelo nginx.</p>
          </div>
          <div class="card card--warn"><h4>Limite declarado</h4><p>Não há antivírus/varredura de conteúdo. O controle reduz execução acidental e path traversal, mas não substitui um scanner antimalware em ambientes de alto risco.</p></div>
        </div>
        <h3 id="outbox">Outbox e resiliência de e-mail</h3>
        <p>A notificação é gravada antes da rede. Se o SMTP cair, a linha fica <code>PENDING</code> e tenta novamente com backoff; após 5 tentativas vira <code>FAILED</code>. Reset e troca de e-mail usam <code>transactional: true</code> e não dependem do toggle de notificações de ticket.</p>
        <h3 id="audit">Auditoria de segurança</h3>
        """
        + AUDIT,
    )

    volume3 = section_volume(
        "3",
        "Operação e qualidade",
        "Como rodar, configurar, backup, observar e provar o comportamento.",
        """
        <div class="grid-2">
          <div>
            <h3 id="runtime">Topologia de execução</h3>
            <ul>
              <li><strong>Demo:</strong> Postgres 5440, API 3002, web 8080, Mailpit 8025/1025.</li>
              <li><strong>Dev:</strong> API 3001, Vite 5173, Postgres 5439.</li>
              <li><strong>Containers:</strong> API como <code>node</code>; web nginx unprivileged como <code>nginx</code>.</li>
              <li><strong>Migração:</strong> job one-shot antes da API; seed é só demo.</li>
            </ul>
          </div>
          <div>
            <h3>Configuração crítica</h3>
            <ul>
              <li><code>JWT_SECRET</code> ≥32 caracteres, único por deployment.</li>
              <li><code>SETTINGS_ENCRYPTION_KEY</code> estável e com backup.</li>
              <li><code>COOKIE_SECURE=true</code> exige HTTPS.</li>
              <li><code>TRUST_PROXY</code> errado quebra rate limit/IP.</li>
              <li><code>ENABLE_API_DOCS=false</code> e registro público off em produção.</li>
            </ul>
          </div>
        </div>
        <h3 id="deploy">Deploy, backup e rollback</h3>
        <div class="callout callout--warn"><strong>Não copie o compose de demo para a internet.</strong> Ele usa HTTP, segredo conhecido, Mailpit, docs e registro público. O checklist de produção está em <a href="DEPLOY.md">DEPLOY.md</a>.</div>
        <div class="grid-3">
          <article class="card"><h4>Antes da migração</h4><p><code>pg_dump -Fc</code> + tar do volume de uploads; guardar cópia off-host. Migração sem backup não é procedimento.</p></article>
          <article class="card"><h4>Health</h4><p><code>/health</code> é liveness; <code>/health/ready</code> consulta o banco. Docker healthchecks bloqueiam o start.</p></article>
          <article class="card"><h4>Rollback</h4><p>Imagem anterior + restore do dump/volume. Migrações aplicadas não são “desfeitas” por edição; criar nova migração.</p></article>
        </div>
        <h3 id="observability">Observabilidade</h3>
        <p>Logs JSON Pino com request id, método, URL e status; <code>Authorization</code>, cookies, senhas e tokens redigidos. Não há tracing distribuído nem métricas Prometheus — decisão consciente para o porte atual.</p>
        <h3 id="tests">Testes e acessibilidade</h3>
        """
        + TEST_TABLE
        + """
        <div class="shots">
          <figure>
            <img src="screenshots/dashboard-pt-BR.png" alt="Dashboard em português com métricas, barras e próximos prazos">
            <figcaption>Dashboard em PT-BR: métricas, barras e prazos; tabelas viram cartões no mobile.</figcaption>
          </figure>
          <figure>
            <img src="screenshots/login-pt-BR.png" alt="Tela de login em português com seletor de idioma">
            <figcaption>Login em PT-BR: idioma trocável antes da autenticação e foco visível.</figcaption>
          </figure>
        </div>
        <div class="callout">
          <strong>CI.</strong> O workflow existe, mas nunca foi executado no GitHub. A evidência deste relatório veio do gate local/Docker; não trate “CI verde” como fato até o primeiro run real.
        </div>""",
    )

    volume4 = section_volume(
        "4",
        "Manutenção e rastreabilidade",
        "Onde a regra vive, como mudar sem quebrar e como ligar feature → código → teste.",
        """
        <div class="grid-2">
          <div class="card"><h4>Regra de camadas</h4><p><code>domain</code> não importa Express/Prisma; <code>application</code> orquestra transações; <code>http</code> valida e traduz HTTP; <code>infra</code> isola banco, log, cripto e arquivos.</p></div>
          <div class="card"><h4>Contrato de erro</h4><p>Códigos em <code>api/src/http/error-codes.ts</code>; o frontend traduz por código. Nunca use a mensagem humana como contrato.</p></div>
        </div>
        <h3 id="traceability">Mapa de rastreabilidade</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Área</th><th>Arquivos principais</th><th>Prova</th><th>ADR</th></tr></thead>
            <tbody>
              <tr><td>Sessão</td><td><code>application/auth-service.ts</code>, <code>http/auth-cookies.ts</code>, <code>infra/security/tokens.ts</code></td><td><code>auth.test.ts</code>, E2E login/MFA</td><td>0003</td></tr>
              <tr><td>MFA</td><td><code>application/mfa-service.ts</code>, <code>domain/totp.ts</code></td><td><code>mfa-password-reset.test.ts</code>, <code>totp.test.ts</code>, E2E</td><td>0008</td></tr>
              <tr><td>Reset</td><td><code>application/password-reset-service.ts</code>, <code>email-service.ts</code></td><td><code>mfa-password-reset.test.ts</code>, E2E Mailpit</td><td>0008</td></tr>
              <tr><td>E-mail da conta</td><td><code>application/email-change-service.ts</code>, <code>web/pages/ConfirmEmailPage.tsx</code></td><td><code>email-change.test.ts</code>, E2E Mailpit</td><td>0010</td></tr>
              <tr><td>Tickets</td><td><code>application/ticket-service.ts</code>, <code>domain/ticket-status.ts</code>, <code>domain/sla.ts</code></td><td><code>tickets.test.ts</code>, <code>ticket-status.test.ts</code></td><td>0001</td></tr>
              <tr><td>Anexos</td><td><code>application/attachment-service.ts</code>, <code>domain/attachment.ts</code></td><td><code>attachments-email.test.ts</code>, E2E</td><td>0007</td></tr>
              <tr><td>E-mail/outbox</td><td><code>application/email-service.ts</code>, <code>prisma/schema.prisma</code></td><td><code>attachments-email.test.ts</code>, E2E Mailpit</td><td>0007</td></tr>
              <tr><td>Admin/RBAC</td><td><code>application/user-service.ts</code>, <code>http/middlewares/auth.ts</code></td><td><code>users-branding.test.ts</code>, <code>auth.test.ts</code></td><td>0003</td></tr>
            </tbody>
          </table>
        </div>
        <h3 id="decisions">Decisões arquiteturais</h3>
        """
        + DECISIONS
        + """
        <h3 id="maintenance">Runbook essencial</h3>
        <div class="grid-3">
          <div class="card"><h4>SMTP parou</h4><p>Conferir host/porta/segurança/remetente; enviar teste; reset continua 202, troca de e-mail falha 422 sem token; outbox retenta 5×.</p></div>
          <div class="card"><h4>Último admin</h4><p>Auto-rebaixamento é recusado; a corrida é serializada. Se zero admins, use <code>admin:create</code> ou procedimento de banco aprovado.</p></div>
          <div class="card"><h4>Anexo não baixa</h4><p>404 pode ser ACL correta. Verifique volume e linha; nunca monte caminho com nome original — o download usa <code>basename</code>.</p></div>
        </div>
        <div class="callout callout--dark"><strong>Checklist de mudança:</strong> camada correta → contrato de erro/schema → teste feliz e triste → ACL para três papéis → expiração/uso único se tocar token → magic bytes se tocar upload → migração nova → gate → docs/ADR/risco. O checklist completo está em <a href="MANUTENCAO.md">MANUTENCAO.md</a>.</div>""",
    )

    annexes = f"""
    <section class="volume" id="annexes">
      <div class="volume-head"><div class="volume-num">A</div><div><h2>Anexos</h2><p>Matriz de autorização, superfície HTTP, índice de evidências e glossário.</p></div></div>
      <h3 id="auth-matrix">A.1 Matriz de autorização</h3>
      {AUTH_MATRIX}
      <h3 id="api">A.2 Superfície HTTP</h3>
      {HTTP_API}
      <div class="callout"><strong>Contrato.</strong> Base <code>/api/v1</code>; erros no formato <code>{{ error: {{ code, message, details? }}, requestId }}</code>. OpenAPI é gerado dos mesmos schemas Zod.</div>
      <h3 id="glossary">A.3 Glossário curto</h3>
      <div class="grid-3">
        <div class="card"><h4>ACL</h4><p>Regra que decide se um ator pode ver/alterar um recurso. Aqui, <code>findTicketForActor</code> é a fonte única para tickets.</p></div>
        <div class="card"><h4>Outbox</h4><p>Tabela que guarda o e-mail antes do envio; permite retry e evita perder notificação se o SMTP falhar.</p></div>
        <div class="card"><h4>Single-use</h4><p>Token/challenge/recovery code que só pode ser consumido uma vez, com condição atômica no banco.</p></div>
        <div class="card"><h4>Access x refresh</h4><p>Access é curto e vai no header; refresh é opaco, HttpOnly e rotativo, usado só para renovar a sessão.</p></div>
        <div class="card"><h4>Magic bytes</h4><p>Assinatura binária do arquivo; o sistema não confia na extensão para decidir o tipo.</p></div>
        <div class="card"><h4>Gate</h4><p>Conjunto obrigatório de lint, typecheck, testes, build, E2E e axe antes de declarar uma fase concluída.</p></div>
      </div>
    </section>"""

    evidence = f"""
    <section class="volume" id="evidence">
      <div class="volume-head"><div class="volume-num">E</div><div><h2>Índice de evidências</h2><p>O que foi executado, onde está o resultado e o que ele não prova.</p></div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Evidência</th><th>Resultado</th><th>Fonte</th><th>Limite</th></tr></thead>
          <tbody>
            <tr><td>API</td><td>105/105, 16 arquivos</td><td><code>api/npm test</code>; gate</td><td>Sem cobertura medida</td></tr>
            <tr><td>Web</td><td>35/35, 14 arquivos</td><td><code>web/npm test</code>; gate</td><td>Testing Library, não browser real</td></tr>
            <tr><td>E2E</td><td>10/10</td><td>Playwright + Mailpit; gate</td><td>Somente Chromium</td></tr>
            <tr><td>Axe</td><td>17 telas, 0 violações; 21 acumuladas</td><td><code>web/npm run audit:axe</code></td><td>Não substitui leitor de tela</td></tr>
            <tr><td>Segurança</td><td>27/27</td><td><code>scripts/security-probe.py</code></td><td>Probe HTTP, não pentest</td></tr>
            <tr><td>Containers</td><td>API <code>node</code>; web <code>nginx</code></td><td><code>docker inspect</code>/<code>id</code></td><td>Demo local</td></tr>
            <tr><td>Dependências</td><td>Web 0; API 6 high aceitos</td><td><code>npm audit --omit=dev</code></td><td>Advisories transitivos</td></tr>
            <tr><td>Banco</td><td>5 tickets, 3 usuários, outbox 0</td><td>reset + seed</td><td>Demo, não produção</td></tr>
          </tbody>
        </table>
      </div>
      <div class="callout"><strong>O que não foi provado:</strong> carga, DoS distribuído, fuzzing de upload, Firefox/WebKit, leitor de tela real, HA, restore cronometrado, TLS real e pentest independente. A ausência está declarada, não escondida.</div>
    </section>"""

    limits = f"""
    <section class="volume" id="limits">
      <div class="volume-head"><div class="volume-num">L</div><div><h2>Limites, riscos e próximos passos</h2><p>O que aceitamos conscientemente e o que precisa de decisão antes de escalar.</p></div></div>
      <div class="grid-2">
        <div class="card card--warn">
          <h4>Riscos aceitos</h4>
          <ul>
            <li>Access token sobrevive ≤15 min após troca/reset; refresh é revogado.</li>
            <li>Rate limit em memória; escala horizontal exige store compartilhado.</li>
            <li>bcrypt trunca em 72 bytes; política aceita 128.</li>
            <li>SPA sem CSP própria; API tem CSP para Swagger.</li>
            <li>Sem audit log administrativo consultável.</li>
            <li>6 advisories high da API aceitos com justificativa e plano de major.</li>
          </ul>
        </div>
        <div class="card">
          <h4>Antes de crescer</h4>
          <ul>
            <li>Definir store de rate limit e claim do outbox para múltiplas réplicas.</li>
            <li>Adicionar audit log administrativo e retenção.</li>
            <li>Migrar Argon2id ou limitar a passphrase a 72 bytes.</li>
            <li>Implementar backup/restore testado e TLS/HSTS no edge.</li>
            <li>Rodar CI no GitHub e um pentest independente.</li>
            <li>Se houver segundo cliente, decidir tenant ou segundo deployment.</li>
          </ul>
        </div>
      </div>
      <div class="callout callout--dark">
        <strong>Conclusão.</strong> O valor deste sistema não está em dizer que é “seguro”; está em tornar explícito o que ele faz, onde falha e como provar cada afirmação. Para o porte atual, a arquitetura é operável e auditável. Para escala ou compliance, os itens acima precisam de decisão — não de retórica.
      </div>
    </section>"""

    return f"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>SistemaTickets — Relatório técnico</title>
<meta name="description" content="Relatório técnico consolidado do SistemaTickets: produto, arquitetura, segurança, operação, manutenção e evidências.">
<style>{CSS}</style>
</head>
<body>
<div class="shell">
{nav}
<main>
<header class="cover">
  <div class="cover-inner">
    <div class="eyebrow">Relatório técnico consolidado · <span class="nowrap">2026-11-26</span></div>
    <h1>Sistema<span>Tickets</span></h1>
    <p class="lead">Helpdesk self-hosted para equipes pequenas: ciclo de chamados, SLA, colaboração, anexos, e-mail, MFA e uma postura de segurança explicável — com evidência, não adjetivos.</p>
    <div class="cover-meta">
      <span><strong>Escopo</strong> produto · arquitetura · segurança · operação</span>
      <span><strong>Base</strong> <code>HEAD c5fa0a0</code> + fases não commitadas</span>
      <span><strong>Natureza</strong> auditoria interna, não independente</span>
    </div>
    <div class="cover-stats">
      <div class="stat"><strong>33</strong><span>funcionalidades</span></div>
      <div class="stat"><strong>105</strong><span>testes de API</span></div>
      <div class="stat"><strong>10</strong><span>fluxos E2E</span></div>
      <div class="stat"><strong>17</strong><span>telas no axe</span></div>
    </div>
  </div>
</header>
<div class="content">
{volume0}
{volume1}
{volume2}
{volume3}
{volume4}
{annexes}
{evidence}
{limits}
<footer class="footer">
  <strong>SistemaTickets — relatório técnico.</strong> Documento estático, offline, gerado a partir de <code>docs/</code> em 2026-11-26. Não contém senhas, tokens ou segredos. As capturas são do ambiente de demonstração local.
  <br>Fonte de verdade: código, schema Prisma, testes e documentos do repositório. Este relatório não substitui um pentest independente nem uma auditoria de conformidade.
</footer>
</div>
</main>
</div>
<script>
(() => {{
  document.querySelectorAll('.table-wrap').forEach((wrap, index) => {{
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    const heading = wrap.querySelector('th')?.innerText?.trim();
    wrap.setAttribute('aria-label', heading ? `Tabela: ${{heading}}` : `Tabela de dados ${{index + 1}}`);
  }});
  const input = document.getElementById('feature-search');
  const rows = [...document.querySelectorAll('.feature-row')];
  const count = document.getElementById('feature-count');
  if (input) {{
    input.addEventListener('input', () => {{
      const term = input.value.trim().toLowerCase();
      let visible = 0;
      rows.forEach((row) => {{
        const match = !term || (row.dataset.search || '').includes(term);
        row.hidden = !match;
        if (match) visible += 1;
      }});
      if (count) count.textContent = `${{visible}} de ${{rows.length}} funcionalidades`;
    }});
  }}
  const links = [...document.querySelectorAll('.sidebar a[href^="#"]')];
  const targets = links.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
  const syncHash = () => {{
    if (!location.hash) return;
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    target.scrollIntoView();
    links.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === location.hash));
  }};
  const syncActive = () => {{
    if (location.hash) {{
      const pinned = document.getElementById(location.hash.slice(1));
      if (pinned && pinned.getBoundingClientRect().top < 420) {{
        links.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === location.hash));
        return;
      }}
    }}
    let current = targets[0];
    for (const target of targets) {{
      if (target.getBoundingClientRect().top <= 280) current = target;
    }}
    links.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${{current?.id}}`));
  }};
  window.addEventListener('scroll', syncActive, {{ passive: true }});
  window.addEventListener('hashchange', () => {{ syncHash(); }});
  window.addEventListener('load', () => setTimeout(() => {{ syncHash(); syncActive(); }}, 80));
  syncHash();
  syncActive();
}})();
</script>
</body>
</html>
"""


if __name__ == "__main__":
    html_text = build()
    OUT.write_text(html_text, encoding="utf-8")
    print(f"wrote {OUT} ({len(html_text):,} bytes, {len(FEATURES)} features)")
