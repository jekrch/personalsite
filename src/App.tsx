import { Container, createRoot } from 'react-dom/client';
import AppNavbar from "./components/AppNavbar"
import SocialIconBar from "./components/SocialIconBar"
import { unstable_HistoryRouter as Router, Routes, Route } from 'react-router'
import { UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router'
import "./App.css"
import GeometricBackground from './components/GeometricBackground';
import PageTransition from './components/PageTransition';
import RouteMeta from './components/RouteMeta';
import { pages } from './routes';
import { transitionRoute } from './utils/routeTransition';

// The site used HashRouter until 2026-11, so links to it in the wild look like
// /#plantyj or /#/plantyj. Move those onto the real path before routing.
// Only known slugs, so an in-page anchor can never be mistaken for a route.
const legacy = window.location.pathname === "/" && window.location.hash.match(/^#\/?([\w-]*)\/?$/);
if (legacy && legacy[1] in pages) {
  window.history.replaceState(null, "", `/${legacy[1]}${window.location.search}`);
}

// Each deploy replaces the hashed chunks and gh-pages deletes the old ones, so a
// tab opened before a deploy (or a page GitHub's CDN still has cached) asks for
// lazy chunks that are gone, mermaid's among them. Reload once onto the new
// build; the timestamp stops a reload loop if the chunk is missing for real.
window.addEventListener('vite:preloadError', () => {
  const key = 'jk:chunk-reload';
  try {
    if (Date.now() - Number(sessionStorage.getItem(key)) < 30_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
});

// BrowserRouter's own history, with every location change (links, the navbar,
// back and forward) passed through transitionRoute, which animates the swap
// between pages and handles their scroll.
const history = createBrowserHistory({ v5Compat: true });
const listen = history.listen.bind(history);
history.listen = (listener) => {
  let current = history.location;
  return listen((update) => {
    const from = current;
    current = update.location;
    transitionRoute(from, update, () => listener(update));
  });
};

const rootElement = document.getElementById('root') as Container;
const root = createRoot(rootElement);

// useTransitions={false}: by default the router wraps updates in React's
// startTransition, which flushSync can't flush. The view transition would then
// capture the old page as the new one, and the real page would pop in after it.
root.render(
  <Router history={history} useTransitions={false}>
    <RouteMeta />
    <div className="bg-dark pb-[2em] min-h-screen h-full relative app-wrapper bg-white">
      <GeometricBackground />
      {/* Carries the band that sweeps across on a page change (vt-sweep in
          App.css). Never visible itself, only its transition group is. */}
      <div aria-hidden data-vt-sweep="" className="absolute left-0 top-0 h-px w-px pointer-events-none" />
      
      <Routes>
        <Route path="*" element={<AppNavbar />} />
      </Routes>
      
      {/* constrained-width routes */}
      <div className="app content-max-width">
        <PageTransition>
          <Routes>
            {Object.entries(pages).map(([slug, Page]) => (
              <Route key={slug} path={`/${slug}`} element={<Page />} />
            ))}
          </Routes>
        </PageTransition>
      </div>
      
      {/* render social bar globally, including on comics-25 */}
      <SocialIconBar />
    </div>
  </Router>
);