'use client';

import { type ReactNode, useRef, useState } from 'react';

import { hang, type Point } from '../lib/rope.ts';
import { MacDemo } from './MacDemo.tsx';
import { MAC_SLACK, MAC_WIDTH, macEdgeY } from './MacPopover.tsx';
import { Rope } from './Rope.tsx';
import { Stage } from './Stage.tsx';
import { useDemoSession } from './useDemoSession.ts';
import { useIsomorphicLayoutEffect, useSpring } from './useSpring.ts';

const JOBS = [
  { name: 'Big download', minutes: 15, app: 'Downloads', file: 'field-recordings.zip', at: '4.1 of 5.2 GB', done: 0.79 },
  { name: 'Video export', minutes: 60, app: 'Export', file: 'summer-film.mov', at: 'Frame 9,120 of 21,600', done: 0.42 },
  { name: 'Test run', minutes: 120, app: 'Terminal', file: 'npm test', at: '318 of 1,204 passed', done: 0.26 },
  { name: 'Coding agent', minutes: 240, app: 'Terminal', file: 'Working through the list', at: 'Task 3 of 11', done: 0.27 },
  { name: 'Overnight render', minutes: 480, app: 'Render', file: 'harbour-scene', at: 'Frame 64 of 900', done: 0.07 },
];

type Anchors = { width: number; height: number; left: Point; right: Point };

/** The free Mac timer alone. Picking a job starts the length that suits it. */
export function MacHero({ children }: { children: ReactNode }) {
  const session = useDemoSession();
  const { held } = session;
  const [chosen, setChosen] = useState(1);
  const [anchors, setAnchors] = useState<Anchors | null>(null);
  const hero = useRef<HTMLElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const slack = useSpring(held ? 0 : 1, 520, held ? 13 : 30);
  const job = JOBS[chosen];

  useIsomorphicLayoutEffect(() => {
    const measure = () => {
      if (!hero.current || !line.current) return;
      const box = hero.current.getBoundingClientRect();
      const mac = line.current.getBoundingClientRect();
      const y = mac.top - box.top + macEdgeY(held ? 0 : MAC_SLACK) * (mac.width / MAC_WIDTH);
      setAnchors({
        width: box.width,
        height: box.height,
        left: [mac.left - box.left + 2, y],
        right: [mac.right - box.left - 2, y],
      });
    };
    measure();
    void document.fonts.ready.then(measure);
    const observer = new ResizeObserver(measure);
    if (hero.current) observer.observe(hero.current);
    return () => observer.disconnect();
  }, [held]);

  const slope = slack * ((MAC_SLACK * 4) / MAC_WIDTH);
  return (
    <section
      ref={hero}
      className="hero mac-hero"
      data-held={held || undefined}
      style={
        anchors
          ? { ['--fx' as string]: `${(anchors.left[0] + anchors.right[0]) / 2}px`, ['--fy' as string]: `${anchors.left[1]}px` }
          : undefined
      }
    >
      <div className="flood" />
      {anchors && (
        <svg className="hero-line" width={anchors.width} height={anchors.height} viewBox={`0 0 ${anchors.width} ${anchors.height}`} aria-hidden="true">
          <Rope points={hang(slack, [-20, anchors.left[1]], anchors.left, 0, slope)} width={10} />
          <Rope points={hang(slack, anchors.right, [anchors.width + 20, anchors.right[1]], -slope, 0)} width={10} color="var(--rope-rest)" />
        </svg>
      )}
      <div className="hero-grid">
        {children}
        <div className="jobs" role="group" aria-label="Try it with a job">
          {JOBS.map(({ name, minutes }, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={i === chosen}
              onClick={() => {
                setChosen(i);
                session.hold(minutes);
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <Stage>
          <div className="job">
            <div className="disk-bar"><i /><i /><i /><b>{job.app}</b></div>
            <div>
              <b>{job.file}</b>
              <div className="job-bar"><i style={{ width: `${job.done * 100}%` }} /></div>
              <p>{job.at}</p>
              <p className="job-state">{held ? `Your Mac stays up for it until ${session.until}.` : 'If your Mac idles to sleep, this stops.'}</p>
            </div>
          </div>
          <MacDemo session={session} idle="This Mac sleeps when idle" slack={slack} line={line}>
            <div className="pop-option">
              <span>
                <b>Phone control isn’t in this version</b>
                The timer on this Mac is free
              </span>
            </div>
          </MacDemo>
        </Stage>
        <p className="demo-note">A working demo. It doesn’t touch your Mac.</p>
      </div>
    </section>
  );
}
