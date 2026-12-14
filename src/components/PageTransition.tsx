import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { arrivedByTransition } from '../utils/routeTransition';

/**
 * Eases each route's content into place on load and on navigation. Enter-only:
 * a CSS keyframe on the incoming page costs nothing and can't desync from
 * routing the way an exit animation (which keeps the old page mounted) can.
 *
 * Where the browser has view transitions, navigation is animated by
 * utils/routeTransition.ts instead, which finds the page by `data-vt-page`.
 *
 * Keyed on `pathname` so re-navigating to the current page doesn't replay it.
 */
const PageTransition: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();

  return <PageEnter key={pathname}>{children}</PageEnter>;
};

const PageEnter: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // A page that arrives through a view transition has already risen in; its own
  // enter animation would replay underneath and the page would blink. Decided
  // once on mount, so the class can't come back when the transition ends.
  const [enter] = useState(() => !arrivedByTransition());

  return (
    <div className={enter ? 'page-enter' : undefined} data-vt-page="">
      {children}
    </div>
  );
};

export default PageTransition;
