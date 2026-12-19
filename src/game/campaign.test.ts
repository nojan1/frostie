import { describe, expect, it } from 'vitest';
import { campaignIndex, emptyCampaign, flowLayout, isHidden, ownedKey, scenarioStatus, type CampaignState } from './campaign';
import { data } from './data';

const idx = campaignIndex(data);
const status = (id: string, s: CampaignState) => scenarioStatus(idx.byId.get(id)!, s, idx);

describe('campaign status', () => {
  it('starts with scenario 1 available and later ones locked and hidden', () => {
    const s = emptyCampaign();
    expect(status('1', s).status).toBe('available');
    expect(status('2', s).status).toBe('locked');
    expect(isHidden(status('2', s), s)).toBe(true);
    expect(isHidden(status('2', { ...s, showSpoilers: true }), { ...s, showSpoilers: true })).toBe(false);
  });

  it('unlocks scenarios when their unlocker is completed', () => {
    const s = { ...emptyCampaign(), completed: ['1'] };
    expect(status('1', s).status).toBe('completed');
    expect(status('2', s)).toMatchObject({ status: 'available', unlockedBy: ['1'] });
    expect(status('3', s).status).toBe('available');
  });

  it('blocks alternatives: completing 2 blocks 3', () => {
    const s = { ...emptyCampaign(), completed: ['1', '2'] };
    expect(status('3', s)).toMatchObject({ status: 'blocked', blockedBy: ['2'] });
  });

  it('reports missing buildings and stickers, and clears them when owned', () => {
    const boat = data.campaign.find((c) => c.buildings.includes('boat') && !c.stickers.length && !c.requires.length)!;
    const s = { ...emptyCampaign(), manualUnlocks: [boat.id] };
    expect(status(boat.id, s)).toMatchObject({ status: 'needs', missing: ['Needs the boat'] });
    expect(status(boat.id, { ...s, owned: [ownedKey('building', 'boat')] }).status).toBe('available');
  });

  it('requires all scenarios of a set (52 needs 45 + 46)', () => {
    const s = { ...emptyCampaign(), manualUnlocks: ['52'] };
    expect(status('52', { ...s, completed: ['45'] }).missing[0]).toBe('Complete #45 + #46');
    expect(status('52', { ...s, completed: ['45', '46'] }).missing).toEqual([]);
  });

  it('every reference points to a known scenario', () => {
    for (const c of data.campaign) {
      for (const id of [...c.unlocks, ...c.links, ...c.blocks, ...c.requires.flat()]) {
        expect(idx.byId.has(id), `${c.id} -> ${id}`).toBe(true);
      }
    }
  });
});

describe('flowchart layout', () => {
  const { nodes, edges, lanes } = flowLayout(data);
  const pos = new Map(nodes.map((n) => [n.id, n]));

  it('places every campaign scenario once, without overlaps', () => {
    const campaign = data.campaign.filter((c) => c.group !== 'solo');
    expect(nodes).toHaveLength(campaign.length);
    expect(new Set(nodes.map((n) => `${n.col}/${n.row}`)).size).toBe(nodes.length);
  });

  it('keeps lanes compact', () => {
    for (const lane of lanes) expect(lane.rows, lane.group).toBeLessThanOrEqual(6);
  });

  it('points unlock edges to the right within a lane (except cycles)', () => {
    const lane = (id: string) => data.campaign.find((c) => c.id === id)!.flowChartGroup;
    const sameLane = edges.filter((e) => e.kind !== 'block' && lane(e.from) === lane(e.to));
    const forward = sameLane.filter((e) => pos.get(e.to)!.col > pos.get(e.from)!.col);
    expect(forward.length / sameLane.length).toBeGreaterThan(0.95);
  });
});
