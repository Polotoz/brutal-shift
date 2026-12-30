# LAN party

One computer hosts the game, the others only need a browser. Nothing goes through the Internet once the repository is
installed (`pnpm install`, done once with a connection).

## Host

Stop `pnpm dev` first: both use port 2567.

```bash
pnpm lan
```

This builds the game, starts the server and prints the address that everyone opens, host included, for instance
`http://192.168.1.10:8080/`. Ctrl+C ends the party. To choose the network address or the port:

```bash
pnpm lan 192.168.1.10 9000
```

The firewall of the host must accept incoming connections on this port. Only the web server is on the network: it passes
on what is for the game server, which stays on the host.

Anyone who can reach the address can play, so use a network you trust. The site is plain HTTP: browsers then refuse to
copy invite links by themselves, so read the room code aloud or open an open match with PLAY. For the same reason there
are no [accounts](ACCOUNTS.md) in this mode: passwords would travel in clear.

## Host on Windows with WSL2

By default WSL2 has its own private network, which other computers cannot reach: an address like `172.22.x.x` only opens on
the host. On the network of a company, ask those who run it first: it may also keep computers apart. Both ways out change
Windows settings, so do them yourself and only on a network you trust.

**Windows 10 and 11: forward the port.** `pnpm lan` prints these two commands with the right address and port, for a
PowerShell opened as administrator:

```powershell
netsh interface portproxy add v4tov4 listenport=8080 listenaddress=0.0.0.0 connectport=8080 connectaddress=<wsl ip>
New-NetFirewallRule -DisplayName "BRUTAL SHIFT LAN" -Direction Inbound -Protocol TCP -LocalPort 8080 -RemoteAddress LocalSubnet -Action Allow
```

The rule only lets in computers of the same network, whether Windows calls it private or public. Then give the address of
Windows on the network, which `ipconfig` shows: `pnpm lan <Windows address>`. The address of WSL2 changes when Windows
restarts: undo the first command and run it again. To undo both afterwards:

```powershell
netsh interface portproxy delete v4tov4 listenport=8080 listenaddress=0.0.0.0
Remove-NetFirewallRule -DisplayName "BRUTAL SHIFT LAN"
```

**Windows 11 only: mirrored networking.** `networkingMode=mirrored` under `[wsl2]` in `%UserProfile%\.wslconfig`, then
`wsl --shutdown`. The Windows firewall must still accept the port.

## Verified

The game was played in an isolated network without any Internet access. From a second physical
computer, on 2026-12-29, the address of WSL2 could not be reached, as explained above. The Windows commands were not tried.
