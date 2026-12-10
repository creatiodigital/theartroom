import { test as setup } from '@playwright/test'

import { DEMO_SESSION, prepareContext, signInAsDemo } from './runner'

// Signs in as the demo artist once per run; every picture reuses the session (sign-in is limited
// to a few a minute).
setup('sign in as the Guide demo artist', async ({ page, context }) => {
  await prepareContext(context)
  await signInAsDemo(page)
  await context.storageState({ path: DEMO_SESSION })
})
