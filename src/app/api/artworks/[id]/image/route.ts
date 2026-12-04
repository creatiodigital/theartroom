import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { getActor } from '@/lib/gallerists/actor'
import { editLockError } from '@/lib/gallerists/editLocks'
import { MAX_UPLOAD_SIZE } from '@/lib/imageConfig'
import { processImage, isValidImageType } from '@/lib/imageProcessor'
import prisma from '@/lib/prisma'
import { uploadToR2, deleteFromR2, deletePrivateR2Key, buildArtworkImageKey } from '@/lib/r2'

const MAX_FILE_SIZE = MAX_UPLOAD_SIZE

// POST - Upload image for artwork (requires auth + ownership)
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    // Get the artwork to verify it exists
    const artwork = await prisma.artwork.findUnique({
      where: { id },
    })

    if (!artwork) {
      return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    }

    // Verify user owns this artwork
    const { error: authError } = await requireOwnership(artwork.userId)
    if (authError) return authError
    // docs/gallerists G3: not while someone else is editing the artwork.
    const editing = await editLockError(await getActor(), 'artwork', id)
    if (editing) return editing

    // Get the image from form data
    const formData = await request.formData()
    const file = formData.get('image') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 })
    }

    // Check file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.` }, { status: 400 })
    }

    // Convert to buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Validate image type by magic bytes
    if (!isValidImageType(buffer)) {
      return NextResponse.json(
        { error: 'Invalid file type. Please upload a JPG, PNG, WebP, or GIF image.' },
        { status: 400 },
      )
    }

    // Process image (resize + convert to WebP)
    const processedBuffer = await processImage(buffer)

    // Upload to Cloudflare R2
    const key = await buildArtworkImageKey(artwork.userId, id)
    const url = await uploadToR2(key, processedBuffer, 'image/webp')

    // Update artwork with new image URL
    await prisma.artwork.update({
      where: { id },
      data: {
        imageUrl: url,
        // A new web image: its shape is measured again (print presentations).
        presentationRatio: null,
      },
    })

    // Only now retire the old image: deleted first, a failed upload or save
    // left the artwork pointing at nothing.
    if (artwork.imageUrl && artwork.imageUrl !== url) {
      try {
        await deleteFromR2(artwork.imageUrl)
      } catch (error) {
        console.warn('Failed to delete old image:', error)
      }
    }


    return NextResponse.json({
      url,
      size: processedBuffer.length,
    })
  } catch (error) {
    console.error('[POST /api/artworks/[id]/image] error:', error)
    return NextResponse.json({ error: 'Failed to upload image' }, { status: 500 })
  }
}

// DELETE - Remove image from artwork (requires auth + ownership)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    const artwork = await prisma.artwork.findUnique({
      where: { id },
      // The private master's key (docs/gallerists G5) is left out of every query unless named.
      omit: { originalKey: false },
    })

    if (!artwork) {
      return NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
    }

    // Verify user owns this artwork
    const { error: authError } = await requireOwnership(artwork.userId)
    if (authError) return authError
    // docs/gallerists G3: not while someone else is editing the artwork.
    const editing = await editLockError(await getActor(), 'artwork', id)
    if (editing) return editing

    if (!artwork.imageUrl) {
      return NextResponse.json({ message: 'No image to delete' })
    }

    // Delete web-optimized image from R2
    try {
      await deleteFromR2(artwork.imageUrl)
    } catch (error) {
      console.warn('Failed to delete web image:', error)
    }

    // Delete the master: on the public bucket (before G5) or the private one.
    if (artwork.originalImageUrl) {
      try {
        await deleteFromR2(artwork.originalImageUrl)
      } catch (error) {
        console.warn('Failed to delete original image:', error)
      }
    }
    if (artwork.originalKey) {
      try {
        await deletePrivateR2Key(artwork.originalKey)
      } catch (error) {
        console.warn('Failed to delete the private master:', error)
      }
    }

    // Clear all image data
    await prisma.artwork.update({
      where: { id },
      data: {
        imageUrl: null,
        originalImageUrl: null,
        originalKey: null,
        originalFileName: null,
        originalUploadedAt: null,
        originalUploadedByName: null,
        originalWidth: null,
        originalHeight: null,
        originalDpi: null,
        originalFormat: null,
        originalSizeBytes: null,
        presentationRatio: null,
      },
    })


    return NextResponse.json({ message: 'Image deleted' })
  } catch (error) {
    console.error('[DELETE /api/artworks/[id]/image] error:', error)
    return NextResponse.json({ error: 'Failed to delete image' }, { status: 500 })
  }
}
