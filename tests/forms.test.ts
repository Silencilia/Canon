import { describe, expect, it } from 'vitest'
import { formName, formText, moveForm, withWord } from '../src/data/forms'
import type { Entry, Form } from '../src/data/types'

const form: Form = {
  id: 'f',
  sex: 'none',
  age: 'about 300',
  height: 181.5,
  weight: 0,
  texts: { en: { title: 'In exile', eyes: 'Amber', skin: 'Pale', personality: 'Patient.\nRarely speaks.', apparel: 'Grey cloak', other: 'Left-handed' }, zh: { title: '流放', apparel: '灰斗篷' } },
}
const entry: Entry = { id: 'e', typeId: 'human', aliases: [], texts: { en: { title: 'Mara', summary: '', body: null }, zh: { title: '玛拉', summary: '', body: null } } }

describe('forms of a character', () => {
  it('are copied as paragraphs, without what is blank', () => {
    expect(formText(entry, form, 'en')).toBe('Mara (In exile)\n\nSex: None\nAge: about 300\nHeight: 181.5 cm\nWeight: 0 kg\nEye color: Amber\nSkin color: Pale\n\nPersonality: Patient.\nRarely speaks.\n\nApparel: Grey cloak\n\nOther features: Left-handed')
    expect(formText(entry, { id: 'x', texts: {} }, 'en')).toBe('Mara')
  })
  it('are copied in the language of the text, with the other one where that is blank', () => {
    expect(formText(entry, form, 'zh')).toBe('玛拉（流放）\n\n性别：无\n年龄：about 300\n身高：181.5 cm\n体重：0 kg\n瞳色：Amber\n肤色：Pale\n\n性格：Patient.\nRarely speaks.\n\n服装：灰斗篷\n\n其他特征：Left-handed')
  })
  it('keep each language to itself, and nothing that was emptied', () => {
    const changed = withWord(withWord(form, 'zh', 'title', ''), 'zh', 'apparel', '')
    expect(changed.texts).toEqual({ en: form.texts.en })
    expect(formName(changed, 0, 'zh')).toBe('In exile')
    expect(formName({ id: 'x', texts: {} }, 1, 'en')).toBe('Form 2')
  })
  it('move to where another one is', () => {
    const list = ['a', 'b', 'c'].map((id): Form => ({ id, texts: {} }))
    const ids = (forms: Form[]) => forms.map((f) => f.id).join('')
    expect(ids(moveForm(list, 'a', 'c'))).toBe('bca')
    expect(ids(moveForm(list, 'c', 'a'))).toBe('cab')
    expect(ids(moveForm(list, 'a', 'gone'))).toBe('abc')
  })
})
