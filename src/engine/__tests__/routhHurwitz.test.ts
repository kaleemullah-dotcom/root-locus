import { describe, expect, it } from 'vitest';
import {
  countSignChanges,
  parseCharacteristic,
  routhHurwitz,
  limitSign,
  cellTex,
  type RouthResult,
} from '../routhHurwitz';
import { solveTF } from '../solve';

const run = (s: string, method?: Parameters<typeof routhHurwitz>[1]): RouthResult => routhHurwitz(parseCharacteristic(s), method);
const col = (r: RouthResult): string[] => r.array.map((row) => cellTex(row.cells[0]));

describe('parsing', () => {
  it('accepts lists and expressions', () => {
    const a = parseCharacteristic('[1, 6, 11, 6, 0]').map((q) => q.toNumber());
    const b = parseCharacteristic('1 6 11 6 0').map((q) => q.toNumber());
    const c = parseCharacteristic('s^4 + 6s^3 + 11s^2 + 6s = 0').map((q) => q.toNumber());
    expect(a).toEqual([1, 6, 11, 6, 0]);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(parseCharacteristic('1; 0.5; 2').map((q) => q.toNumber())).toEqual([1, 0.5, 2]);
    expect(() => parseCharacteristic('1, x')).toThrow();
  });
});

describe('dropdown examples', () => {
  it('s³ + s² + 2s + 8: two RHP roots', () => {
    const r = run('s^3 + s^2 + 2s + 8');
    expect(col(r)).toEqual(['1', '1', '-6', '8']);
    expect(r.signChanges).toBe(2);
    expect(r.rhpCount).toBe(2);
    expect(r.stable).toBe('unstable');
    expect(r.check.agrees).toBe(true);
    expect(r.steps.some((s) => s.kind === 'compute' && s.formulaTex === 'b_{1} = \\dfrac{a_{1}\\,a_{2} - a_{0}\\,a_{3}}{a_{1}}')).toBe(true);
  });

  it('s⁴ + s³ + 2s² + 2s + 3: first-column zero — ε-method and factor method agree', () => {
    const e = run('s^4 + s^3 + 2s^2 + 2s + 3');
    expect(e.firstColumnZero).toBe(true);
    expect(e.array[2].epsilon).toBe(true);
    expect(e.firstColumnSigns).toEqual([1, 1, 1, -1, 1]);
    expect(e.rhpCount).toBe(2);
    expect(e.check.agrees).toBe(true);
    expect(e.specialCases.some((c) => c.kind === 'first-column-zero' && c.cite === '§2.5.4')).toBe(true);
    const f = run('s^4 + s^3 + 2s^2 + 2s + 3', { method: { factor: 1 } });
    expect(f.factor).toBe(1);
    expect(f.degree).toBe(5);
    expect(f.rhpCount).toBe(2);
    expect(f.check.agrees).toBe(true);
  });

  it('s⁵ + s⁴ + 2s³ + 2s² + 3s + 5: zero in the first column of row s³', () => {
    const r = run('s^5 + s^4 + 2s^3 + 2s^2 + 3s + 5');
    expect(r.array.find((x) => x.power === 3)?.epsilon).toBe(true);
    expect(r.rhpCount).toBe(r.check.rhp);
    expect(r.rhpCount).toBe(2);
    expect(r.stable).toBe('unstable');
  });

  it('s⁴ + 6s³ + 11s² + 6s: root at the origin, marginally stable', () => {
    const r = run('[1, 6, 11, 6, 0]');
    expect(r.originRoots).toBe(1);
    expect(r.degree).toBe(3);
    expect(r.rhpCount).toBe(0);
    expect(r.jwCount).toBe(1);
    expect(r.stable).toBe('marginal');
    expect(r.specialCases.some((c) => c.kind === 'origin-roots' && c.cite === '§2.5.6')).toBe(true);
  });
});

describe('row of zeros (§2.5.5)', () => {
  it('Root Locus class example at K = 180: s³ + 9s² + 20s + 180', () => {
    const r = run('s^3 + 9s^2 + 20s + 180');
    expect(r.auxiliaryEq).toHaveLength(1);
    const a = r.auxiliaryEq[0];
    expect(a.fromPower).toBe(2);
    expect(a.A.map((q) => q.toNumber())).toEqual([180, 0, 9]);
    expect(r.jwCrossings[0]).toBeCloseTo(Math.sqrt(20), 12);
    expect(r.rhpCount).toBe(0);
    expect(r.stable).toBe('marginal');
    // matches the Root Locus engine: K = 180, ω = 4.472
    const rl = solveTF({ mode: 'nd', num: '1', den: 's(s+4)(s+5)' }, { heavy: false });
    expect(rl.cross.crossings[0].K).toBe(180);
    expect(rl.cross.crossings[0].omega).toBeCloseTo(r.jwCrossings[0], 12);
  });

  it('s⁵ + 2s⁴ + 24s³ + 48s² − 25s − 50: aux 2s⁴ + 48s² − 50', () => {
    const r = run('s^5 + 2s^4 + 24s^3 + 48s^2 - 25s - 50');
    expect(r.auxiliaryEq[0].fromPower).toBe(4);
    expect(r.jwCrossings[0]).toBeCloseTo(5, 12);
    expect(r.rhpCount).toBe(1);
    expect(r.check.agrees).toBe(true);
    expect(r.stable).toBe('unstable');
  });

  it('repeated jω roots are unstable (§2.5.7): (s² + 1)²', () => {
    const r = run('s^4 + 2s^2 + 1');
    expect(r.rhpCount).toBe(0);
    expect(r.stable).toBe('unstable');
    expect(r.specialCases.some((c) => c.kind === 'multiple-roots')).toBe(true);
  });
});

describe('helpers', () => {
  it('counts sign changes ignoring zeros', () => {
    expect(countSignChanges([1, -1, 1, 0, -1])).toBe(3);
  });
  it('stable polynomial', () => {
    const r = run('s^3 + 6s^2 + 11s + 6');
    expect(r.stable).toBe('stable');
    expect(r.check.agrees).toBe(true);
    expect(limitSign(r.array[3].cells[0])).toBe(1);
  });
});
