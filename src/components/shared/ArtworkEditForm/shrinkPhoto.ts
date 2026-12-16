const LONGEST_SIDE = 2400

/**
 * A photo small enough to go through the server: as it is when it already fits, drawn again as a
 * smaller JPEG when it doesn't (a phone's are often 5 to 10 MB). Null when this browser can't read it.
 */
export async function shrinkPhoto(file: File, maxBytes: number): Promise<File | null> {
  if (file.size <= maxBytes) return file
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(
    () => null,
  )
  if (!picture) return null
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * scale)
  canvas.height = Math.round(picture.height * scale)
  const context = canvas.getContext('2d')
  if (!context) return null
  // See-through parts would come out black in a JPEG.
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  return blob && new File([blob], file.name, { type: 'image/jpeg' })
}
