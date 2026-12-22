import type { ReactNode } from 'react';

import { STOP_LABELS } from '../lib/rope.ts';
import { MacLine } from './MacPopover.tsx';
import { PartedRope } from './Rope.tsx';

function Card({ className, title, then, text, children }: { className: string; title: string; then: string; text: string; children: ReactNode }) {
  return (
    <li className={className}>
      <div>
        <h3>
          {title} <span>{then}</span>
        </h3>
        <p>{text}</p>
      </div>
      <div className="crop" aria-hidden="true">{children}</div>
    </li>
  );
}

/** What the free timer does, each point beside the piece of the app that does it. */
export function Basics() {
  return (
    <section id="timer" className="basics">
      <div className="wrap">
        <h2>
          Ready today. <span>On your Mac.</span>
        </h2>
        <ul>
          <Card className="pick calm" title="Six knots." then="Pick one." text="15 minutes to 8 hours. The session starts as you click.">
            <MacLine fraction={4 / 6} sag={14}>
              {STOP_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </MacLine>
          </Card>
          <Card className="glance night" title="Time left," then="at a glance." text="It counts down in your menu bar, so you never have to open anything.">
            <div className="glance-bar">
              <svg viewBox="0 0 24 18">
                <path d="M.5 9h23" />
                <circle cx={12} cy={9} r={7.25} />
              </svg>
              47m
            </div>
          </Card>
          <Card className="dark calm" title="Screen off." then="Work on." text="The display can go dark and lock while the job runs. Want it lit? Flip the switch.">
            <div className="pop-option">
              Keep the screen on too
              <input type="checkbox" tabIndex={-1} readOnly />
            </div>
          </Card>
          <Card className="extend held" title="Running late?" then="Add an hour." text="Add time while it runs, or end it early.">
            <div className="pop-row">
              <span className="pop-button">+15m</span>
              <span className="pop-button">+30m</span>
              <span className="pop-button">+1h</span>
            </div>
            <span className="pop-button solid">End session</span>
          </Card>
        </ul>
      </div>
    </section>
  );
}

/** Where the timer stops, said before anyone finds out the hard way. */
export function LastWord() {
  return (
    <section className="last-word adrift">
      <PartedRope />
      <div className="wrap">
        <h2>
          It lets go. <span>Every time.</span>
        </h2>
        <div className="last-word-grid">
          <p className="big">
            <b>8 hours</b>
            at a time, at most. When the timer runs out, your usual sleep settings take over.
          </p>
          <ul>
            <li><b>Keep the lid open.</b> For now, closing it puts your Mac to sleep, timer or not.</li>
            <li><b>Choose Sleep</b> and it sleeps.</li>
            <li><b>Low battery</b> still wins.</li>
            <li><b>Quit Holdfast</b> and the session ends.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Questions({ items }: { items: string[][] }) {
  return (
    <section className="questions">
      <div className="wrap">
        <h2>Before you ask</h2>
        <div>
          {items.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
