import { describe, expect, it } from 'vitest'
import { addArt, artOf, moveArt, nameArt, primaryArt, removeArt, replaceArt, withArt } from '../src/data/art'

const three = withArt(['a', 'b', 'c'].map((imageId) => ({ imageId, name: imageId.toUpperCase() })), 'b')
const ids = (art: Parameters<typeof artOf>[0]) => artOf(art).map((v) => v.imageId).join('')

describe('versions of concept art', () => {
  it('starts from the one picture an entry had before there were versions', () => {
    expect(artOf({ imageId: 'a' })).toEqual([{ imageId: 'a', name: '' }])
    expect(addArt({ imageId: 'a' }, ['b', 'c'])).toEqual({ imageId: 'a', art: [{ imageId: 'a', name: '' }, { imageId: 'b', name: '' }, { imageId: 'c', name: '' }] })
    expect(addArt({}, ['a'])).toEqual({ imageId: 'a', art: undefined })
    expect(nameArt({ imageId: 'a' }, 'a', 'Aged 12')).toEqual({ imageId: 'a', art: [{ imageId: 'a', name: 'Aged 12' }] })
  })
  it('keeps the name, place and rank of a version whose picture is replaced', () => {
    const art = replaceArt(three, 'b', 'x')
    expect(art).toMatchObject({ imageId: 'x' })
    expect(artOf(art)[1]).toEqual({ imageId: 'x', name: 'B' })
    expect(replaceArt(three, 'a', 'x').imageId).toBe('b')
  })
  it('makes the first version primary when the primary one is deleted', () => {
    expect(removeArt(three, 'c').imageId).toBe('b')
    expect(removeArt(three, 'b')).toMatchObject({ imageId: 'a' })
    expect(removeArt({ imageId: 'a' }, 'a')).toEqual({ imageId: undefined, art: undefined })
    expect(primaryArt({ art: three.art })).toBe('a')
  })
  it('moves a version to where another one is', () => {
    expect(ids(moveArt(three, 'a', 'c'))).toBe('bca')
    expect(ids(moveArt(three, 'c', 'a'))).toBe('cab')
    expect(ids(moveArt(three, 'a', 'gone'))).toBe('abc')
    expect(moveArt(three, 'a', 'c').imageId).toBe('b')
  })
})
