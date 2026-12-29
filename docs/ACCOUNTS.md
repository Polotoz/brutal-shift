# Accounts and rankings

Optional. Everything can be played without one. An account gives a name and a place in the rankings of open matches,
nothing else: no advantage in the game.

## What is kept

One SQLite file, whose path is the `DATABASE` variable of the server. Without it the server has no accounts and the menu
does not mention them. `pnpm dev` uses `apps/server/data/brutal-shift.db`, ignored by git.

| Table      | Content                                                                             |
| ---------- | ----------------------------------------------------------------------------------- |
| `accounts` | Name, scrypt hash of the password with its salt, date of creation. No email address |
| `sessions` | SHA-256 of the token, account, end (30 days)                                        |
| `records`  | Totals by mode: matches, wins, frags, deaths, assists, captures, time               |

Deleting an account from the RANKINGS panel erases its three parts. A forgotten password cannot be recovered.

## What counts

The server adds the report of each finished **open** match. Private rooms never count: their creator chooses the rules
and the opponents. An account counts once per room, and a guest who
chooses the name of an account is shown as GUEST. Rankings sort by wins, then frags, 20 lines by mode.

Known limit: two people who agree to lose in an open duel can still inflate a ranking.

## HTTP interface

Under `/api`, JSON both ways. Errors are `{ "message": "…" }`, in words for the player. Types are in
[network/accounts.ts](../packages/shared/src/network/accounts.ts), so another service, for instance a Symfony API, can
take over by answering the same requests. The room would then have to ask it who a token belongs to
(`Accounts.identify`) and send it the results (`Accounts.record`).

| Request               | Needs                    | Answer                                         |
| --------------------- | ------------------------ | ---------------------------------------------- |
| `POST /accounts`      | `{ name, password }`     | 201 `AccountSession`, 409 when the name exists |
| `POST /sessions`      | `{ name, password }`     | 201 `AccountSession`, 401                      |
| `DELETE /sessions`    | Token                    | 204                                            |
| `GET /account`        | Token                    | 200 `AccountProfile`, 401                      |
| `DELETE /account`     | Token and `{ password }` | 204, 401                                       |
| `GET /rankings/:mode` |                          | 200 `Ranking`                                  |

The token goes in `Authorization: Bearer …`, and in the options when joining a room.

## Protections

- Names: 3 to 16 characters among `A-Z a-z 0-9 _ -`, unique whatever the case. Passwords: 10 to 128 characters.
- Each address: 60 requests a minute, 10 of them with a password. Four passwords are computed at once at most.
- An unknown name and a wrong password get the same answer, after the same work.
- Every query has parameters, every body is limited to 1 KB and checked.
- The token is in the storage of the browser. The content security policy, which only accepts scripts of the site,
  is what protects it.
- Use HTTPS as soon as the site is public: passwords travel in the requests.
