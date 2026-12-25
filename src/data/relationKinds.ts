import type { ClassId } from './taxonomy'
import type { World } from './types'
import { known } from '../i18n'

/** A broad family of relations, with one colour. */
export interface RelationFamily {
  id: string
  name: string
  /** A number from 1 to 8, picking a colour that suits light and dark. */
  colour: number
}

/**
 * A kind of relation. It says which classes may stand on each side, so that a
 * place cannot be asked to lead anything.
 */
export interface RelationType {
  id: string
  familyId: string
  /** Read from the first entry: "Lucien is a child of Noctis". */
  forward: string
  /** Read from the second entry. The same words mean the relation goes both ways. */
  inverse: string
  from: ClassId[]
  to: ClassId[]
  /** When the second entry is a group, draw the first one inside it. */
  inside?: boolean
}

export const defaultFamilies = (): RelationFamily[] => [
  { id: 'kinship', name: 'Kinship', colour: 1 },
  { id: 'affection', name: 'Affection', colour: 2 },
  { id: 'allegiance', name: 'Allegiance', colour: 3 },
  { id: 'conflict', name: 'Conflict', colour: 4 },
  { id: 'power', name: 'Power', colour: 5 },
  { id: 'place', name: 'Place', colour: 6 },
  { id: 'other', name: 'Other', colour: 8 },
]

const C: ClassId[] = ['character']
const G: ClassId[] = ['group']
const P: ClassId[] = ['place']
const ACTORS: ClassId[] = ['character', 'group']

export const defaultRelationTypes = (): RelationType[] => [
  { id: 'child', familyId: 'kinship', forward: 'child of', inverse: 'parent of', from: C, to: C },
  { id: 'sibling', familyId: 'kinship', forward: 'sibling of', inverse: 'sibling of', from: C, to: C },
  { id: 'heir', familyId: 'kinship', forward: 'heir to', inverse: 'has as heir', from: C, to: ACTORS },
  { id: 'spouse', familyId: 'affection', forward: 'married to', inverse: 'married to', from: C, to: C },
  { id: 'loves', familyId: 'affection', forward: 'in love with', inverse: 'in love with', from: C, to: C },
  { id: 'friend', familyId: 'affection', forward: 'close to', inverse: 'close to', from: C, to: C },
  { id: 'admires', familyId: 'affection', forward: 'admires', inverse: 'admired by', from: C, to: ['character', 'group', 'idea'] },
  { id: 'protects', familyId: 'affection', forward: 'protects', inverse: 'protected by', from: ACTORS, to: ['character', 'place', 'group', 'artifact'] },
  { id: 'member', familyId: 'allegiance', forward: 'member of', inverse: 'has as member', from: C, to: G, inside: true },
  { id: 'leads', familyId: 'allegiance', forward: 'leads', inverse: 'led by', from: C, to: G, inside: true },
  { id: 'part', familyId: 'allegiance', forward: 'part of', inverse: 'contains', from: G, to: G, inside: true },
  { id: 'serves', familyId: 'allegiance', forward: 'serves', inverse: 'served by', from: ACTORS, to: ACTORS, inside: true },
  { id: 'apprentice', familyId: 'allegiance', forward: 'apprentice of', inverse: 'mentor of', from: C, to: C },
  { id: 'ally', familyId: 'allegiance', forward: 'allied with', inverse: 'allied with', from: ACTORS, to: ACTORS },
  { id: 'follows', familyId: 'allegiance', forward: 'follows', inverse: 'followed by', from: ACTORS, to: ['idea'] },
  { id: 'enemy', familyId: 'conflict', forward: 'enemy of', inverse: 'enemy of', from: ACTORS, to: ACTORS },
  { id: 'rival', familyId: 'conflict', forward: 'rival of', inverse: 'rival of', from: ACTORS, to: ACTORS },
  { id: 'betrayed', familyId: 'conflict', forward: 'betrayed', inverse: 'betrayed by', from: ACTORS, to: ACTORS },
  { id: 'vessel', familyId: 'power', forward: 'vessel of', inverse: 'dwells in', from: ['character', 'artifact'], to: C },
  { id: 'controls', familyId: 'power', forward: 'controls', inverse: 'controlled by', from: ACTORS, to: ['character', 'place', 'group', 'artifact'] },
  { id: 'owns', familyId: 'power', forward: 'owns', inverse: 'owned by', from: ACTORS, to: ['place', 'artifact'] },
  { id: 'made', familyId: 'power', forward: 'made', inverse: 'made by', from: ACTORS, to: ['place', 'artifact', 'idea'] },
  { id: 'practises', familyId: 'power', forward: 'practises', inverse: 'practised by', from: ACTORS, to: ['idea'] },
  { id: 'located', familyId: 'place', forward: 'located in', inverse: 'location of', from: ['character', 'place', 'group', 'artifact'], to: P },
  { id: 'from', familyId: 'place', forward: 'comes from', inverse: 'home of', from: ['character', 'group', 'artifact'], to: ['place', 'group'] },
]

export const isMutual = (type: RelationType) => type.forward === type.inverse

/** The relation in words, as seen from one side. */
export const relationLabel = (type: RelationType, fromFirst: boolean) => known(fromFirst ? type.forward : type.inverse)

export const relationType = (world: World, typeId: string) => world.relationTypes.find((t) => t.id === typeId)

/** A relation type read from one of its two sides. */
export interface Side {
  type: RelationType
  forward: boolean
}

/** Every way a relation can read. Types that read the same both ways count once. */
export const sidesOf = (world: World): Side[] =>
  world.relationTypes.flatMap((type) => [{ type, forward: true }, ...(isMutual(type) ? [] : [{ type, forward: false }])])

export const reads = ({ type, forward }: Side) => relationLabel(type, forward)
/** The classes that may stand on this side, or on the other one. */
export const own = ({ type, forward }: Side) => (forward ? type.from : type.to)
export const other = ({ type, forward }: Side) => (forward ? type.to : type.from)

/** Lets a relation type link classes that it did not allow before. */
export function widened({ type, forward }: Side, mine: ClassId[], theirs: ClassId[]): RelationType {
  const from = [...new Set([...type.from, ...(forward ? mine : theirs)])]
  const to = [...new Set([...type.to, ...(forward ? theirs : mine)])]
  return { ...type, from, to }
}

/** Takes a relation type away. Its relations change to another type, or go with it. */
export function withoutRelationType(world: World, id: string, moveTo?: string): World {
  return {
    ...world,
    relationTypes: world.relationTypes.filter((t) => t.id !== id),
    relations: world.relations.flatMap((r) => (r.typeId !== id ? [r] : moveTo ? [{ ...r, typeId: moveTo }] : [])),
  }
}
