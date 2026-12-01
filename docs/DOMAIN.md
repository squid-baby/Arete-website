# Domain, floatarete.com

Where the domain lives and who controls it. Checked 2026-12-01.

| Part | Where | Notes |
|---|---|---|
| Registration | Wix (registrar: Wix.com Ltd.) | Registered 2016-07-06. Expires **2027-07-06**. Keep auto-renew on. |
| Wix account | Jen's **personal Gmail** Wix account | Not the jen@floatarete.com Wix account. Ask Nathan or Jen for the login. The address is kept out of this public repo on purpose. |
| DNS | Wix name servers (`ns2.wixdns.net`, `ns3.wixdns.net`) | Edited in the same Wix account. |
| Hosting | Netlify site `arete-float-wellness` | Primary domain set to `https://floatarete.com`. |

## DNS records that point the site to Netlify

- `floatarete.com` A record → `75.2.60.5` (Netlify load balancer)
- `www.floatarete.com` CNAME → `arete-float-wellness.netlify.app`

## Warnings

- Do not cancel the old Wix site plan or delete the Wix site before you
  confirm the domain is not tied to it. The website and any email on the
  domain can stop working.
- Email on floatarete.com (for example TheTeam@FloatArete.com) runs on Google
  (MX records point to `aspmx.l.google.com` and its backups). Those MX records
  live in the same Wix DNS. Check them before any DNS change.
- A transfer to another registrar changes where DNS lives. Copy every record
  first, or the site and email can go offline.
