import type { ReactNode } from 'react';
import { hrefFor, navigate, type Route } from '../lib/router';
import { Logo } from './SiteFooter';

/** Shared site header with the module navigation (Root Locus | Routh-Hurwitz). */
export function SiteHeader({ active, children }: { active: Route; children?: ReactNode }) {
  const tabs: Array<{ id: Route; label: string }> = [
    { id: 'root-locus', label: 'Root Locus' },
    { id: 'routh', label: 'Routh-Hurwitz' },
  ];
  return (
    <header className="relative border-b-[3px] border-[#1b7a43] bg-[#0f2347] text-white shadow-[0_4px_18px_rgba(10,23,48,0.35)]">
      <div className="mx-auto flex max-w-[1880px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 sm:px-6">
        <Logo size={46} id="rl-head" />
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-tight sm:text-[24px]">Root Locus Studio</h1>
          <p className="mt-0.5 text-[13px] text-slate-300">
            Developed by <span className="font-semibold text-white">Kaleem Ullah</span>
            <span className="ml-1.5 rounded border border-white/20 px-1.5 py-px text-[11.5px] font-medium text-slate-200">CE-45 A</span>
          </p>
        </div>
        <nav aria-label="Modules" className="no-print flex gap-1 rounded-lg bg-white/[0.06] p-1">
          {tabs.map((t) => (
            <a
              key={t.id}
              href={hrefFor(t.id)}
              aria-current={active === t.id ? 'page' : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                if (active !== t.id) navigate(t.id);
              }}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                active === t.id ? 'bg-white text-[#0f2347] shadow' : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.label}
            </a>
          ))}
        </nav>
        {children && <div className="no-print ml-auto flex flex-wrap gap-2">{children}</div>}
      </div>
    </header>
  );
}
