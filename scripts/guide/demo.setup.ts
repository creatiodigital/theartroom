import { test as setup } from '@playwright/test'

import { DEMO } from './demo'
import { DEMO_SESSION, prepareContext, signInOnce } from './runner'

// Signs in as the demo artist once per run, or reuses the last run's session while it lasts;
// every picture reuses it (sign-in is limited to 8 every 15 minutes per email).
setup('sign in as the Guide demo artist', async ({ page, context }) => {
  await prepareContext(context)
  await signInOnce(page, DEMO, DEMO_SESSION)
  await context.storageState({ path: DEMO_SESSION })
})
