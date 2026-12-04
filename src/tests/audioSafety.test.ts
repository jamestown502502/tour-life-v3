// Reviewer Q9 (2026-12-03): soundcheck "clipping" and Fix the Mix at full faders must never reach
// the speakers above full scale, and the volume sliders and mute must govern everything. A hard
// limiter now sits last in the master chain; this checks the real graph AudioSystem builds, on a
// fake context that records every connection (same harness idea as src/tests/audioUnlock.test.ts).
import { describe, expect, it, vi } from 'vitest';

type FakeNode = { kind: string; id: number; [k: string]: unknown };
let edges: [FakeNode, FakeNode][] = [];
let nextId = 0;
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
function node(kind: string): FakeNode {
  const n: FakeNode = {
    kind, id: nextId++, type: '',
    gain: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(),
    connect(t: FakeNode) { edges.push([n, t]); return t; },
    disconnect() {},
  };
  return n;
}
class FakeContext {
  state = 'suspended'; currentTime = 0; sampleRate = 48000;
  destination = node('destination');
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  createGain() { return node('gain'); }
  createBiquadFilter() { return node('filter'); }
  createDynamicsCompressor() { return node('compressor'); }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBufferSource() { return { ...node('source'), buffer: null, start() {}, stop() {} }; }
}

describe('master chain safety (Q9)', () => {
  it('every bus reaches the speakers only through masterGain and then the limiter', async () => {
    vi.resetModules();
    edges = [];
    vi.stubGlobal('window', { AudioContext: FakeContext });
    vi.stubGlobal('navigator', {});
    const { audio, LIMITER } = await import('../core/audio');
    audio.unlock();

    const into = (n: FakeNode) => edges.filter(([, t]) => t === n).map(([f]) => f);
    const dest = edges.map(([, t]) => t).find((t) => t.kind === 'destination')!;
    const feeds = into(dest);
    expect(feeds.length, 'one node feeds the speakers').toBe(1);
    const limiter = feeds[0];
    expect(limiter.kind).toBe('compressor');
    expect((limiter.threshold as { value: number }).value).toBe(LIMITER.threshold);
    expect((limiter.ratio as { value: number }).value).toBe(LIMITER.ratio);
    expect((limiter.attack as { value: number }).value).toBe(LIMITER.attack);
    expect(LIMITER.threshold).toBeLessThan(0);   // a ceiling below full scale
    expect(LIMITER.ratio).toBeGreaterThanOrEqual(20);

    // Walk back from the limiter: the chain above it has exactly one gain node at its root
    // (masterGain), and every other gain (music, sfx, metronome) feeds into that root.
    const upstream = new Set<FakeNode>();
    const walk = (n: FakeNode) => { for (const f of into(n)) if (!upstream.has(f)) { upstream.add(f); walk(f); } };
    walk(limiter);
    const gains = [...new Set(edges.flatMap(([f, t]) => [f, t]))].filter((n) => n.kind === 'gain');
    for (const g of gains) expect(upstream.has(g), `gain #${g.id} must reach the speakers via the limiter`).toBe(true);
    // Straight back up the chain: limiter <- compressor <- high shelf <- low shelf <- masterGain.
    let head = limiter;
    for (const kind of ['compressor', 'filter', 'filter', 'gain']) {
      const ins = into(head);
      expect(ins.map((n) => n.kind)).toEqual([kind]);
      head = ins[0];
    }
    const master = head;
    expect(master, 'masterGain feeds the chain').toBeTruthy();
    for (const g of gains) {
      if (g === master) continue;
      const reach = new Set<FakeNode>();
      const fwd = (n: FakeNode) => { for (const [f, t] of edges) if (f === n && !reach.has(t)) { reach.add(t); fwd(t); } };
      fwd(g);
      expect(reach.has(master!), `gain #${g.id} goes through masterGain (volume and mute apply)`).toBe(true);
    }
    vi.unstubAllGlobals();
  });
});
