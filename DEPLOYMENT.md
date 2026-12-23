# Vocal Range Test production

Cloudflare Workers Builds deploys the main branch of wangbo2580/vocal-range-test to https://vocalrangetest.tools/. The repository root contains the production Worker and the static export.

- Install from package-lock.json using the Node version in .node-version.
- Build with `npm run build:production` to generate dist and the CSP manifest.
- Workers Builds runs `npx wrangler deploy --keep-vars` using the top-level wrangler.toml configuration. Keep production secrets and runtime settings in Cloudflare.
- Verify the DB, ASSETS and CF_VERSION_METADATA bindings and the existing daily cleanup schedule. Deployment does not run database migrations.
- Check the main commit in Workers Builds, the active production version and the live pages together. The practice page should load and anonymous requests to /api/usage should return 401.
- Keep other publishing systems paused. If a rollback is required, restore the previous verified Worker version without replaying migrations or replacing production data.
