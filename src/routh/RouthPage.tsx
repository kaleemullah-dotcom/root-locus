/**
 * Routh-Hurwitz module: input panel, Routh array with first-column highlight, step-by-step
 * walkthrough with SVG arrows, special cases (ε / factor multiplication, row of zeros),
 * auxiliary equation & jω crossings, cross-link to the Root Locus page and a rules summary.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { Tex, MathText } from '../components/Tex';
import { fnum } from '../engine/latex';
import { Q } from '../engine/rational';
import { solveTF } from '../engine/solve';
import {
  cellName,
  cellTex,
  parseCharacteristic,
  polyTexHigh,
  routhHurwitz,
  type FirstZeroMethod,
  type RouthResult,
  type Step,
} from '../engine/routhHurwitz';
import { navigate } from '../lib/router';

interface Example {
  label: string;
  value: string;
}
const EXAMPLES: Example[] = [
  { label: 's³ + s² + 2s + 8 — standard case, 2 RHP roots', value: 's^3 + s^2 + 2s + 8' },
  { label: 's⁴ + s³ + 2s² + 2s + 3 — zero in the first column (§2.5.4)', value: 's^4 + s^3 + 2s^2 + 2s + 3' },
  { label: 's⁵ + s⁴ + 2s³ + 2s² + 3s + 5 — first-column zero at row s³ (§2.5.4)', value: 's^5 + s^4 + 2s^3 + 2s^2 + 3s + 5' },
  { label: 's⁴ + 6s³ + 11s² + 6s — root at the origin (§2.5.6)', value: '[1, 6, 11, 6, 0]' },
  { label: 's³ + 9s² + 20s + 180 — row of zeros; Root Locus class example at K = 180', value: 's^3 + 9s^2 + 20s + 180' },
  { label: 's⁵ + 2s⁴ + 24s³ + 48s² − 25s − 50 — row of zeros (§2.5.5)', value: 's^5 + 2s^4 + 24s^3 + 48s^2 - 25s - 50' },
  { label: 's⁴ + 2s² + 1 — repeated jω roots (§2.5.7)', value: 's^4 + 2s^2 + 1' },
  { label: 's³ + 6s² + 11s + 6 — stable', value: 's^3 + 6s^2 + 11s + 6' },
];

type Mode = 'full' | 'step';

/** Plain polynomial string (for the Root Locus link) from HIGH → LOW coefficients. */
function polyPlain(c: Q[]): string {
  const n = c.length - 1;
  const parts: string[] = [];
  c.forEach((q, i) => {
    if (q.isZero()) return;
    const p = n - i;
    const v = q.toNumber();
    const a = Math.abs(v);
    const num = String(+a.toPrecision(12));
    const body = p === 0 ? num : `${num === '1' ? '' : num}s${p > 1 ? `^${p}` : ''}`;
    parts.push(parts.length === 0 ? (v < 0 ? '-' : '') + body : (v < 0 ? '-' : '+') + body);
  });
  return parts.join('');
}

const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm';
const verdictStyle = {
  stable: 'bg-green-100 text-green-800 border-green-300',
  marginal: 'bg-amber-100 text-amber-800 border-amber-300',
  unstable: 'bg-red-100 text-red-800 border-red-300',
} as const;

export default function RouthPage() {
  const [text, setText] = useState(EXAMPLES[0].value);
  const [submitted, setSubmitted] = useState(EXAMPLES[0].value);
  const [method, setMethod] = useState<FirstZeroMethod>('epsilon');
  const [factorA, setFactorA] = useState('1');
  const [mode, setMode] = useState<Mode>('full');
  const [step, setStep] = useState(0);

  useEffect(() => {
    document.title = 'Routh-Hurwitz · Root Locus Studio';
    return () => {
      document.title = 'Root Locus Studio';
    };
  }, []);

  const parsed = useMemo(() => {
    try {
      return { coeffs: parseCharacteristic(submitted), error: null as string | null };
    } catch (e) {
      return { coeffs: null, error: (e as Error).message };
    }
  }, [submitted]);
  const preview = useMemo(() => {
    try {
      return polyTexHigh(parseCharacteristic(text)) + ' = 0';
    } catch {
      return null;
    }
  }, [text]);
  const res: RouthResult | null = useMemo(() => {
    if (!parsed.coeffs) return null;
    try {
      return routhHurwitz(parsed.coeffs, { method });
    } catch {
      return null;
    }
  }, [parsed, method]);

  useEffect(() => setStep(0), [res, mode]);

  const solve = (): void => {
    setSubmitted(text);
    setMethod('epsilon');
  };
  const total = res?.steps.length ?? 0;
  const cur: Step | null = res && mode === 'step' ? res.steps[Math.min(step, total - 1)] : null;
  const atChoice = cur?.kind === 'first-column-zero';

  // keyboard: ← → to step (not while typing)
  useEffect(() => {
    if (mode !== 'step') return;
    const on = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement;
      if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if (e.key === 'ArrowRight') setStep((s) => Math.min(total - 1, s + 1));
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [mode, total]);

  // cross-link with the Root Locus page: c₀ read as the gain of G(s) = K / D(s)
  const crossLink = useMemo(() => {
    if (!res || res.jwCrossings.length === 0) return null;
    const c = res.input;
    const c0 = c[c.length - 1];
    if (c0.sign() <= 0 || c.length < 3) return null;
    const D = [...c.slice(0, -1), Q.ZERO];
    const den = polyPlain(D);
    try {
      const rl = solveTF({ mode: 'nd', num: '1', den }, { heavy: false });
      const k = c0.toNumber();
      const hit = rl.cross.crossings.find((x) => Math.abs(x.K - k) <= 1e-6 * Math.max(1, k));
      return hit ? { K: hit.K, omega: hit.omega, den } : null;
    } catch {
      return null;
    }
  }, [res]);

  return (
    <div className="min-h-screen">
      <SiteHeader active="routh" />
      <div className="mx-auto grid max-w-[1880px] grid-cols-[minmax(0,1fr)] gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        {/* ------------------------------------------------ input */}
        <aside className={`${card} lg:sticky lg:top-4`} aria-label="Input">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              solve();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="rh-examples" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Textbook examples
              </label>
              <select
                id="rh-examples"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
                value=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  setText(e.target.value);
                  setSubmitted(e.target.value);
                  setMethod('epsilon');
                }}
              >
                <option value="">— choose an example —</option>
                {EXAMPLES.map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rh-eq" className="mb-1 block text-sm font-medium text-slate-700">
                Characteristic equation
              </label>
              <input
                id="rh-eq"
                value={text}
                onChange={(e) => setText(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-[15px] shadow-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
                aria-describedby="rh-help"
              />
              <p id="rh-help" className="mt-1.5 text-[12px] leading-relaxed text-slate-600">
                Coefficients from the highest power, e.g. <code className="rounded bg-slate-100 px-1">[1, 6, 11, 6, 0]</code> or{' '}
                <code className="rounded bg-slate-100 px-1">1 6 11 6 0</code>, or an expression such as{' '}
                <code className="rounded bg-slate-100 px-1">s^3 + s^2 + 2s + 8</code>. Press Enter to solve.
              </p>
            </div>
            <div className="min-h-[52px] rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2" aria-live="polite">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Preview</div>
              {preview ? (
                <div className="overflow-x-auto py-1">
                  <Tex tex={preview} />
                </div>
              ) : (
                <p className="text-sm text-red-700">⚠ Not a valid polynomial yet.</p>
              )}
            </div>
            <div role="radiogroup" aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
              {(
                [
                  ['full', 'Full Solution'],
                  ['step', 'Step-by-Step'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={mode === id}
                  onClick={() => {
                    setSubmitted(text);
                    setMode(id);
                  }}
                  className={`rounded-md px-2 py-1.5 font-semibold ${mode === id ? 'bg-white text-navy shadow' : 'text-slate-600 hover:text-navy'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="submit" className="w-full rounded-md bg-navy px-4 py-2.5 font-semibold text-white shadow hover:bg-navy-600">
              Solve
            </button>
            {parsed.error && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm font-medium text-red-800">
                ⚠ {parsed.error}
              </p>
            )}
            <fieldset className="rounded-md border border-slate-200 p-3 text-[13px]">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-600">First-column zero (§2.5.4)</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="fz" checked={method === 'epsilon'} onChange={() => setMethod('epsilon')} /> ε-method (ε → 0⁺)
              </label>
              <label className="mt-1 flex flex-wrap items-center gap-2">
                <input type="radio" name="fz" checked={typeof method === 'object'} onChange={() => setMethod({ factor: Math.max(0.001, Number(factorA) || 1) })} />
                Multiply by (s +
                <input
                  aria-label="factor a"
                  value={factorA}
                  onChange={(e) => {
                    setFactorA(e.target.value);
                    if (typeof method === 'object') setMethod({ factor: Math.max(0.001, Number(e.target.value) || 1) });
                  }}
                  className="w-14 rounded border border-slate-300 px-1.5 py-0.5 font-mono"
                />
                )
              </label>
              <p className="mt-1.5 text-[12px] text-slate-600">Used only when a zero appears in the first column.</p>
            </fieldset>
          </form>
        </aside>

        {/* ------------------------------------------------ output */}
        <main className="min-w-0 space-y-4">
          {res && (
            <>
              {/* equation only */}
              <section className={`${card} py-5`} aria-labelledby="rh-eqn">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Characteristic equation</div>
                <h2 id="rh-eqn" className="mt-1 overflow-x-auto text-[22px]">
                  <Tex tex={`${polyTexHigh(res.input)} = 0`} />
                </h2>
              </section>

              {res.firstColumnZero && (
                <section className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-[13.5px]" aria-label="First-column zero">
                  <h3 className="font-semibold text-orange-900">Zero in the first column — choose a method (§2.5.4)</h3>
                  <p className="mt-1 text-orange-900">
                    The first element of a row is zero while the rest of the row is not. Either replace it by a small ε &gt; 0 and read the signs as ε → 0⁺,
                    or multiply the polynomial by a factor (s + a) with a &gt; 0, which adds a left-half-plane root and leaves the RHP count unchanged.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setMethod('epsilon')}
                      aria-pressed={method === 'epsilon'}
                      className={`rounded-md px-3 py-1.5 font-semibold ${method === 'epsilon' ? 'bg-navy text-white' : 'border border-navy text-navy'}`}
                    >
                      ε-method
                    </button>
                    <button
                      type="button"
                      onClick={() => setMethod({ factor: Math.max(0.001, Number(factorA) || 1) })}
                      aria-pressed={typeof method === 'object'}
                      className={`rounded-md px-3 py-1.5 font-semibold ${typeof method === 'object' ? 'bg-navy text-white' : 'border border-navy text-navy'}`}
                    >
                      Multiply by (s + {Number(factorA) || 1})
                    </button>
                  </div>
                </section>
              )}

              {/* Routh array (left) + calculation / special cases (right) */}
              <section className={card} aria-labelledby="rh-array">
                <div className="mb-3 flex flex-wrap items-baseline gap-2">
                  <h2 id="rh-array" className="text-lg font-semibold">
                    Routh array
                  </h2>
                  {res.factor !== null && (
                    <span className="text-[13px] text-slate-600">
                      for <Tex tex={`(s + ${fnum(res.factor, 4)})\\,(\\ldots) = ${polyTexHigh(res.tested)}`} />
                    </span>
                  )}
                  {res.originRoots > 0 && res.factor === null && (
                    <span className="text-[13px] text-slate-600">
                      for <Tex tex={`${polyTexHigh(res.tested)}`} /> (after removing s{res.originRoots > 1 ? `^${res.originRoots}` : ''})
                    </span>
                  )}
                </div>
                <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(340px,440px)] xl:items-start">
                  <RouthTable res={res} mode={mode} step={step} />
                  <div className="min-w-0 space-y-3">
                    {mode === 'step' && cur ? (
                      <StepPanel
                        step={cur}
                        index={step}
                        total={total}
                        onPrev={() => setStep((s) => Math.max(0, s - 1))}
                        onNext={() => setStep((s) => Math.min(total - 1, s + 1))}
                        onReset={() => setStep(0)}
                        choice={
                          atChoice ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button type="button" className="rounded-md bg-navy px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setStep((s) => s + 1)}>
                                Continue with ε
                              </button>
                              <button type="button" className="rounded-md border border-navy px-3 py-1.5 text-sm font-semibold text-navy" onClick={() => setMethod({ factor: Math.max(0.001, Number(factorA) || 1) })}>
                                Multiply by (s + {Number(factorA) || 1}) instead
                              </button>
                            </div>
                          ) : null
                        }
                      />
                    ) : (
                      <>
                        {res.specialCases.length > 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                            <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-600">Special cases</h3>
                            <ul className="space-y-2 text-[13px]">
                              {res.specialCases.map((c, i) => (
                                <li key={i} className="flex gap-2.5">
                                  <span className="h-fit shrink-0 rounded bg-navy px-1.5 py-0.5 text-[10.5px] font-semibold text-white">{c.cite}</span>
                                  <span className="leading-snug">{c.message}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-[13px] text-slate-600">
                            No special cases: the array was built directly (§2.5.2).
                          </div>
                        )}
                        {res.auxiliaryEq.length > 0 && (
                          <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-[13.5px]">
                            <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-violet-900">Auxiliary equation · §2.5.5</h3>
                            {res.auxiliaryEq.map((a, i) => (
                              <div key={i} className="space-y-1.5">
                                <div className="overflow-x-auto">
                                  <Tex tex={`A(s) = ${polyTexHigh(lowHigh(a.A))} = 0`} />
                                  <span className="ml-1 text-[12px] text-slate-600">(row s{String(a.fromPower).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')})</span>
                                </div>
                                <div className="overflow-x-auto">
                                  <Tex tex={`\\dfrac{dA}{ds} = ${polyTexHigh(lowHigh(a.dA))}`} />
                                </div>
                                <div className="overflow-x-auto">
                                  Roots:{' '}
                                  <Tex
                                    tex={a.roots
                                      .filter((z) => z.im >= 0)
                                      .map((z) => (Math.abs(z.re) < 1e-9 ? (z.im === 0 ? '0' : `\\pm j${fnum(z.im, 4)}`) : z.im === 0 ? `\\pm ${fnum(Math.abs(z.re), 4)}` : `\\pm ${fnum(Math.abs(z.re), 4)} \\pm j${fnum(z.im, 4)}`))
                                      .filter((x, k, arr) => arr.indexOf(x) === k)
                                      .join(',\\ ')}
                                  />
                                </div>
                              </div>
                            ))}
                            {res.jwCrossings.length > 0 && (
                              <p className="mt-2.5 rounded-md bg-white px-3 py-2 text-[14.5px] font-semibold text-violet-900 shadow-sm">
                                jω crossing: <Tex tex={`\\omega = ${res.jwCrossings.map((w) => fnum(w, 4)).join(',\\ ')}\\ \\text{rad/s}`} />
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </section>

              {crossLink && (
                <section className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-[14px]" aria-label="Root Locus cross-link">
                  <p className="text-emerald-900">
                    <strong>This matches the jω crossing on the Root Locus page</strong> for{' '}
                    <Tex tex={`G(s)H(s) = \\dfrac{K}{${polyTexHigh(res.input.slice(0, -1).concat([Q.ZERO]))}}`} /> at{' '}
                    <strong>
                      ω ≈ {fnum(crossLink.omega, 3)} rad/s, K = {fnum(crossLink.K, 3)}
                    </strong>{' '}
                    (the constant term is read as the gain K).
                  </p>
                  <button
                    type="button"
                    className="mt-2 rounded-md bg-[#1b7a43] px-3.5 py-2 text-sm font-semibold text-white shadow hover:bg-[#166638]"
                    onClick={() => navigate('root-locus', `#tf=${encodeURIComponent(`K/(${crossLink.den})`)}`)}
                  >
                    Open in Root Locus →
                  </button>
                </section>
              )}

              {/* results, just before the rules summary */}
              <section className={card} aria-labelledby="rh-verdict">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 id="rh-verdict" className="text-lg font-semibold">
                    Stability result
                  </h2>
                  <span className={`ml-auto rounded-full border px-3 py-1 text-sm font-bold ${verdictStyle[res.stable]}`} role="status">
                    {res.stable === 'stable' ? '● Stable' : res.stable === 'marginal' ? '◐ Marginally Stable' : '▲ Unstable'}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                  {[
                    ['RHP roots', String(res.rhpCount)],
                    ['Sign changes', String(res.signChanges)],
                    ['Roots on jω axis', String(res.jwCount)],
                    ['Order tested', String(res.degree)],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
                      <dt className="text-slate-600">{k}</dt>
                      <dd className="num text-lg font-semibold text-navy">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-[12px] text-slate-600">
                  Independent check (numerical roots): {res.check.rhp} in the RHP, {res.check.jw} on the jω axis, {res.check.lhp} in the LHP —{' '}
                  <strong className={res.check.agrees ? 'text-green-800' : 'text-red-700'}>{res.check.agrees ? 'agrees with the Routh test' : 'mismatch'}</strong>.
                </p>
              </section>

              <RulesSummary res={res} />
            </>
          )}
          {!res && !parsed.error && <div className={card}>Enter a characteristic equation and press Solve.</div>}
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}

const lowHigh = (p: readonly Q[]): Q[] => p.slice().reverse();

// ====================================================================== Routh table + arrows

function RouthTable({ res, mode, step }: { res: RouthResult; mode: Mode; step: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const width = Math.max(...res.array.map((r) => r.cells.length));
  const steps = res.steps;
  const cur = mode === 'step' ? steps[Math.min(step, steps.length - 1)] : null;

  // when each cell becomes visible in step mode, and when special replacements happen
  const reveal = useMemo(() => {
    const at = new Map<string, number>();
    const derivAt = new Map<number, number>();
    const epsAt = new Map<number, number>();
    steps.forEach((s, i) => {
      if (s.kind === 'fill-row' && s.rows) s.rows.forEach((r) => res.array[r]?.cells.forEach((_, c) => at.set(`${r}-${c}`, i)));
      if (s.kind === 'compute' && s.target) at.set(`${s.target.row}-${s.target.col}`, i);
      if (s.kind === 'derivative' && s.target) derivAt.set(s.target.row, i);
      if (s.kind === 'first-column-zero' && s.target) epsAt.set(s.target.row, i);
    });
    return { at, derivAt, epsAt };
  }, [steps, res.array]);

  const display = (r: number, c: number): string | null => {
    const row = res.array[r];
    if (c >= row.cells.length) return null;
    if (mode === 'full') return cellTex(row.cells[c]);
    const shownAt = reveal.at.get(`${r}-${c}`);
    if (shownAt === undefined || shownAt > step) return null;
    const d = reveal.derivAt.get(r);
    if (d !== undefined && step < d) return '0';
    const e = reveal.epsAt.get(r);
    if (c === 0 && e !== undefined && step < e) return '0';
    return cellTex(row.cells[c]);
  };

  // ---- rings around the source cells, a highlighted ring on the target, curved arrows between them
  const recompute = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap || !cur?.target) {
      setOverlay(null);
      return;
    }
    const box = wrap.getBoundingClientRect();
    const rectOf = (r: number, c: number): Rect | null => {
      const el = wrap.querySelector<HTMLElement>(`[data-cell="${r}-${c}"]`);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left - box.left, y: b.top - box.top, w: b.width, h: b.height };
    };
    const t = rectOf(cur.target.row, cur.target.col);
    if (!t) return setOverlay(null);
    const sources: Overlay['sources'] = [];
    (cur.sources ?? []).forEach((s) => {
      const r = rectOf(s.row, s.col);
      if (!r) return;
      if (sources.some((o) => o.r.x === r.x && o.r.y === r.y)) return;
      sources.push({ r, pivot: s.col === 0, name: plainName(cellName(s.row, s.col)) });
    });
    setOverlay({ w: box.width, h: box.height, target: t, sources });
  }, [cur]);
  useLayoutEffect(() => {
    recompute();
  }, [recompute, step, mode]);
  useEffect(() => {
    const ro = new ResizeObserver(() => recompute());
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [recompute]);

  const isTarget = (r: number, c: number): boolean => !!cur?.target && cur.target.row === r && cur.target.col === c;
  const rowHi = (r: number): boolean => !!cur?.rows?.includes(r) && !cur.target;
  const signStep = steps.findIndex((s) => s.kind === 'sign-changes');

  return (
    <div className="min-w-0 overflow-x-auto">
      <div ref={wrapRef} className="relative inline-block min-w-full rounded-xl border border-slate-200 bg-gradient-to-b from-white to-slate-50/60 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
        <table className="routh-rh" aria-label="Routh array">
          <thead>
            <tr>
              <th scope="col" className="rowh">
                Row
              </th>
              {Array.from({ length: width }, (_, c) => (
                <th key={c} scope="col" className={c === 0 ? 'first' : ''}>
                  {c === 0 ? 'First column' : `Column ${c + 1}`}
                </th>
              ))}
              <th scope="col" className="signh">
                Sign
              </th>
            </tr>
          </thead>
          <tbody>
            {res.array.map((row, r) => {
              const sign = res.firstColumnSigns[r];
              const signVisible = mode === 'full' || (signStep >= 0 && signStep <= step);
              const prev = res.firstColumnSigns[r - 1];
              const changed = r > 0 && sign !== 0 && prev !== 0 && sign !== prev;
              return (
                <tr key={r} className={rowHi(r) ? 'hi' : ''}>
                  <th scope="row">
                    <span className="pw">
                      <Tex tex={`s^{${row.power}}`} />
                    </span>
                    {row.origin === 'derivative' && <span className="tag">dA/ds</span>}
                    {row.epsilon && <span className="tag">ε</span>}
                  </th>
                  {Array.from({ length: width }, (_, c) => {
                    const v = display(r, c);
                    return (
                      <td key={c} data-cell={`${r}-${c}`} className={`${c === 0 ? 'first' : ''} ${isTarget(r, c) ? 'target' : ''}`}>
                        {v !== null ? <Tex tex={v} /> : null}
                      </td>
                    );
                  })}
                  <td className="sign">
                    {signVisible && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`grid h-6 w-6 place-items-center rounded-full text-[13px] ${sign > 0 ? 'bg-green-100 text-green-800' : sign < 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500'}`}>
                          {sign > 0 ? '+' : sign < 0 ? '−' : '0'}
                        </span>
                        {changed && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-700">sign change</span>}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {overlay && <ArrowOverlay o={overlay} />}
      </div>
      <p className="mt-2 text-[12px] text-slate-600">
        Highlighted: the first column — each sign change in it is one root in the right half-plane (§2.5.3).
        {mode === 'step' && ' Rings mark the entries used; navy = first-column (pivot) entries, green = the other column.'}
      </p>
    </div>
  );
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Overlay {
  w: number;
  h: number;
  target: Rect;
  sources: Array<{ r: Rect; pivot: boolean; name: string }>;
}
const SUBS = '₀₁₂₃₄₅₆₇₈₉';
/** "a_{12}" → "a₁₂" */
const plainName = (tex: string): string => tex.replace(/_\{(\d+)\}/, (_m, d: string) => d.split('').map((x) => SUBS[Number(x)]).join(''));

/** Point on the ellipse inscribed around rect `r` (with padding), in the direction of (px, py). */
function ellipseEdge(r: Rect, px: number, py: number, pad: number): { x: number; y: number } {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2;
  const rx = r.w / 2 + pad,
    ry = r.h / 2 + pad;
  const dx = px - cx,
    dy = py - cy;
  const k = 1 / Math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) || 1);
  return { x: cx + dx * k, y: cy + dy * k };
}

function ArrowOverlay({ o }: { o: Overlay }) {
  const NAVY = '#1f3b6e',
    GREEN = '#1b7a43';
  const t = o.target;
  const tc = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  let sameIdx = 0;
  return (
    <svg className="pointer-events-none absolute inset-0 overflow-visible" width={o.w} height={o.h} aria-hidden>
      <defs>
        <marker id="rh-head-n" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10L2.6 5z" fill={NAVY} />
        </marker>
        <marker id="rh-head-g" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7.5" markerHeight="7.5" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10L2.6 5z" fill={GREEN} />
        </marker>
        <filter id="rh-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* target ring */}
      <ellipse cx={tc.x} cy={tc.y} rx={t.w / 2 + 5} ry={t.h / 2 + 3} fill="none" stroke={NAVY} strokeWidth={2.6} filter="url(#rh-glow)" className="rh-ring" />
      {o.sources.map((s, i) => {
        const c = { x: s.r.x + s.r.w / 2, y: s.r.y + s.r.h / 2 };
        const col = s.pivot ? NAVY : GREEN;
        // routing: same column → straight parallel arrows down the left part of the column (clear of the
        // centred numbers); source to the right → enter the target from its right; source to the left →
        // elbow (across, then down into the target)
        const same = Math.abs(c.x - tc.x) < 2;
        const k = same ? sameIdx++ : 0;
        let a: { x: number; y: number }, b: { x: number; y: number }, mx: number, my: number;
        if (same) {
          const x = t.x + t.w * (0.2 + 0.12 * k);
          a = { x, y: s.r.y + s.r.h - 3 };
          b = { x, y: t.y + 1 };
          mx = x;
          my = (a.y + b.y) / 2;
        } else {
          const ctrl = c.x > tc.x ? { x: t.x + t.w + 18 + 8 * i, y: (c.y + tc.y) / 2 } : { x: tc.x + ([-0.28, 0.28, -0.08, 0.1][i] ?? 0) * t.w, y: c.y };
          a = ellipseEdge(s.r, ctrl.x, ctrl.y, 4);
          b = ellipseEdge(t, ctrl.x, ctrl.y, 7);
          mx = ctrl.x;
          my = ctrl.y;
        }
        const bx = s.r.x + s.r.w - 4,
          by = s.r.y - 2;
        return (
          <g key={i} className="rh-src" style={{ animationDelay: `${i * 90}ms` }}>
            <ellipse cx={c.x} cy={c.y} rx={s.r.w / 2 + 4} ry={s.r.h / 2 + 2} fill="none" stroke={col} strokeWidth={2} />
            <path d={`M${a.x} ${a.y}Q${mx} ${my} ${b.x} ${b.y}`} fill="none" stroke={col} strokeWidth={1.9} strokeLinecap="round" markerEnd={`url(#${s.pivot ? 'rh-head-n' : 'rh-head-g'})`} className="rh-arrow" />
            <g transform={`translate(${bx} ${by})`}>
              <rect x={-4} y={-11} width={s.name.length * 8.5 + 12} height={20} rx={10} fill={col} stroke="#fff" strokeWidth={1.5} />
              <text x={s.name.length * 4.25 + 2} y={3.5} fontSize={13} fontWeight={700} fill="#fff" textAnchor="middle" fontFamily="Inter, Arial, sans-serif">
                {s.name}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

// ====================================================================== step panel

function StepPanel({
  step,
  index,
  total,
  onPrev,
  onNext,
  onReset,
  choice,
}: {
  step: Step;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onReset: () => void;
  choice: React.ReactNode;
}) {
  return (
    <div className="mt-4 rounded-lg border-2 border-grid bg-white" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 bg-navy px-3 py-2 text-white">
        <span className="text-sm font-semibold">
          Step {index + 1} of {total} · {step.title}
        </span>
        {step.cite && <span className="ml-auto rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-semibold">{step.cite}</span>}
      </div>
      <div className="space-y-2 p-3 text-[14px]">
        {step.formulaTex && (
          <div className="f-red overflow-x-auto">
            <Tex tex={step.formulaTex} display />
          </div>
        )}
        {step.workTex && (
          <div className="overflow-x-auto">
            <Tex tex={step.workTex} display />
          </div>
        )}
        <p className="rounded-md bg-slate-50 p-2 text-[13px] text-slate-700">
          <span className="font-semibold text-slate-800">Remark: </span>
          <MathText text={step.remark} />
        </p>
        {choice}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" onClick={onPrev} disabled={index === 0} className="rounded-md border border-navy px-3 py-1.5 text-sm font-semibold text-navy disabled:opacity-40">
            ← Previous
          </button>
          <button type="button" onClick={onNext} disabled={index >= total - 1} className="rounded-md bg-navy px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            Next Step →
          </button>
          <button type="button" onClick={onReset} className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:text-navy">
            Restart
          </button>
          <span className="ml-auto self-center text-[12px] text-slate-600">Tip: ← → keys</span>
        </div>
      </div>
    </div>
  );
}

// ====================================================================== rules summary

function RulesSummary({ res }: { res: RouthResult }) {
  const first = res.array.map((r) => cellTex(r.cells[0]));
  const signs = res.firstColumnSigns.map((s) => (s > 0 ? '+' : s < 0 ? '-' : '0')).join('\\,');
  const fz = res.specialCases.filter((c) => c.kind === 'first-column-zero');
  const zr = res.specialCases.filter((c) => c.kind === 'zero-row');
  const rows: Array<{ id: string; name: string; formula: string; calc: string; result: string; remark: string }> = [
    {
      id: 'RH1',
      name: 'Coefficient test',
      formula: 'All $a_i$ present and of one sign',
      calc: `$${polyTexHigh(res.input)}$`,
      result: res.specialCases.some((c) => c.kind === 'coefficient-test') ? 'Fails → not all roots in the LHP' : 'Passes (necessary only)',
      remark: '§2.5.1 — a quick necessary condition; the array is still needed for order ≥ 3.',
    },
    {
      id: 'RH2',
      name: 'Array construction',
      formula: '$b_1 = \\dfrac{a_1 a_2 - a_0 a_3}{a_1}$',
      calc: `${res.array.length} rows, $s^{${res.degree}}$ to $s^0$`,
      result: `First column: $${first.join(',\\ ')}$`,
      remark: '§2.5.2 — each entry uses the first column and the next column of the two rows above.',
    },
    {
      id: 'RH3',
      name: 'Sign-change test',
      formula: '# RHP roots = # sign changes in the first column',
      calc: `Signs: $${signs}$`,
      result: `**${res.rhpCount} RHP root${res.rhpCount === 1 ? '' : 's'}**`,
      remark: '§2.5.3 — the first column alone decides stability.',
    },
    {
      id: 'RH4',
      name: 'First-column zero',
      formula: '$0 \\to \\varepsilon,\\ \\varepsilon \\to 0^{+}$ or multiply by $(s + a)$',
      calc: fz.length ? fz.map((c) => c.message).join(' ') : 'Not encountered',
      result: res.firstColumnZero ? (typeof res.method === 'object' ? `Factor $(s + ${fnum(res.method.factor, 4)})$ used` : 'ε-method used') : '—',
      remark: '§2.5.4 — both methods give the same RHP count.',
    },
    {
      id: 'RH5',
      name: 'Row of zeros',
      formula: 'Replace the zero row by $dA/ds$',
      calc: zr.length ? zr.map((c) => c.message).join(' ') : 'Not encountered',
      result: zr.length ? 'Roots symmetric about the origin present' : '—',
      remark: '§2.5.5 — a zero row signals ±jω (or ±σ) root pairs.',
    },
    {
      id: 'RH6',
      name: 'Auxiliary equation',
      formula: '$A(s) = 0 \\Rightarrow s = \\pm j\\omega$',
      calc: res.auxiliaryEq.length ? `$${res.auxiliaryEq.map((a) => `${polyTexHigh(lowHigh(a.A))} = 0`).join(',\\ ')}$` : '—',
      result: res.jwCrossings.length ? `$\\omega = ${res.jwCrossings.map((w) => fnum(w, 4)).join(',\\ ')}$ rad/s` : '—',
      remark: '§2.5.5 — gives the jω-axis crossing (oscillation) frequency.',
    },
    {
      id: 'RH7',
      name: 'Divisor at the origin',
      formula: '$s^k$ divides the polynomial when $a_n = 0$',
      calc: res.originRoots ? `$k = ${res.originRoots}$ removed` : 'Constant term non-zero',
      result: res.originRoots ? `${res.originRoots} root${res.originRoots > 1 ? 's' : ''} at $s = 0$` : '—',
      remark: '§2.5.6 — test the remaining polynomial.',
    },
    {
      id: 'RH8',
      name: 'Multiple roots',
      formula: 'Repeated $j\\omega$ roots ⇒ unstable',
      calc: res.specialCases.some((c) => c.kind === 'multiple-roots') ? 'Repeated jω roots found' : 'None on the jω axis',
      result: res.stable === 'stable' ? '**Stable**' : res.stable === 'marginal' ? '**Marginally stable**' : '**Unstable**',
      remark: '§2.5.7 — simple jω roots: marginal; repeated: unstable.',
    },
  ];
  return (
    <section className={card} aria-labelledby="rh-rules">
      <h2 id="rh-rules" className="mb-1 text-lg font-semibold">
        Routh rules summary
      </h2>
      <p className="mb-3 text-[12.5px] text-slate-600">
        Section references: Stefani, Shahian, Savant &amp; Hostetter, <em>Design of Feedback Control Systems</em>, 4th ed., §2.5 “Stability Testing”.
      </p>
      <div className="overflow-x-auto">
        <table className="rl" style={{ tableLayout: 'auto', minWidth: 760 }}>
          <thead>
            <tr>
              {['Rule #', 'Name', 'Formula', 'Calculations', 'Results', 'Remarks'].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ cursor: 'default' }}>
                <td>
                  <b className="text-navy">{r.id}</b>
                </td>
                <td className="f-blue font-medium">{r.name}</td>
                <td className="f-red">
                  <MathText text={r.formula} />
                </td>
                <td>
                  <MathText text={r.calc} />
                </td>
                <td className="f-blue">
                  <MathText text={r.result} />
                </td>
                <td className="text-[12px] text-slate-700">{r.remark}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
