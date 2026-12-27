# Third deploy: Antigravity Apps (Cloud Run, *.cloud.run)

Requires a personal Google AI Pro/Ultra account. No billing: Starter Tier (prebuilt upload, `--no-build`).

## One-time
1. Push this repo state to GitHub (`zeklop/weather`).
2. antigravity.google.com → new Remote Agents project, attach the repo `zeklop/weather`.
3. Connect **Google Cloud: Antigravity Apps** when the card appears.
4. Send the prompt below.

## Redeploy
Push changes to `main` first (the agent clones from GitHub), then send the same prompt again; it updates the existing service (same URL). The bundle includes `.gcloudignore` so the upload ignores the repo `.gitignore`.

## Prompt
```
Deploy the Gradus weather PWA from this repo as a static app on Google Cloud Run (Starter Tier, no billing).
Service name: gradus. Do not rewrite the app and do not use Firestore/Auth.
1. Run ./scripts/build-cloudrun.sh. It builds with the root base path and writes a prebuilt bundle
   to dist-cloudrun/ (site/ + server.mjs + package.json; Node 20+, listens on $PORT, zero dependencies).
2. Deploy dist-cloudrun/ as Node service "gradus" with a direct upload of prebuilt files (--no-build),
   unauthenticated public access, 1 max instance. If the service already exists, update it.
3. Suggest and map a custom .cloud.run domain (prefer "gradus").
4. Verify: GET /, /forecast and /manifest.webmanifest return 200 over HTTPS.
5. Report the final public HTTPS origin(s) (run.app and .cloud.run) as plain text.
```

## After first deploy
Add the reported origin to `APP_ORIGIN` in `serverless/wrangler.toml` and run `npx wrangler deploy`
in `serverless/` (otherwise push subscribe/stats calls fail CORS). Push subscriptions store
`base_path` = `''` for this origin, which is already supported.
