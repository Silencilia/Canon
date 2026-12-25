/** Canon's book, drawn like the icon files in `public` but without their tile. It takes the colour of the text. */
export function BookMark({ width }: { width: number }) {
  return (
    <svg className="book-mark" width={width} viewBox="88 138 336 237" aria-hidden="true">
      <path d="M128 180H97V366H415V180H384" />
      <path d="M128 148A168 168 0 0 1 256 180V366A168 168 0 0 0 128 334Z" />
      <path d="M384 148A168 168 0 0 0 256 180V366A168 168 0 0 1 384 334Z" />
    </svg>
  )
}
