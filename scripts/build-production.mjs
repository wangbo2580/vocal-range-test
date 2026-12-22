import { execFileSync } from 'node:child_process'

execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NEXT_PUBLIC_BUILD_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: 'https://vocalrangetest.tools',
    NEXT_PUBLIC_VRT_CHECKOUT: 'enabled',
  },
})
