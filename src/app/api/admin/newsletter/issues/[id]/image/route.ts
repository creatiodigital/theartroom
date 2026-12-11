import type { NextRequest } from 'next/server'

import { MAX_UPLOAD_SIZE } from '@/lib/imageConfig'
import { isValidImageType, processImage } from '@/lib/imageProcessor'
import { adminAnswer, adminFailed, isUuid, refuseOutsiders } from '@/lib/newsletter/adminApi'
import prisma from '@/lib/prisma'
import { buildNewsletterImageKey, uploadToR2 } from '@/lib/r2'

/** An Image block's picture (docs/newsletter N5), stored like the pages' banners. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refusal = await refuseOutsiders(request)
  if (refusal) return refusal
  const { id } = await params
  if (!isUuid(id)) return adminAnswer({ error: 'Not found.' }, 404)

  try {
    const draft = await prisma.newsletterIssue.findFirst({
      where: { id, status: 'draft' },
      select: { id: true },
    })
    if (!draft) return adminAnswer({ error: 'Not found.' }, 404)
    const file = (await request.formData()).get('image')
    if (!(file instanceof File)) return adminAnswer({ error: 'No image provided.' }, 400)
    if (file.size > MAX_UPLOAD_SIZE) {
      return adminAnswer({ error: 'File too large. Maximum size is 1MB.' }, 400)
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    if (!isValidImageType(buffer)) {
      return adminAnswer({ error: 'Invalid file type. Please upload a JPG or PNG.' }, 400)
    }
    const url = await uploadToR2(
      buildNewsletterImageKey(id),
      await processImage(buffer),
      'image/webp',
    )
    return adminAnswer({ url })
  } catch (error) {
    return adminFailed('image', error, "Couldn't upload the image. Please try again.")
  }
}
