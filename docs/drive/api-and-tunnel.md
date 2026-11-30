# API and Tunnel additions

## Existing application endpoint

`/api/admin/drive`, Node/OpenNext runtime, existing staff access session. POST and
PUT require exact same-origin Origin. Responses are no-store. Global grants and
resource ACLs are checked for each operation; unauthorized IDs never become disk
paths. Per-user D1 rate windows cover reads/writes/chunks, with bounded cleanup.

| Method | action | Purpose |
|---|---|---|
| GET | bootstrap, list, details | real connectivity, authorized browsing, details |
| GET | upload-status | reconcile receipts and publish only verified Ready metadata |
| GET | download, preview | authorize and stream current or specified archived version |
| GET | members, shares, versions | allowed recipients, sanitized grants/links, history |
| GET | quotas, storage, maintenance, audit | permission-restricted administration |
| POST | folder | idempotent requestId-based create |
| POST | rename, move, copy, favorite | revision-guarded metadata actions |
| POST | trash, trash-many, restore | reversible, bounded operations |
| POST | share, create-link, open-link, revoke-link | grants and authenticated links |
| POST | upload-create, upload-finalize, upload-cancel | persistent transfer lifecycle |
| PUT | upload-chunk | exact bounded part, id/index query and x-drive-sha256 |
| POST | restore-version | publish an archived immutable version |
| POST | permanent-delete, reconcile-purge | explicit confirmed trash purge / retry job |
| POST | cleanup, set-quota | dry-run-first maintenance and guarded quotas |

## Agent protocol

Existing v1 health/object ingestion/receipt routes remain. `GET /v1/quarantine/{id}` is
a receipt, not file bytes. Each request is signed using the exact existing canonical
method, raw target, timestamp, nonce and body hash. Access headers are server-only.
No redirects are followed. Shutdown is loopback-only and explicitly excluded from
the application gateway and proposed tunnel allowlist.

| Method | New target |
|---|---|
| PUT/GET/DELETE | `/v2/uploads/{uuid}` |
| PUT | `/v2/uploads/{uuid}/chunks/{index}` |
| POST | `/v2/uploads/{uuid}/finalize` |
| GET/DELETE | `/v2/files/{uuid}` |
| GET | `/v2/files/{uuid}/content` (optional signed encoded range query) |
| GET | `/v2/storage` |
| POST | `/v2/maintenance/cleanup` |

## Proposed Tunnel rules — review only, not applied

Retain the existing Access service-token application and Cache Bypass. In the
existing tunnel config, allow only the additional paths below for the existing
hostname and service. Put the hostname's final 404 rule after allowed rules. Keep
all other hosts/services and their order unchanged. Cloudflare ingress path
patterns match paths; method authorization remains mandatory in the agent.

```yaml
- hostname: file-agent.nilelinklogistics.com
  path: ^/v2/uploads/[a-f0-9-]{36}(/chunks/[0-9]+|/finalize)?$
  service: http://127.0.0.1:8793
- hostname: file-agent.nilelinklogistics.com
  path: ^/v2/files/[a-f0-9-]{36}(/content)?$
  service: http://127.0.0.1:8793
- hostname: file-agent.nilelinklogistics.com
  path: ^/v2/(storage|maintenance/cleanup)$
  service: http://127.0.0.1:8793
```

Do not add a wildcard `/v1/*`, `/v2/*`, public shutdown route, external bind or
firewall opening. Validate ingress matching, Access rejection, cache bypass,
signed range query preservation and slow-link chunk timeouts in staging. A short
chunk request finalizes in the background; no timeout increase is required by
assumption. Configure the four Worker secrets only after operator approval.
