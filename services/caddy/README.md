| Property   | Details                 |
| ---------- | ----------------------- |
| Server     | `pve1.home.arpa`        |
| IP         | `192.168.178.63`        |
| Hostname   | `caddy.home.arpa` (LXC) |
| HTTP PORT  | `:80`                   |
| HTTPS PORT | `:443`                  |

> Used to create a reverse proxy on the LAN, chiefly so that local services get
> a SSL cert which is necessary for the consumers of certain services
> (`radicale` for example).

## DNS

Within Pihole DNS settings, domains which want HTTPS are listed with the IP
address of the Caddy reverse proxy (192.168.178.63). Thus Caddy intercepts these
requests and forwards to the actual container IP over HTTPS.

Any DNS setting in Pihole which does not use the Caddy IP, does not use HTTPS.

As domain names for most services are now resolving to Caddy, when SSHing into
containers use the IPv4 address, not the domain.

The Caddyfile resolves the IP with the ports applied, so it is not necessary to
include port suffix in browsers.

## Importing the certificate

Browsers and other client devices that wish to access services on HTTPS must
import the Caddy SSL:

- Firefox: Settings:Privacy and Security:Connection and Software
  Security:Certificates:Manage Certificates:Import Certificate
- Other applications on Fedora:
  ```sh
  sudo cp caddy-root.crt /etc/pki/ca-trust/source/anchors/caddy-home.crt
  sudo update-ca-trust
  ```

## Adding additional services

```
# caddy.home.arpa:/etc/caddy/Caddyfile
openhamclock.home.arpa {
	reverse_proxy 192.168.178.61:3000
}

eolas.home.arpa {
	handle_path /api/* {
		reverse_proxy 192.168.178.71:3001
	}
	reverse_proxy 192.168.178.71:3000
}
```

When making changes, apply autoformat afterwards:

```sh
caddy fmt --overwrite /etc/caddy/Caddyfile
```

And validate:

```sh
caddy validate --config /etc/caddy/Caddyfile
```

Then reload the service config:

```sh
systemctl reload caddy
```
