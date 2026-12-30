# Deployment

This describes the production setup in [deploy](../deploy), which needs a machine with Docker and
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
| `TRUSTED_PROXIES`         | nobody         | See below, next to another site      |

The optional [accounts](ACCOUNTS.md) are in the `server-data` volume. Back it up. Without the `DATABASE` line of
`docker-compose.yml`, the server has no accounts.

To update: get the new version, then run the same command. Matches in progress are lost: they only live in memory.

## Next to another site

When a web server already holds ports 80 and 443, it keeps them, and passes one more name to the game:

```
browser ── HTTPS ──> web server in place ──> its own site
                          └─ play.example.com ──> web (Caddy) ──> server
```

These steps are for a web server that runs in a container and is attached to a Docker network named `edge`.

1. **Build on your computer and send the images**, so that the build does not slow down the site in place and the machine
   needs no access to the repository. About 460 MB go through. Both must have the same type of processor:

   ```bash
   docker compose -f deploy/docker-compose.yml build
   docker save brutal-shift-production-web brutal-shift-production-server | gzip | ssh user@machine 'docker load'
   ssh user@machine 'mkdir -p brutal-shift'
   scp deploy/docker-compose.yml user@machine:brutal-shift/
   scp deploy/docker-compose.shared.yml user@machine:brutal-shift/docker-compose.override.yml
   ```

2. **Start the game**, on the machine, in `brutal-shift/`. It opens no port, so nobody can reach it yet:

   ```bash
   docker compose up --no-build --detach --wait
   ```

3. **Add the name** to the configuration of the web server in place, after pointing it to the machine and copying the current
   file. For Caddy, then `caddy validate` and `caddy reload`, which do not interrupt the other sites:

   ```
   play.example.com {
   	reverse_proxy brutal-shift-web:80
   }
   ```

   Any other server must pass WebSockets and add the address of the visitor to `X-Forwarded-For`, as Caddy does.

When the web server in place is not in a container, leave `docker-compose.shared.yml` out, write
`TRUSTED_PROXIES=private_ranges` in `brutal-shift/.env`, and pass the name to `127.0.0.1:8080`.

`TRUSTED_PROXIES` lets the game know each visitor by their own address. Forgotten, all visitors share the limits of one: 24
players at once and ten sign-ins per minute for everybody. Never set it together with `BIND_ADDRESS=0.0.0.0`: the web server
in place must be the only way in.

To update, repeat steps 1 and 2. To go back, remove the block, reload, then `docker compose down`. Do not add `--volumes`: it
deletes the accounts.

## Protections

- The game server is only reachable through Caddy, which replaces `X-Real-IP`. The limits of each address depend on it
  (see [NETWORKING.md](NETWORKING.md)). Behind another proxy or a CDN, every visitor would share its address, unless
  `TRUSTED_PROXIES` names it.
- The server process has no privileges and a read-only disk, except the volume of the accounts.
- A content security policy only allows files from the site itself. Only the texture decoder, alone in
  its worker without network, may also write code as it runs.
- Development tools (`?server=`, the `game` object) do not exist in the production build. The console only affects the
  training, which is played alone.

## Limits

- One process: all rooms share one core. See the measures in [NETWORKING.md](NETWORKING.md).
- No monitoring beyond `/health` and `docker compose logs`, no moderation of names.
- Players far from the server play with their ping. Beyond about 180 ms, instant weapons miss what they see.
