const MAX_SIDE = 1600

/** Shrinks large pictures so the world stays quick to load and back up. */
export async function prepareImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 600_000) return file
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88))
  return smaller ?? file
}

/** Avatars are shown small, and a list may show many at once. */
const AVATAR_SIDE = 384

/** Cuts a square out of a picture, for an avatar. The square is measured in the picture's own pixels. */
export async function cutSquare(picture: HTMLImageElement, { x, y, side }: { x: number; y: number; side: number }): Promise<Blob> {
  const canvas = document.createElement('canvas')
  // A drawing without pixels of its own, such as an SVG icon, may be drawn larger than it says it is.
  canvas.width = canvas.height = AVATAR_SIDE
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, x, y, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE)
  const square = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9))
  if (!square) throw new Error('no picture')
  return square
}
