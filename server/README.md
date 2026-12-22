# AppOps server

Supabase migrations (`appops`, `appops_api` schemas), the `appops-api` edge function and the
bootstrap scripts. Hosted AppOps Cloud runs exactly this.

- Install into a project: `scripts/bootstrap.sh --project-ref <ref>` (or `--db-url` for self-hosted)
- Add an app: `scripts/create-project.sh --slug my-app --project-ref <ref>`

Guide: [docs/self-hosting.md](../docs/self-hosting.md) · API: [docs/cloud.md](../docs/cloud.md#http-api)
