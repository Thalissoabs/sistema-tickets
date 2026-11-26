import { Router } from "express";
import { openApiDocument } from "../../openapi/registry.js";

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SistemaTickets API - Reference</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #fafafa; }
      .topbar { display: none; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script src="/api/v1/docs-init.js"></script>
  </body>
</html>`;

const init = `window.ui = SwaggerUIBundle({
  url: "/api/v1/openapi.json",
  dom_id: "#swagger-ui",
  deepLinking: true,
  persistAuthorization: true,
  tryItOutEnabled: true
});`;

export const docsRouter = Router();

docsRouter.get("/openapi.json", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(openApiDocument);
});

docsRouter.get("/docs", (_req, res) => {
  res.type("html").send(html);
});

docsRouter.get("/docs-init.js", (_req, res) => {
  res.type("application/javascript").send(init);
});
