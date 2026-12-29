/**
 * How a world is divided up.
 *
 * Classes are fixed, because each one behaves differently in the app: whether it
 * can act, whether it can hold members, how it is drawn. Types are the user's own
 * data. A new race or kind of building is a new type and never needs new code.
 */

export const CLASS_IDS = ['character', 'place', 'group', 'artifact', 'idea', 'event'] as const
export type ClassId = (typeof CLASS_IDS)[number]

/** Classes that are things in the world. Events are what happens to them. */
export const ENTITY_CLASSES: ClassId[] = ['character', 'place', 'group', 'artifact', 'idea']
/** The ones on the entries page. Places and events have pages of their own. */
export const ENTRY_CLASSES: ClassId[] = ENTITY_CLASSES.filter((c) => c !== 'place')

interface ClassDef {
  name: string
  singular: string
  /** Can start something of its own accord. */
  acts: boolean
  /** Can have something done to it. */
  actedOn: boolean
  /** Can have members, and so is drawn as a region around them. */
  holdsMembers: boolean
  /** What its first and last dates are called. */
  dates: [start: string, end: string]
  about: string
}

export const CLASSES: Record<ClassId, ClassDef> = {
  character: { name: 'Characters', singular: 'character', acts: true, actedOn: true, holdsMembers: false, dates: ['Born', 'Died'], about: 'Individuals who can act and be acted upon.' },
  place: { name: 'Places', singular: 'place', acts: false, actedOn: true, holdsMembers: false, dates: ['Built', 'Lost'], about: 'The stages where scenes and events happen.' },
  group: { name: 'Groups', singular: 'group', acts: true, actedOn: true, holdsMembers: true, dates: ['Formed', 'Ended'], about: 'Act as one, and have members.' },
  artifact: { name: 'Artifacts', singular: 'artifact', acts: false, actedOn: true, holdsMembers: false, dates: ['Made', 'Lost'], about: 'Things that can be made, owned and used.' },
  idea: { name: 'Ideas', singular: 'idea', acts: false, actedOn: false, holdsMembers: false, dates: ['Begins', 'Ends'], about: 'Never act. Other entries refer to them.' },
  event: { name: 'Events', singular: 'event', acts: false, actedOn: false, holdsMembers: false, dates: ['Starts', 'Ends'], about: 'What happens, when, and to whom.' },
}

export interface EntryTypeDef {
  id: string
  classId: ClassId
  name: string
}

/** The free writing page, which is not part of the taxonomy. */
export const NOTE = 'note'

const make = (classId: ClassId, rows: [id: string, name: string][]): EntryTypeDef[] => rows.map(([id, name]) => ({ id, classId, name }))

/** A starting point for any world. */
export const defaultTypes = (): EntryTypeDef[] => [
  ...make('character', [['human', 'Human'], ['deity', 'Deity'], ['monster', 'Monster'], ['other-character', 'Other']]),
  ...make('place', [['building', 'Building'], ['city', 'City'], ['location', 'Location']]),
  ...make('group', [['organization', 'Organization'], ['nation', 'Nation'], ['faction', 'Faction']]),
  ...make('artifact', [['item', 'Item'], ['equipment', 'Equipment'], ['mech', 'Mech']]),
  ...make('idea', [['concept', 'Concept'], ['technology', 'Technology and system'], ['religion', 'Religion']]),
  ...make('event', [['conflict', 'Conflict'], ['founding', 'Founding'], ['disaster', 'Disaster'], ['discovery', 'Discovery'], ['other-event', 'Other event']]),
]
