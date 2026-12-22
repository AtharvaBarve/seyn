import type { JSX as ReactJSX } from 'react';

// dnd-kit 6 references the JSX.Element name that React 19 moved to React.JSX.
declare global {
  namespace JSX {
    type Element = ReactJSX.Element;
    type IntrinsicElements = ReactJSX.IntrinsicElements;
  }
}
