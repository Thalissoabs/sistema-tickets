# Windows — instalação via WSL2

O alvo de produção é Linux. No Windows, use WSL2 com Docker Desktop e execute o
instalador **dentro do WSL**, não no PowerShell/cmd. Isso mantém permissões,
scripts Bash e caminhos compatíveis com o servidor.

## 1. Pré-requisitos

- Windows 11 com WSL2 habilitado.
- Docker Desktop com a integração WSL2 ativada.
- Distribuição Ubuntu atualizada.
- Git dentro do WSL.

```powershell
wsl --install -d Ubuntu
```

Depois de reiniciar e criar o usuário Linux, abra o Ubuntu e valide:

```bash
docker --version
docker compose version
git --version
```

Se `docker` não aparecer, abra Docker Desktop → Settings → Resources → WSL
Integration e habilite a distribuição.

## 2. Clonar dentro do filesystem Linux

Prefira `~/SistemaTickets` a `/mnt/c/...`: o filesystem do Windows é muito mais
lento para `node_modules`, Docker build e testes.

```bash
cd ~
git clone <repository-url> SistemaTickets
cd SistemaTickets
chmod +x install.sh
```

Evite editar o projeto no Windows e executar no WSL ao mesmo tempo; escolha um
lado. Se o clone foi feito no Windows, garanta `core.autocrlf=false` para não
transformar scripts:

```bash
git config core.autocrlf false
```

## 3. Demonstração

```bash
./install.sh --demo
```

Abra no navegador do Windows:

- aplicação: http://localhost:8080
- Mailpit: http://localhost:8025

O Docker Desktop encaminha as portas `127.0.0.1` do WSL para o Windows. As
contas demo estão em [`DEMO.md`](DEMO.md).

## 4. Produção com HTTPS

O fluxo é o mesmo do Linux:

```bash
./install.sh --domain helpdesk.example.com --https
```

Requisitos:

- o DNS de `helpdesk.example.com` aponta para o IP público da máquina/servidor;
- as portas 80 e 443 chegam até o WSL (Docker Desktop/NAT ou proxy do host);
- o firewall do Windows permite as portas;
- a máquina fica ligada e o Docker Desktop inicia com o usuário.

Para uma empresa, o caminho recomendado é uma VM Linux ou VPS Linux, não um
desktop Windows. Use WSL2 para avaliação e desenvolvimento.

## 5. Limitações do WSL2

- O Docker Desktop precisa estar rodando; fechar a sessão pode parar containers.
- O endereço do WSL pode mudar após reinício; use `127.0.0.1` via port forwarding
  do Docker Desktop, não um IP interno do WSL.
- Backups do volume Docker precisam ser feitos pelo WSL e copiados para fora.
- Não publique o Docker Desktop/portas de demo diretamente na internet.
- Se o antivírus/indexador do Windows estiver monitorando `~/SistemaTickets`,
  builds podem ficar lentos; mantenha o projeto no filesystem Linux.

## 6. Troubleshooting

### `install.sh: Permission denied`

```bash
chmod +x install.sh
```

### `docker: command not found`

Ative WSL Integration no Docker Desktop e reabra o terminal.

### Porta ocupada

```bash
INSTALL_WEB_PORT=8090 INSTALL_DB_PORT=5441 ./install.sh --demo
```

### CRLF nos scripts

```bash
git config core.autocrlf false
git checkout -- install.sh
chmod +x install.sh
```

Se o arquivo já foi convertido, rode `dos2unix install.sh` (pacote `dos2unix`)
ou refaça o checkout com a configuração acima.

### HTTPS não funciona no WSL

Confirme DNS público, portas 80/443 no host e logs:

```bash
docker compose logs --tail=100 caddy
```

O certificado não será emitido se o domínio não apontar para a máquina.
