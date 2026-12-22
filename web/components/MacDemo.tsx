import { type ReactNode, type Ref, useState } from 'react';

import { fractionOf, STOP_LABELS, STOPS } from '../lib/rope.ts';
import { MAC_SLACK, MAC_WIDTH, MacFooter, MacLine } from './MacPopover.tsx';
import { Timer } from './Timer.tsx';
import { clock, type DemoSession, short, spoken } from './useDemoSession.ts';
import { useSpring } from './useSpring.ts';

type Props = {
  session: DemoSession;
  /** What the popover says above "Keep it awake for". */
  idle: string;
  /** 1 when the rope hangs slack, 0 when it is pulled tight. */
  slack: number;
  line: Ref<HTMLDivElement>;
  /** The part of the popover about the phone. */
  children?: ReactNode;
};

/** The Mac app's menu bar item and popover, working on a pretend session. */
export function MacDemo({ session, idle, slack, line, children }: Props) {
  const { held, left, until, screenOn } = session;
  const [hovered, setHovered] = useState<number | null>(null);
  const fraction = useSpring(held ? fractionOf(left / 60) : hovered === null ? 0 : fractionOf(hovered), 420, 32);
  const state = held ? `Awake until ${until}${screenOn ? ', screen on' : ''}` : idle;

  return (
    <div className="mac" role="group" aria-label="Holdfast on the Mac, demo">
      <div className="menu-bar" aria-hidden="true">
        <svg viewBox="0 0 24 18">
          <path d="M.5 9h23" strokeWidth={held ? 4.5 : 3} />
          <circle cx={12} cy={9} r={7.25} strokeWidth={held ? 2.6 : 1.5} />
        </svg>
        {held && short(left)}
      </div>
      <div className={`popover ${held ? 'held' : 'calm'}`}>
        <div className="pop-session">
          <p className="pop-state">{state}</p>
          {held ? (
            <div role="timer" aria-label={`${short(left)} left`}>
              <Timer seconds={left} width={MAC_WIDTH - 40} max={104} />
            </div>
          ) : (
            <p className="pop-title">{hovered === null ? 'Keep it awake for' : `Until ${clock(Date.now() + hovered * 60_000)}`}</p>
          )}
          <MacLine ref={line} fraction={fraction} sag={slack * MAC_SLACK}>
            {STOPS.map((length, i) =>
              held ? (
                <span key={length} aria-hidden="true">{STOP_LABELS[i]}</span>
              ) : (
                <button
                  key={length}
                  type="button"
                  aria-label={`Keep awake for ${spoken(length)}`}
                  onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(length)}
                  onPointerLeave={() => setHovered(null)}
                  onClick={() => {
                    setHovered(null);
                    session.hold(length);
                  }}
                >
                  {STOP_LABELS[i]}
                </button>
              ),
            )}
          </MacLine>
          {held ? (
            <>
              <div className="pop-row">
                {[15, 30, 60].map((more) => (
                  <button key={more} type="button" className="pop-button" onClick={() => session.extend(more)}>
                    +{short(more * 60)}
                  </button>
                ))}
              </div>
              <button type="button" className="pop-button solid" onClick={session.end}>End session</button>
            </>
          ) : (
            <label className="pop-option">
              Keep the screen on too
              <input type="checkbox" role="switch" checked={screenOn} onChange={(event) => session.setScreenOn(event.target.checked)} />
            </label>
          )}
          <p className="pop-note">Closing the lid, choosing Sleep or a low battery still puts it to sleep.</p>
        </div>
        {children && <div className="pop-phone">{children}</div>}
        <MacFooter />
      </div>
    </div>
  );
}
