import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { requireOwnership } from '@/lib/authUtils'
import { MAX_UPLOAD_SIZE } from '@/lib/imageConfig'
import { processImage, isValidImageType } from '@/lib/imageProcessor'
import { requireUnlockedExhibition } from '@/lib/gallerists/editLocks'
import prisma from '@/lib/prisma'
import { uploadToR2, deleteFromR2, buildExhibitionImageKey } from '@/lib/r2'

const MAX_FILE_SIZE = MAX_UPLOAD_SIZE

// POST - Upload featured image for exhibition (requires auth + ownership)
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    // Get the exhibition to verify it exists
    const exhibition = await prisma.exhibition.findUnique({
      where: { id },
      select: { userId: true, featuredImageUrl: true },
    })

    if (!exhibition) {
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
    }

    // Verify user owns this exhibition
    const { error: authError } = await requireOwnership(exhibition.userId)
    if (authError) return authError
    // docs/gallerists G2: not while the exhibition is marked ready to publish (READY_STAGES).
    const locked = await requireUnlockedExhibition(id)
    if (locked) return locked

    // Get the image from form data
    const formData = await request.formData()
    const file = formData.get('image') as File | null

    if (!file) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 })
    }

    // Check file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB.` },
        { status: 400 },
      )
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
    const key = await buildExhibitionImageKey(id)
    const url = await uploadToR2(key, processedBuffer, 'image/webp')

    // Update exhibition with new image URL
    await prisma.exhibition.update({
      where: { id },
      data: { featuredImageUrl: url },
    })

    // Only now retire the old image: deleted first, a failed upload or save
    // left the exhibition pointing at nothing.
    if (exhibition.featuredImageUrl && exhibition.featuredImageUrl !== url) {
      try {
        await deleteFromR2(exhibition.featuredImageUrl)
      } catch (error) {
        console.warn('Failed to delete old image:', error)
      }
    }

    return NextResponse.json({
      url,
      size: processedBuffer.length,
    })
  } catch (error) {
    console.error('[POST /api/exhibitions/[id]/image] error:', error)
    return NextResponse.json({ error: 'Failed to upload image' }, { status: 500 })
  }
}

// DELETE - Remove featured image from exhibition (requires auth + ownership)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    const exhibition = await prisma.exhibition.findUnique({
      where: { id },
      select: { userId: true, featuredImageUrl: true },
    })

    if (!exhibition) {
      return NextResponse.json({ error: 'Exhibition not found' }, { status: 404 })
    }

    // Verify user owns this exhibition
    const { error: authError } = await requireOwnership(exhibition.userId)
    if (authError) return authError
    // docs/gallerists G2: not while the exhibition is marked ready to publish (READY_STAGES).
    const locked = await requireUnlockedExhibition(id)
    if (locked) return locked

    if (!exhibition.featuredImageUrl) {
      return NextResponse.json({ message: 'No image to delete' })
    }

    // Delete from R2 (handles legacy Vercel Blob URLs gracefully)
    try {
      await deleteFromR2(exhibition.featuredImageUrl)
    } catch (error) {
      console.warn('Failed to delete blob:', error)
    }

    // Update exhibition
    await prisma.exhibition.update({
      where: { id },
      data: { featuredImageUrl: null },
    })

    return NextResponse.json({ message: 'Image deleted' })
  } catch (error) {
    console.error('[DELETE /api/exhibitions/[id]/image] error:', error)
    return NextResponse.json({ error: 'Failed to delete image' }, { status: 500 })
  }
}
