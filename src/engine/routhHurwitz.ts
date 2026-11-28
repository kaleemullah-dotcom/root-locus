/**
 * Routh–Hurwitz stability testing for a numeric characteristic polynomial.
 *
 * Follows the classic textbook treatment (Stefani, Shahian, Savant & Hostetter,
 * "Design of Feedback Control Systems", 4th ed., Ch. 2.5 "Stability Testing"):
 *   §2.5.1 coefficient tests            §2.5.2 building the Routh array
 *   §2.5.3 significance of the first column (sign changes = RHP roots)
 *   §2.5.4 left-column zeros: ε-method or multiplication by a factor (s + a)
 *   §2.5.5 row of zeros: auxiliary equation A(s) = 0, replace the row by dA/ds
 *   §2.5.6 removing a divisor before testing (here: roots at the origin, s^k)
 *   §2.5.7 multiple roots (repeated jω roots ⇒ unstable)
 *
 * All arithmetic is exact: coefficients are rationals (BigInt) and ε is kept symbolic
 * (entries are rational functions of ε); signs are read in the limit ε → 0⁺.
 *
 * Public functions: buildArray, detectFirstColumnZero, applyEpsilon, applyFactorMultiplication,
 * detectZeroRow, auxiliaryEquation, countSignChanges, solveAuxiliaryRoots, jwCrossings,
 * plus `routhHurwitz()` which returns the structured result used by the UI.
 */
import type { Complex } from './complex';
import {
  RF0,
  rfConst,
  rfConstValue,
  rfDiv,
  rfEps,
  rfHasEps,
  rfIsConst,
  rfIsZero,
  rfLimitSign,
  rfMul,
  rfSub,
  type RF,
} from './kfunc';
import { fnum, rfTex } from './latex';
import { parseRational } from './parser';
import { Q } from './rational';
import { qdeg, qtrim, squareFree, type QPoly } from './qpoly';
import { rootsExact, expandRoots } from './roots';

// ------------------------------------------------------------------ types

export type Cite = '§2.5.1' | '§2.5.2' | '§2.5.3' | '§2.5.4' | '§2.5.5' | '§2.5.6' | '§2.5.7';

export interface RouthRow {
  /** power of s labelling the row (s^power) */
  power: number;
  /** entries (exact, possibly containing ε); length = natural length of the row */
  cells: RF[];
  /** how the row was obtained */
  origin: 'coefficients' | 'computed' | 'derivative';
  /** first element was zero and replaced by ε */
  epsilon?: boolean;
}

export type FirstZeroMethod = 'epsilon' | { factor: number };

export interface AuxEquation {
  /** row (power) the auxiliary polynomial was taken from */
  fromPower: number;
  /** A(s) coefficients LOW → HIGH (exact) */
  A: QPoly;
  /** dA/ds coefficients LOW → HIGH */
  dA: QPoly;
  roots: Complex[];
  /** distinct ω > 0 of purely imaginary roots */
  omegas: number[];
  /** some jω root is repeated */
  repeated: boolean;
}

export interface SpecialCase {
  kind: 'coefficient-test' | 'origin-roots' | 'first-column-zero' | 'factor-multiplication' | 'zero-row' | 'multiple-roots';
  /** row power where it occurred (if applicable) */
  power?: number;
  message: string;
  cite: Cite;
}

export interface Step {
  kind:
    | 'coefficient-test'
    | 'origin-roots'
    | 'factor-multiplication'
    | 'fill-row'
    | 'compute'
    | 'first-column-zero'
    | 'zero-row'
    | 'auxiliary'
    | 'derivative'
    | 'sign-changes'
    | 'aux-roots'
    | 'verdict';
  title: string;
  /** target cell (row index in `array`, column) */
  target?: { row: number; col: number };
  /** source cells for arrows */
  sources?: Array<{ row: number; col: number }>;
  /** rows to highlight */
  rows?: number[];
  /** KaTeX: symbolic formula and the formula with numbers */
  formulaTex?: string;
  workTex?: string;
  remark: string;
  cite?: Cite;
}

export type Verdict = 'stable' | 'marginal' | 'unstable';

export interface RouthResult {
  /** coefficients as entered (HIGH → LOW), exact */
  input: Q[];
  /** polynomial actually tested (after removing s^k and/or multiplying by (s + a)), HIGH → LOW */
  tested: Q[];
  originRoots: number;
  factor: number | null;
  degree: number;
  array: RouthRow[];
  /** first-column sign (as ε → 0⁺) for every row */
  firstColumnSigns: number[];
  signChanges: number;
  rhpCount: number;
  /** number of roots on the jω axis (including the origin) */
  jwCount: number;
  stable: Verdict;
  auxiliaryEq: AuxEquation[];
  /** ω values (> 0) of jω-axis crossings / purely imaginary roots */
  jwCrossings: number[];
  specialCases: SpecialCase[];
  steps: Step[];
  /** first-column zero encountered (user may choose the method) */
  firstColumnZero: boolean;
  method: FirstZeroMethod;
  /** independent numeric check of the root locations */
  check: { rhp: number; jw: number; lhp: number; agrees: boolean; roots: Complex[] };
}

// ------------------------------------------------------------------ helpers

const isZero = (f: RF): boolean => rfIsZero(f);
/** Sign of an entry as ε → 0⁺ (entries are ε-free or rational functions of ε). */
export function limitSign(f: RF): number {
  if (rfIsZero(f)) return 0;
  const s = rfHasEps(f) ? rfLimitSign(f) : f;
  return rfIsConst(s) ? rfConstValue(s).sign() : 0;
}
const natLen = (power: number): number => Math.floor(power / 2) + 1;
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** plain-text power of s, e.g. s³ */
const sp = (k: number): string => 's' + String(k).split('').map((d) => SUP[Number(d)]).join('');

/** Exact rational → TeX (integers, short decimals, else a fraction). */
export function qTex(q: Q): string {
  if (q.isInt()) return q.n.toString();
  if (q.isTerminating()) {
    const s = String(q.toNumber());
    if (!s.includes('e') && (s.split('.')[1]?.length ?? 0) <= 4) return s;
  }
  const neg = q.sign() < 0;
  return `${neg ? '-' : ''}\\tfrac{${(neg ? -q.n : q.n).toString()}}{${q.d.toString()}}`;
}
/** Cell → TeX. */
export function cellTex(f: RF): string {
  if (rfIsZero(f)) return '0';
  if (rfIsConst(f)) return qTex(rfConstValue(f));
  return rfTex(f, 4);
}
/** wrap a factor in parentheses unless it is a plain non-negative number or ε */
const paren = (t: string): string => (/^[\d.]+$|^\\varepsilon$/.test(t) ? t : `(${t})`);

/** Textbook cell names: rows s^n, s^(n−1) hold a₀,a₂,… / a₁,a₃,…; later rows b, c, d, … */
export function cellName(row: number, col: number): string {
  if (row === 0) return `a_{${2 * col}}`;
  if (row === 1) return `a_{${2 * col + 1}}`;
  const letters = 'bcdefghijklmnopqrstuvwxyz';
  return `${letters[(row - 2) % letters.length]}_{${col + 1}}`;
}

/** Polynomial (HIGH → LOW numbers or Q) → TeX in s. */
export function polyTexHigh(c: Q[], v = 's'): string {
  const n = c.length - 1;
  const terms: string[] = [];
  c.forEach((q, i) => {
    if (q.isZero()) return;
    const p = n - i;
    const neg = q.sign() < 0;
    const a = qTex(q.abs());
    const vp = p === 0 ? '' : p === 1 ? v : `${v}^{${p}}`;
    const body = p === 0 ? a : a === '1' ? vp : `${a}${vp}`;
    terms.push(terms.length === 0 ? (neg ? '-' : '') + body : `${neg ? '-' : '+'} ${body}`);
  });
  return terms.length ? terms.join(' ') : '0';
}
const lowToHigh = (p: QPoly, deg: number): Q[] => Array.from({ length: deg + 1 }, (_, i) => p[deg - i] ?? Q.ZERO);

// ------------------------------------------------------------------ parsing

/**
 * Parse "[1, 6, 11, 6, 0]", "1 6 11 6 0", "1,6,11,6,0" or "s^3 + s^2 + 2s + 8 (= 0)".
 * Returns coefficients HIGH → LOW (exact).
 */
export function parseCharacteristic(src: string): Q[] {
  const t = src.trim().replace(/[−–]/g, '-');
  if (!t) throw new Error('Enter the characteristic equation or its coefficients.');
  const list = t.replace(/^\[|\]$/g, '').trim();
  if (/^[-+\d.eE\s,;]+$/.test(list)) {
    const parts = list.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) throw new Error('No coefficients found.');
    const qs = parts.map((p) => {
      try {
        return Q.parse(p);
      } catch {
        throw new Error(`"${p}" is not a number.`);
      }
    });
    let k = 0;
    while (k < qs.length - 1 && qs[k].isZero()) k++;
    const out = qs.slice(k);
    if (out.length < 2) throw new Error('The polynomial must be at least first order (two coefficients).');
    return out;
  }
  const expr = t.replace(/=\s*0\s*$/, '');
  if (/=/.test(expr)) throw new Error('Write the equation as  … = 0  (or just the left-hand side).');
  const r = parseRational(expr, 'the characteristic equation');
  if (qdeg(r.den) > 0) throw new Error('The characteristic equation must be a polynomial in s.');
  const p = qtrim(r.num.map((c) => c.div(r.den[0])));
  const d = qdeg(p);
  if (!(d >= 1)) throw new Error('The polynomial must contain s (degree ≥ 1).');
  return lowToHigh(p, d);
}

// ------------------------------------------------------------------ building blocks

/** §2.5.4: is the first element zero while the row is not entirely zero? */
export function detectFirstColumnZero(row: RF[]): boolean {
  return row.length > 0 && isZero(row[0]) && row.some((c) => !isZero(c));
}
/** §2.5.4 ε-method: replace the zero first element by ε. */
export function applyEpsilon(row: RF[]): RF[] {
  return [rfEps, ...row.slice(1)];
}
/** §2.5.4 alternative: multiply the polynomial (HIGH → LOW) by (s + a), a > 0. */
export function applyFactorMultiplication(coeffs: Q[], a: Q): Q[] {
  const out: Q[] = new Array<Q>(coeffs.length + 1).fill(Q.ZERO);
  coeffs.forEach((c, i) => {
    out[i] = out[i].add(c);
    out[i + 1] = out[i + 1].add(c.mul(a));
  });
  return out;
}
/** §2.5.5: is the whole row zero? */
export function detectZeroRow(row: RF[]): boolean {
  return row.length > 0 && row.every(isZero);
}
/** §2.5.5: auxiliary polynomial from the row above (power p): A(s) = Σ c_j s^{p−2j}; returns LOW → HIGH. */
export function auxiliaryEquation(rowAbove: RF[], power: number): QPoly {
  const out: Q[] = new Array<Q>(power + 1).fill(Q.ZERO);
  rowAbove.forEach((c, j) => {
    const pw = power - 2 * j;
    if (pw >= 0) out[pw] = rfIsConst(c) ? rfConstValue(c) : Q.ZERO;
  });
  return qtrim(out);
}
/** §2.5.3: number of sign changes in a list of signs (zeros ignored). */
export function countSignChanges(signs: number[]): number {
  let n = 0,
    last = 0;
  for (const s of signs) {
    if (s === 0) continue;
    if (last !== 0 && s !== last) n++;
    last = s;
  }
  return n;
}
/** Roots of the auxiliary polynomial (exact factorisation + numeric roots). */
export function solveAuxiliaryRoots(A: QPoly): { roots: Complex[]; repeated: boolean } {
  const rs = rootsExact(A);
  const repeated = rs.some((r) => r.mult > 1 && Math.abs(r.z.re) < 1e-9);
  return { roots: expandRoots(rs), repeated };
}
/** Distinct ω > 0 of purely imaginary roots. */
export function jwCrossings(roots: Complex[]): number[] {
  const out: number[] = [];
  for (const z of roots)
    if (Math.abs(z.re) <= 1e-9 * Math.max(1, Math.abs(z.im)) && z.im > 1e-12 && !out.some((w) => Math.abs(w - z.im) < 1e-9 * Math.max(1, w)))
      out.push(z.im);
  return out.sort((a, b) => a - b);
}

/**
 * §2.5.2 Build the Routh array for a polynomial (HIGH → LOW, constant term ≠ 0),
 * handling first-column zeros with ε and rows of zeros with the auxiliary equation.
 */
export function buildArray(coeffs: Q[]): {
  array: RouthRow[];
  steps: Step[];
  aux: Array<Omit<AuxEquation, 'roots' | 'omegas' | 'repeated'> & { rowIndex: number }>;
  epsRows: number[];
} {
  const n = coeffs.length - 1;
  const steps: Step[] = [];
  const array: RouthRow[] = [];
  const aux: Array<Omit<AuxEquation, 'roots' | 'omegas' | 'repeated'> & { rowIndex: number }> = [];
  const epsRows: number[] = [];
  const row0 = coeffs.filter((_, i) => i % 2 === 0).map((c) => rfConst(c));
  const row1 = coeffs.filter((_, i) => i % 2 === 1).map((c) => rfConst(c));
  while (row1.length < natLen(n - 1)) row1.push(RF0);
  array.push({ power: n, cells: row0, origin: 'coefficients' });
  steps.push({
    kind: 'fill-row',
    title: `Row ${sp(n)}: coefficients a₀, a₂, a₄, …`,
    rows: [0],
    formulaTex: `s^{${n}}:\\; ${row0.map((_, j) => cellName(0, j)).join(',\\ ')}`,
    workTex: row0.map(cellTex).join(',\\quad '),
    remark: 'The first row holds every other coefficient, starting with the highest power.',
    cite: '§2.5.2',
  });
  if (n >= 1) {
    array.push({ power: n - 1, cells: row1, origin: 'coefficients' });
    steps.push({
      kind: 'fill-row',
      title: `Row ${sp(n - 1)}: coefficients a₁, a₃, a₅, …`,
      rows: [1],
      formulaTex: `s^{${n - 1}}:\\; ${row1.map((_, j) => cellName(1, j)).join(',\\ ')}`,
      workTex: row1.map(cellTex).join(',\\quad '),
      remark: 'The second row holds the remaining coefficients (missing ones are 0).',
      cite: '§2.5.2',
    });
  }

  const fix = (i: number): void => {
    const r = array[i];
    if (r.power === 0 || i === 0) return;
    if (detectZeroRow(r.cells)) {
      const above = array[i - 1];
      const A = auxiliaryEquation(above.cells, above.power);
      const dA: Q[] = [];
      for (let k = 1; k < A.length; k++) dA.push(A[k].mul(Q.int(k)));
      const dAq = qtrim(dA);
      steps.push({
        kind: 'zero-row',
        title: `Row ${sp(r.power)} is entirely zero`,
        rows: [i],
        remark:
          'A whole row of zeros means the polynomial has roots symmetric about the origin (e.g. a pair ±jω on the imaginary axis). ' +
          'The array cannot continue as it is; use the auxiliary equation formed from the row above.',
        cite: '§2.5.5',
      });
      steps.push({
        kind: 'auxiliary',
        title: `Auxiliary equation from row ${sp(above.power)}`,
        rows: [i - 1],
        formulaTex: `A(s) = ${above.cells.map((_, j) => `${cellName(i - 1, j)}\\,s^{${above.power - 2 * j}}`).join(' + ')}`,
        workTex: `A(s) = ${polyTexHigh(lowToHigh(A, qdeg(A)))} = 0`,
        remark: 'The auxiliary polynomial uses only even (or only odd) powers, stepping down by two. It is a factor of the characteristic polynomial.',
        cite: '§2.5.5',
      });
      const newCells: RF[] = [];
      for (let j = 0; j < natLen(r.power); j++) {
        const pw = above.power - 2 * j;
        newCells.push(pw >= 1 ? rfConst(A[pw] ? A[pw].mul(Q.int(pw)) : Q.ZERO) : RF0);
      }
      r.cells = newCells;
      r.origin = 'derivative';
      aux.push({ fromPower: above.power, A, dA: dAq, rowIndex: i });
      steps.push({
        kind: 'derivative',
        title: `Replace row ${sp(r.power)} by dA/ds`,
        target: { row: i, col: 0 },
        rows: [i],
        sources: above.cells.map((_, j) => ({ row: i - 1, col: j })),
        formulaTex: `\\frac{dA}{ds} = ${polyTexHigh(lowToHigh(dAq, qdeg(dAq)))}`,
        workTex: `s^{${r.power}}:\\; ${newCells.map(cellTex).join(',\\ ')}`,
        remark: 'The coefficients of dA/ds take the place of the zero row; the array is then completed in the usual way.',
        cite: '§2.5.5',
      });
    }
    if (detectFirstColumnZero(r.cells)) {
      r.cells = applyEpsilon(r.cells);
      r.epsilon = true;
      epsRows.push(i);
      steps.push({
        kind: 'first-column-zero',
        title: `First element of row ${sp(r.power)} is zero → replace it by ε`,
        target: { row: i, col: 0 },
        rows: [i],
        formulaTex: `0 \\;\\to\\; \\varepsilon \\quad (\\varepsilon \\to 0^{+})`,
        remark:
          'A zero in the first column (with the rest of the row not zero) would cause division by zero. ' +
          'Replace it by a small positive ε, continue, and read the signs in the limit ε → 0⁺. ' +
          'Alternatively, multiply the polynomial by (s + a) and rebuild the array.',
        cite: '§2.5.4',
      });
    }
  };
  if (array.length > 1) fix(1);

  for (let i = 2; i <= n; i++) {
    const up = array[i - 2].cells,
      lo = array[i - 1].cells;
    const power = n - i;
    const cells: RF[] = [];
    for (let j = 0; j < natLen(power); j++) {
      const u1 = up[j + 1] ?? RF0,
        l1 = lo[j + 1] ?? RF0;
      const num = rfSub(rfMul(lo[0], u1), rfMul(up[0], l1));
      const val = rfDiv(num, lo[0]);
      cells.push(val);
      const nm = cellName(i, j);
      steps.push({
        kind: 'compute',
        title: `Compute ${nm.replace(/[{}]/g, '').replace(/_(\d+)/, (_m, d: string) => d.split('').map((x) => '₀₁₂₃₄₅₆₇₈₉'[Number(x)]).join(''))} in row ${sp(power)}`,
        target: { row: i, col: j },
        sources: [
          { row: i - 1, col: 0 },
          { row: i - 2, col: j + 1 },
          { row: i - 2, col: 0 },
          { row: i - 1, col: j + 1 },
        ].filter((s) => s.col < array[s.row].cells.length),
        formulaTex: `${nm} = \\dfrac{${cellName(i - 1, 0)}\\,${cellName(i - 2, j + 1)} - ${cellName(i - 2, 0)}\\,${cellName(i - 1, j + 1)}}{${cellName(i - 1, 0)}}`,
        workTex: `= \\dfrac{${paren(cellTex(lo[0]))} \\cdot ${paren(cellTex(u1))} - ${paren(cellTex(up[0]))} \\cdot ${paren(cellTex(l1))}}{${cellTex(lo[0])}} = ${cellTex(val)}`,
        remark:
          j === 0
            ? `Cross-multiply the first column with column ${j + 2} of the two rows above and divide by the pivot ${cellTex(lo[0])} (the first element of the row just above). This is a first-column entry, so its sign matters.`
            : `Same pattern, one column to the right: first column × column ${j + 2} of the two rows above, divided by the same pivot.`,
        cite: '§2.5.2',
      });
    }
    array.push({ power, cells, origin: 'computed' });
    fix(i);
  }
  return { array, steps, aux, epsRows };
}

// ------------------------------------------------------------------ full analysis

export interface RouthOptions {
  /** how to handle a first-column zero (§2.5.4) */
  method?: FirstZeroMethod;
}

export function routhHurwitz(coeffsIn: Q[], opts: RouthOptions = {}): RouthResult {
  const input = coeffsIn.slice();
  if (input.length < 2 || input[0].isZero()) throw new Error('The leading coefficient must be non-zero.');
  const steps: Step[] = [];
  const special: SpecialCase[] = [];

  // §2.5.1 coefficient tests (necessary condition)
  const signs = input.map((c) => c.sign());
  const lead = signs[0];
  const missing = signs.some((s) => s === 0);
  const mixed = signs.some((s) => s !== 0 && s !== lead);
  const coefMsg =
    missing || mixed
      ? `${missing ? 'Some coefficients are missing (zero)' : ''}${missing && mixed ? ' and ' : ''}${mixed ? 'the coefficients do not all have the same sign' : ''}: ` +
        'not every root is in the left half-plane. The Routh array tells how many are in the right half-plane or on the jω axis.'
      : 'All coefficients are present and have the same sign: the necessary condition holds (it is not sufficient for order ≥ 3).';
  const coefText = coefMsg.charAt(0).toUpperCase() + coefMsg.slice(1);
  steps.push({
    kind: 'coefficient-test',
    title: 'Coefficient test',
    remark: coefText,
    formulaTex: `${polyTexHigh(input)} = 0`,
    cite: '§2.5.1',
  });
  if (missing || mixed) special.push({ kind: 'coefficient-test', message: coefText, cite: '§2.5.1' });

  // §2.5.6 remove a divisor s^k (roots at the origin)
  let k = 0;
  while (k < input.length - 1 && input[input.length - 1 - k].isZero()) k++;
  let tested = input.slice(0, input.length - k);
  if (k > 0) {
    const msg =
      `The constant term is zero: s${k > 1 ? `^${k}` : ''} divides the polynomial, so ${k} root${k > 1 ? 's are' : ' is'} at s = 0. ` +
      `Divide it out and test the remaining polynomial of order ${tested.length - 1}.` +
      (k > 1 ? ' A repeated root at the origin makes the system unstable.' : ' A single root at the origin makes the system at best marginally stable.');
    special.push({ kind: 'origin-roots', message: msg, cite: '§2.5.6' });
    steps.push({
      kind: 'origin-roots',
      title: `Remove the factor s${k > 1 ? `^${k}` : ''} (root${k > 1 ? 's' : ''} at the origin)`,
      formulaTex: `${polyTexHigh(input)} = s${k > 1 ? `^{${k}}` : ''}\\left(${polyTexHigh(tested)}\\right)`,
      remark: msg,
      cite: '§2.5.6',
    });
  }

  // build; on a first-column zero optionally use factor multiplication instead of ε (§2.5.4)
  const method: FirstZeroMethod = opts.method ?? 'epsilon';
  let factor: number | null = null;
  let built = tested.length >= 2 ? buildArray(tested) : { array: [], steps: [], aux: [], epsRows: [] };
  const firstColumnZero = built.epsRows.length > 0;
  if (firstColumnZero && typeof method === 'object') {
    const a = Q.fromNumber(method.factor > 0 ? method.factor : 1);
    const multiplied = applyFactorMultiplication(tested, a);
    const again = buildArray(multiplied);
    factor = a.toNumber();
    const fm =
      `Instead of ε, multiply the characteristic polynomial by (s + ${fnum(factor, 4)}). This adds one root at s = −${fnum(factor, 4)} in the left half-plane, ` +
      'so the number of right-half-plane roots is unchanged, and usually removes the zero from the first column.' +
      (again.epsRows.length ? ' Here a zero still appears, so ε is used for it.' : '');
    special.push({ kind: 'factor-multiplication', message: fm, cite: '§2.5.4' });
    steps.push({
      kind: 'factor-multiplication',
      title: `Multiply by (s + ${fnum(factor, 4)}) and rebuild the array`,
      formulaTex: `(s + ${fnum(factor, 4)})\\left(${polyTexHigh(tested)}\\right) = ${polyTexHigh(multiplied)}`,
      remark: fm,
      cite: '§2.5.4',
    });
    tested = multiplied;
    built = again;
  }
  steps.push(...built.steps);
  const array = built.array;

  built.epsRows.forEach((ri) =>
    special.push({
      kind: 'first-column-zero',
      power: array[ri].power,
      message: `Row ${sp(array[ri].power)}: zero in the first column replaced by ε; signs read as ε → 0⁺.`,
      cite: '§2.5.4',
    }),
  );

  // auxiliary equations, jω roots, multiple roots
  const auxiliaryEq: AuxEquation[] = built.aux.map((a) => {
    const { roots, repeated } = solveAuxiliaryRoots(a.A);
    return { fromPower: a.fromPower, A: a.A, dA: a.dA, roots, omegas: jwCrossings(roots), repeated };
  });
  built.aux.forEach((a) =>
    special.push({
      kind: 'zero-row',
      power: a.fromPower - 1,
      message: `Row ${sp(a.fromPower - 1)} was all zeros: auxiliary equation from row ${sp(a.fromPower)}, row replaced by dA/ds.`,
      cite: '§2.5.5',
    }),
  );
  auxiliaryEq.forEach((ae) => {
    steps.push({
      kind: 'aux-roots',
      title: 'Roots of the auxiliary equation',
      rows: [array.findIndex((r) => r.power === ae.fromPower)],
      formulaTex: `${polyTexHigh(lowToHigh(ae.A, qdeg(ae.A)))} = 0`,
      workTex: ae.roots.length
        ? `s = ${ae.roots
            .filter((z) => z.im >= 0)
            .map((z) => (Math.abs(z.re) < 1e-9 ? (Math.abs(z.im) < 1e-12 ? '0' : `\\pm j${fnum(z.im, 4)}`) : z.im === 0 ? `\\pm${fnum(Math.abs(z.re), 4)}` : `\\pm${fnum(Math.abs(z.re), 4)} \\pm j${fnum(z.im, 4)}`))
            .filter((x, i, arr) => arr.indexOf(x) === i)
            .join(',\\ ')}`
        : undefined,
      remark: ae.omegas.length
        ? `Purely imaginary roots: the system oscillates at ω = ${ae.omegas.map((w) => fnum(w, 4)).join(', ')} rad/s (jω-axis crossing).` +
          (ae.repeated ? ' These jω roots are repeated, which makes the system unstable (§2.5.7).' : '')
        : 'The auxiliary roots are symmetric about the origin but none is purely imaginary.',
      cite: '§2.5.5',
    });
    if (ae.repeated)
      special.push({
        kind: 'multiple-roots',
        message: 'The auxiliary polynomial has repeated roots on the jω axis. Repeated imaginary roots give responses that grow like t·sin(ωt): unstable.',
        cite: '§2.5.7',
      });
  });

  // §2.5.3 sign changes in the first column
  const firstColumnSigns = array.map((r) => limitSign(r.cells[0] ?? RF0));
  const signChanges = countSignChanges(firstColumnSigns);
  steps.push({
    kind: 'sign-changes',
    title: 'Count the sign changes in the first column',
    rows: array.map((_, i) => i),
    formulaTex: `\\text{first column: } ${array.map((r) => cellTex(r.cells[0] ?? RF0)).join(',\\ ')}`,
    workTex: `\\text{signs: } ${firstColumnSigns.map((s) => (s > 0 ? '+' : s < 0 ? '-' : '0')).join('\\ ')}\\;\\Rightarrow\\; ${signChanges}\\text{ sign change${signChanges === 1 ? '' : 's'}}`,
    remark: `Each sign change in the first column corresponds to one root in the right half-plane${firstColumnZero && method === 'epsilon' ? ' (signs taken as ε → 0⁺)' : ''}.`,
    cite: '§2.5.3',
  });

  // jω roots: from auxiliary equations (simple count via the polynomial's own roots for robustness)
  const allRoots = expandRoots(rootsExact(qtrim(tested.slice().reverse())));
  const tol = (z: Complex): number => 1e-7 * Math.max(1, Math.hypot(z.re, z.im));
  const numRhp = allRoots.filter((z) => z.re > tol(z)).length;
  const numJw = allRoots.filter((z) => Math.abs(z.re) <= tol(z)).length;
  // factor multiplication adds one LHP root; it never changes RHP / jω counts
  const auxJw = auxiliaryEq.reduce((s, a) => s + a.roots.filter((z) => Math.abs(z.re) <= tol(z)).length, 0);
  const jwCount = Math.max(auxJw, numJw) + k;
  const rhpCount = signChanges;
  const repeatedJw = auxiliaryEq.some((a) => a.repeated) || k > 1;
  const sf = squareFree(qtrim(tested.slice().reverse()));
  const multipleJwNumeric = sf.some((f) => f.mult > 1 && rootsExact(f.f).some((r) => Math.abs(r.z.re) < 1e-9));
  if (multipleJwNumeric && !special.some((s) => s.kind === 'multiple-roots'))
    special.push({ kind: 'multiple-roots', message: 'The polynomial has a repeated root on the jω axis: unstable.', cite: '§2.5.7' });
  const stable: Verdict = rhpCount > 0 || repeatedJw || multipleJwNumeric ? 'unstable' : jwCount > 0 ? 'marginal' : 'stable';
  const verdictText =
    stable === 'stable'
      ? 'No sign changes and no roots on the jω axis: all roots are in the left half-plane. The system is stable.'
      : stable === 'marginal'
        ? `No roots in the right half-plane, but ${jwCount} root${jwCount === 1 ? '' : 's'} on the jω axis (simple): the system is marginally stable.`
        : `${rhpCount} root${rhpCount === 1 ? '' : 's'} in the right half-plane${repeatedJw || multipleJwNumeric ? ' and/or repeated jω roots' : ''}: the system is unstable.`;
  steps.push({ kind: 'verdict', title: 'Verdict', remark: verdictText, cite: '§2.5.3' });

  const jw = auxiliaryEq.flatMap((a) => a.omegas);
  const jwCrossList = [...new Set(jw.map((w) => w.toPrecision(12)))].map(Number).sort((a, b) => a - b);
  return {
    input,
    tested,
    originRoots: k,
    factor,
    degree: tested.length - 1,
    array,
    firstColumnSigns,
    signChanges,
    rhpCount,
    jwCount,
    stable,
    auxiliaryEq,
    jwCrossings: jwCrossList,
    specialCases: special,
    steps,
    firstColumnZero,
    method,
    check: {
      rhp: numRhp,
      jw: numJw + k,
      lhp: allRoots.length - numRhp - numJw,
      agrees: numRhp === rhpCount,
      roots: allRoots,
    },
  };
}

