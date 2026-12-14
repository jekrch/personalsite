import { Container, createRoot } from 'react-dom/client';
import AppNavbar from "./components/AppNavbar"
import SocialIconBar from "./components/SocialIconBar"
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import "./App.css"
import GeometricBackground from './components/GeometricBackground';
import PageTransition from './components/PageTransition';
import RouteMeta from './components/RouteMeta';
import { pages } from './routes';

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

const rootElement = document.getElementById('root') as Container;
const root = createRoot(rootElement);

root.render(
  <Router>
    <RouteMeta />
    <div className="bg-dark pb-[2em] min-h-screen h-full relative app-wrapper bg-white">
      <GeometricBackground />
      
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