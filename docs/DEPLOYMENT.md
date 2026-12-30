# Deployment

Nothing is deployed. This describes the production setup in [deploy](../deploy), which needs a machine with Docker and
nothing else: no account, no paid service.

```
browser ── HTTP(S), WebSocket ──> web (Caddy) ──> server (Node.js, no public port)
                                   └─ files of the client
```

## Try it on this computer

```bash
docker compose -f deploy/docker-compose.yml up --build
```

Open http://localhost:8080. Only this computer can reach it. It can run next to `pnpm dev`.

With `SITE_ADDRESS=localhost` in front of the command, https://localhost:8443 works as online, with a certificate that the
browser does not know. Every browser test can run against it:

```bash
BASE_URL=https://localhost:8443 pnpm test:e2e
```

## Put it online

On a server whose ports 80 and 443 are open, with a domain name pointing to it:

```bash
SITE_ADDRESS=play.example.com BIND_ADDRESS=0.0.0.0 HTTP_PORT=80 HTTPS_PORT=443 \
  docker compose -f deploy/docker-compose.yml up --build --detach
```

Caddy obtains and renews the certificate by itself. HTTPS is required in practice: browsers only allow copying invite
links and raw mouse input on secure pages.

| Variable                  | Default        | Meaning                              |
| ------------------------- | -------------- | ------------------------------------ |
| `SITE_ADDRESS`            | `:80`          | Domain name, or `:80` for plain HTTP |
| `BIND_ADDRESS`            | `127.0.0.1`    | `0.0.0.0` makes the site public      |
| `HTTP_PORT`, `HTTPS_PORT` | `8080`, `8443` | Ports of the machine                 |

The optional [accounts](ACCOUNTS.md) are in the `server-data` volume. Back it up. Without the `DATABASE` line of
`docker-compose.yml`, the server has no accounts.

To update: get the new version, then run the same command. Matches in progress are lost: they only live in memory.

## Protections

- The game server is only reachable through Caddy, which replaces `X-Real-IP`. The limits of each address depend on it
  (see [NETWORKING.md](NETWORKING.md)). Behind another proxy or a CDN, every visitor would share its address: configure
  `trusted_proxies` in the Caddyfile first.
- The server process has no privileges and a read-only disk, except the volume of the accounts.
- A content security policy only allows files from the site itself. Only the texture decoder, alone in
  its worker without network, may also write code as it runs.
- Development tools (`?server=`, the `game` object) do not exist in the production build. The console only affects the
  training, which is played alone.

## Limits

- One process: all rooms share one core. See the measures in [NETWORKING.md](NETWORKING.md).
- No monitoring beyond `/health` and `docker compose logs`, no moderation of names.
- Players far from the server play with their ping. Beyond about 180 ms, instant weapons miss what they see.
