import { describe, expect, it } from 'vitest';
import { emptyCampaign } from '../game/campaign';
import { forgetCampaign, hasContent, knownCampaigns, rememberCampaign } from './campaigns';

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('known campaigns', () => {
  it('adds, updates in place and forgets', () => {
    const s = memory();
    rememberCampaign(s, 'a', { ...emptyCampaign(), name: 'First' });
    rememberCampaign(s, 'b', emptyCampaign());
    rememberCampaign(s, 'a', { ...emptyCampaign(), name: 'Renamed', completed: ['0'] });
    expect(knownCampaigns(s).map((k) => [k.id, k.name, k.completed])).toEqual([
      ['a', 'Renamed', 1],
      ['b', '', 0],
    ]);
    forgetCampaign(s, 'a');
    expect(knownCampaigns(s).map((k) => k.id)).toEqual(['b']);
  });

  it('survives unreadable storage', () => {
    const s = memory();
    s.setItem('fh-campaigns', '{oops');
    expect(knownCampaigns(s)).toEqual([]);
  });

  it('knows an untouched campaign from a used one', () => {
    expect(hasContent(emptyCampaign())).toBe(false);
    expect(hasContent({ ...emptyCampaign(), completed: ['0'] })).toBe(true);
  });
});
