import { classHealth, type PartyMember } from './campaign';
import { data } from './data';
import type { NewCharacter } from './state';

export const classOf = (classId: string | undefined) => data.characters.find((c) => c.name === classId);

/** A party member as a character starting (or joining) a scenario, with max HP from class and level. */
export function memberToCharacter(m: PartyMember): NewCharacter {
  return { name: m.name, maxHp: classHealth(data, m.classId, m.level) ?? 10, memberId: m.id, classId: m.classId };
}
