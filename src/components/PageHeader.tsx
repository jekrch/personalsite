import { useState, useEffect, lazy, Suspense } from 'react';
import { Container } from 'reactstrap';
import { arrivedByTransition } from '../utils/routeTransition';

// Lazy so matter-js (~80 KB) stays out of the main bundle; while the flag below
// is off it's never fetched at all.
const WaterFlush = lazy(() => import('./WaterFlush'));

// Scattering-particles animation in the header bar. Disabled for now; flip to
// true to bring it back.
const SHOW_WATER_FLUSH = false;

interface PageHeaderProps {
  mainLink: string,
  mainLinkText: string,
  githubLink: string,
  githubText: string,
  // year the project started; omit to hide the timeline
  startYear?: number,
  // omit for ongoing projects ("present")
  endYear?: number
}

const PageHeader = ({ mainLink, mainLinkText, githubLink, githubText, startYear, endYear }: PageHeaderProps) => {
  // Arriving through a view transition, the header is already in place (its
  // link is what the home carousel's caption morphs into), so no slide-in
  const [isVisible, setIsVisible] = useState(arrivedByTransition);

  useEffect(() => {
    // trigger animation shortly after component mounts
    const timer = setTimeout(() => {
      setIsVisible(true);
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  return (
    <div data-vt-bar="" className="border-t border-b border-jk-teal bg-raised py-[1em] mb-6 relative w-screen left-1/2 -translate-x-1/2 -mt-[1.3em] overflow-hidden">
      {SHOW_WATER_FLUSH && (
        <Suspense fallback={null}>
          <WaterFlush delayMs={1000} particleCount={10} />
        </Suspense>
      )}
      <Container data-vt-bar-content="" style={{ fontFamily: "helvetica", fontSize: 14 }} className="items-center">
        <div className="flex items-center justify-center">
          <div className="flex items-center gap-2 mr-3">
            <div className="flex items-center justify-center">
              <div className={`
                w-[8px] h-[8px] bg-jk-accent opacity-20 rotate-45
                transform transition-all duration-500 ease-out
                ${isVisible ? 'translate-x-0 opacity-20' : '-translate-x-full opacity-0'}
              `}/> 
            </div>
            <div className="flex items-center justify-center">
              <div className={`
                w-[10px] h-[10px] bg-jk-accent opacity-40 rotate-45
                transform transition-all duration-500 ease-out
                ${isVisible ? 'translate-x-0 opacity-40' : '-translate-x-full opacity-0'}
              `}/> 
            </div>
            <div className="flex items-center justify-center">
              <div className={`
                w-[12px] h-[12px] bg-jk-accent opacity-20 rotate-45
                transform transition-all duration-500 ease-out
                ${isVisible ? 'translate-x-0 opacity-60' : '-translate-x-full opacity-0'}
              `}/> 
            </div>
          </div>
          <a
            href={mainLink}
            data-vt-text={mainLinkText}
            target="_blank"
            rel="noopener noreferrer"
            className={`
              text-link text-base mr-3 hover:shadow-sm
              transform transition-all duration-500 ease-out
              ${isVisible ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'}
            `}>
            {mainLinkText}
          </a>
          {githubLink && (
            <a
              href={githubLink}
              target="_blank"
              rel="noopener noreferrer"
              className={`
                text-link text-xs
                transform transition-all duration-500 ease-out delay-200
                ${isVisible ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'}
              `}>
              {githubText || '(github)'}
            </a>
          )}
          {startYear && (
            <span
              className={`
                flex items-center text-xs text-jk-accent tabular-nums whitespace-nowrap
                transform transition-all duration-500 ease-out delay-300
                ${isVisible ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'}
              `}>
              <span aria-hidden="true" className="w-px h-3 bg-jk-accent opacity-30 mx-3" />
              {endYear === undefined
                ? `Since ${startYear}`
                : startYear === endYear ? startYear : `${startYear}–${endYear}`}
            </span>
          )}
        </div>
      </Container>
    </div>
  );
};

export default PageHeader;