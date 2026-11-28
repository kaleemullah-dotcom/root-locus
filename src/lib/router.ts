/**
 * Minimal path router (History API): "/" → Root Locus, "/routh" → Routh-Hurwitz.
 * Works with Vite's base path and Vercel rewrites (see vercel.json).
 */
import { useEffect, useState } from 'react';

export type Route = 'root-locus' | 'routh';

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');

export function routeFromPath(path: string): Route {
  const p = path.startsWith(BASE) ? path.slice(BASE.length) : path;
  return /^\/routh\/?$/.test(p) ? 'routh' : 'root-locus';
}

export function hrefFor(route: Route, hash = ''): string {
  return `${BASE}${route === 'routh' ? '/routh' : '/'}${hash}`;
}

/** Navigate without a page reload; `hash` (e.g. "#tf=…") is passed through for the Root Locus page. */
export function navigate(route: Route, hash = ''): void {
  window.history.pushState(null, '', hrefFor(route, hash));
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname));
  useEffect(() => {
    const on = (): void => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return route;
}
