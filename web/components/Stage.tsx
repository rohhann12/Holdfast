import type { ReactNode } from 'react';

type HeadProps = { title: string; then: string; lead: ReactNode; children: ReactNode };

export function HeroHead({ title, then, lead, children }: HeadProps) {
  return (
    <div className="hero-head">
      <h1>
        {title} <span>{then}</span>
      </h1>
      <p className="lead">{lead}</p>
      {children}
    </div>
  );
}

/** A Mac's screen for the app to sit on. The hero's rope runs over it and under whatever stands on it. */
export function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="stage">
      <div className="display" aria-hidden="true">
        <div className="display-bar">
          <b>Finder</b>
          <span>File</span>
          <span>Edit</span>
          <span>View</span>
        </div>
      </div>
      {children}
    </div>
  );
}
