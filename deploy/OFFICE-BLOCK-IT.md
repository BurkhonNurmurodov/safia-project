# The office was shut out for an hour on 7 Dec 2026, and again on 28 Dec: find what did it

**Server:** 185.74.5.198 · **Needs:** root · **Time needed:** about 10 minutes ·
**Step 1 changes nothing.**

## It happened again on 28 December 2026

The same page, the same address (`87.192.241.88`), the office only. The app's
last request from that address is at **11:36:11 Tashkent time (06:36:11 UTC)**,
and at 12:39 none had come through since. The ban began between 11:36 and
12:01, most likely about 11:41. The plant's address (`213.230.120.137`) worked
the whole time.

The app's own record does not explain it: in the six hours before, that address
made four sign-ins, all of which opened, and not one refused sign-in. So the
thing to read is what THIS server answered that address between 11:36 and 12:01
on 28 Dec, and which rule or tool counted it — the commands in step 1 find
both. If the logs are kept in UTC, the same window is 06:36–07:01.

## What happened

On the morning of 7 December 2026, every device on the office network was shut
out of https://production.safiacorporate.uz. The office reaches the internet
from one public address, `87.192.241.88`. Instead of the app, every device got
this page:

> Слишком много неудачных попыток входа. Повторите через 1 час.

About an hour later the block lifted by itself.

**The app did not send that page.** The text is not in its code, not in any
branch and not in any library it uses. A Mac pointed straight at this server
(skipping Cloudflare) got the same page over a valid certificate. So something
on this machine served it, in front of the app: nginx, a module or rule inside
it, or a ban tool beside it.

The page is MADE by a program, it is not a stock error page: a heading, the same
sentence with the wait added, and the wait once more as the tab's title
(«Повторите через 1 час»). So something builds it from a reason and a duration,
and that something knows what a failed sign-in is. It is in Russian only; the
app's own pages come in its four languages.

**Why it matters.** The office's 12 people share one address, and so do the
plant's ~120. Anything that bans an address bans all of them at once. The app
has its own sign-in protection, which never needs a whole address shut out:

- wrong passwords are counted per DEVICE: the admins are told at 5, and that one
  device is blocked at 15;
- 30 refused sign-ins from one address in 5 minutes pause the sign-in form for
  that address for those 5 minutes. A correct sign-in is never counted.

Neither lasts an hour, and neither replaces the site with a page.

## If the page is showing right now: whose page is it (no root needed)

From any computer that gets the page:

```bash
curl -sI https://production.safiacorporate.uz/
```

```bash
curl -s https://production.safiacorporate.uz/ | head -40
```

Every answer the app gives carries `Content-Security-Policy`,
`Permissions-Policy` and `Referrer-Policy: strict-origin-when-cross-origin`
(nginx adds a second `Referrer-Policy: no-referrer` of its own). A block page
without those three did not come from the app. Please send both outputs to
Burkhon: the headers say who answered, the source says what wrote the page.

## Step 1: find it (read-only)

```bash
sudo grep -rIl 'неудачных попыток' /etc /usr/share/nginx /usr/local /opt 2>/dev/null
```

```bash
sudo nginx -T 2>/dev/null | grep -n -i 'limit_req\|limit_conn\|deny\|error_page\|auth_request\|lua\|geo \|real_ip'
```

```bash
sudo fail2ban-client status 2>/dev/null; sudo cscli decisions list 2>/dev/null
```

```bash
sudo iptables -S 2>/dev/null | grep -i 'drop\|reject' | head -40; sudo nft list ruleset 2>/dev/null | grep -n -i 'drop\|reject\|87.192' | head -40
```

```bash
sudo grep -rh '87.192.241.88' /var/log/fail2ban.log /var/log/nginx/ 2>/dev/null | tail -40
```

Please send the output to Burkhon. Whatever the first command finds is the
component that served the page.

## Step 2: stop it from banning these addresses

For production.safiacorporate.uz, the best fix is to switch that ban off, since
the app already protects its own sign-in (see above). If it must stay, exempt
both shared addresses:

- **fail2ban:** in `/etc/fail2ban/jail.local`, under `[DEFAULT]`, set
  `ignoreip = 127.0.0.1/8 ::1 87.192.241.88 213.230.120.137`, then
  `sudo fail2ban-client reload`.
- **Anything else** (an nginx rule, CrowdSec, a firewall script): add the
  same two addresses to its allow-list.

These addresses belong to the internet provider and can change. If the office
or the plant is ever shut out again, check that they are still the ones in use.

## One more check: the address nginx sees

The site's nginx config in the repository (`deploy/production.safiacorporate.uz`)
does not restore the visitor's address from Cloudflare (`real_ip_header`). So
for traffic that comes through Cloudflare, the nginx access log records
**Cloudflare's** address, not the visitor's. A ban tool that reads that log
would ban a Cloudflare edge. Everyone routed through that edge would then be
shut out, not just one office.
