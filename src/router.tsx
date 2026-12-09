// Routes. The landing page is in the main bundle; everything else loads on
// demand and is prefetched when a link is hovered.
import { createRootRoute, createRoute, createRouter, lazyRouteComponent } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { Shell } from './components/Shell.tsx';
import { Landing } from './pages/Landing.tsx';
import { NotFound } from './pages/NotFound.tsx';

const rootRoute = createRootRoute({ component: Shell, notFoundComponent: NotFound });

// Each page arrives with TanStack Query attached, so the landing page never loads it.
const page = (path: string, load: () => Promise<Record<string, unknown>>, name: string) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: lazyRouteComponent(() =>
      Promise.all([load(), import('./data/query.tsx')]).then(([m, q]) => ({
        default: q.withQuery(m[name] as ComponentType),
      })),
    ),
  });

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: Landing }),
  page('/sample', () => import('./pages/YearPage.tsx'), 'SampleYear'),
  page('/sample/receipt', () => import('./pages/ReceiptPage.tsx'), 'SampleReceipt'),
  page('/sample/today', () => import('./pages/TodayPage.tsx'), 'SampleToday'),
  page('/connect', () => import('./pages/Connect.tsx'), 'Connect'),
  page('/app', () => import('./pages/YearPage.tsx'), 'LiveYear'),
  page('/app/sync', () => import('./pages/SyncPage.tsx'), 'SyncPage'),
  page('/app/receipt', () => import('./pages/ReceiptPage.tsx'), 'LiveReceipt'),
  page('/app/today', () => import('./pages/TodayPage.tsx'), 'LiveToday'),
  page('/app/privacy', () => import('./pages/Privacy.tsx'), 'Privacy'),
  page('/engineering', () => import('./pages/Engineering.tsx'), 'Engineering'),
  page('/why', () => import('./pages/Why.tsx'), 'Why'),
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultPreloadDelay: 40,
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
