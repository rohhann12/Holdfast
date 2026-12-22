'use client';

import { type PointerEvent, type ReactNode, useRef, useState } from 'react';

import { fractionOf, hang, minutesAt, nearestStop, type Point, STOP_LABELS, STOPS, toPath } from '../lib/rope.ts';
import { MacDemo } from './MacDemo.tsx';
import { MAC_SLACK, MAC_WIDTH, macEdgeY } from './MacPopover.tsx';
import { KnotLine, lineEdgeY, lineFraction, Rope } from './Rope.tsx';
import { Stage } from './Stage.tsx';
import { Timer } from './Timer.tsx';
import { spoken, useDemoSession } from './useDemoSession.ts';
import { useIsomorphicLayoutEffect, useSpring } from './useSpring.ts';

const SCREEN = 390;
const SLACK = 24;

type Anchors = {
  width: number;
  height: number;
  scale: number;
  macLeft: Point | null;
  macRight: Point;
  left: Point;
  right: Point;
  flood: Point;
};

/** One rope through the Mac's session line, the phone's session line, and off the page. Each `sent` runs down it to the Mac. */
function Line({ anchors, slack, sent }: { anchors: Anchors; slack: number; sent: number }) {
  const { width, height, macLeft, macRight, left, right, scale } = anchors;
  const beside = macRight[0] < left[0];
  const macSlope = slack * ((MAC_SLACK * 4) / MAC_WIDTH);
  const phoneSlope = slack * ((SLACK * 4) / SCREEN);
  const inset = 16 * scale;
  const between = beside ? hang(slack, macRight, [left[0] + inset, left[1]], -macSlope, phoneSlope) : null;
  return (
    <svg className="hero-line" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {macLeft && <Rope points={hang(slack, [-20, macLeft[1] - 14], macLeft, 0, macSlope)} width={10} />}
      <Rope
        points={between ?? hang(slack, macRight, [width + 20, macRight[1] - 14], -macSlope, 0)}
        width={beside ? 11 : 10}
        color={beside ? undefined : 'var(--rope-rest)'}
      />
      {!beside && <Rope points={hang(slack, [-20, left[1] - 14], [left[0] + inset, left[1]], 0, phoneSlope)} width={13 * scale} />}
      <Rope
        points={hang(slack, [right[0] - inset, right[1]], [width + 20, right[1] - 30], -phoneSlope, 0)}
        width={13 * scale}
        color="var(--rope-rest)"
      />
      {between && sent > 0 && <circle key={sent} className="signal" r={11} style={{ offsetPath: `path("${toPath(between)}")` }} />}
    </svg>
  );
}

export function Hero({ children }: { children: ReactNode }) {
  const session = useDemoSession();
  const { held, left } = session;
  const [minutes, setMinutes] = useState(60);
  const [pulling, setPulling] = useState(false);
  const [reachable, setReachable] = useState(false);
  const [anchors, setAnchors] = useState<Anchors | null>(null);
  const hero = useRef<HTMLElement>(null);
  const macLine = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);

  const fraction = useSpring(fractionOf(held ? left / 60 : minutes), held && !pulling ? 160 : 420, held && !pulling ? 20 : 34);
  const sag = useSpring(held ? 0 : SLACK, 520, held ? 13 : 30);
  useIsomorphicLayoutEffect(() => {
    const measure = () => {
      if (!hero.current || !macLine.current || !line.current || !main.current) return;
      const box = hero.current.getBoundingClientRect();
      const mac = macLine.current.getBoundingClientRect();
      const rope = line.current.getBoundingClientRect();
      const button = main.current.getBoundingClientRect();
      const scale = rope.width / SCREEN;
      const macScale = mac.width / MAC_WIDTH;
      const at = (from: DOMRect, x: number, edge: number): Point => [x - box.left, from.top - box.top + edge];
      const macY = macEdgeY(held ? 0 : MAC_SLACK) * macScale;
      const phoneY = lineEdgeY(held ? 0 : SLACK) * scale;
      const stacked = mac.right >= rope.left;
      setAnchors({
        width: box.width,
        height: box.height,
        scale,
        macLeft: stacked ? at(mac, mac.left + 2, macY) : null,
        macRight: at(mac, mac.right - 2, macY),
        left: at(rope, rope.left, phoneY),
        right: at(rope, rope.right, phoneY),
        flood: at(button, button.left + button.width / 2, button.height / 2),
      });
    };
    measure();
    void document.fonts.ready.then(measure);
    const observer = new ResizeObserver(measure);
    if (hero.current) observer.observe(hero.current);
    return () => observer.disconnect();
  }, [held]);

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointermove' && !event.buttons) return;
    session.touch();
    const box = event.currentTarget.getBoundingClientRect();
    const at = lineFraction(SCREEN, ((event.clientX - box.left) / box.width) * SCREEN);
    if (held) session.hold(minutesAt(at));
    else setMinutes(nearestStop(at));
  };
  const drop = () => {
    if (pulling && held) session.signal();
    setPulling(false);
  };
  const step = (by: number) => {
    session.touch();
    if (held) {
      session.hold(Math.min(480, Math.max(15, (by > 0 ? Math.floor(left / 900) + 1 : Math.ceil(left / 900) - 1) * 15)));
      session.signal();
    } else setMinutes(STOPS[Math.min(STOPS.length - 1, Math.max(0, STOPS.indexOf(minutes) + by))]);
  };

  const shown = held ? Math.ceil(left / 60) : minutes;
  return (
    <section
      ref={hero}
      className="hero duo-hero"
      data-held={held || undefined}
      style={anchors ? { ['--fx' as string]: `${anchors.flood[0]}px`, ['--fy' as string]: `${anchors.flood[1]}px` } : undefined}
    >
      <div className="flood" />
      {anchors && <Line anchors={anchors} slack={sag / SLACK} sent={session.sent} />}
      <div className="hero-grid">
        {children}

        <Stage>
          <MacDemo
            session={session}
            idle={reachable ? 'Idle sleep is off so your phone can reach it' : 'This Mac sleeps when idle'}
            slack={sag / SLACK}
            line={macLine}
          >
            <div className="pop-option">
              <span>
                <b>iPhone</b>
                Connected
              </span>
            </div>
            <label className="pop-option">
              Stay reachable when idle
              <input type="checkbox" role="switch" checked={reachable} onChange={(event) => setReachable(event.target.checked)} />
            </label>
          </MacDemo>

          <div className="phone" role="group" aria-label="Holdfast on the phone, demo">
            <div className="screen">
              <div className="flood" />
              <div className="ui">
                <p className="demo-tag">
                  <b>DEMO</b> Simulated. Nothing is sent to a Mac.
                </p>
                <div className="ui-head">
                  <b>Your Mac</b>
                  <span>{held ? 'Online, held awake' : 'Online, free to sleep'}</span>
                </div>
                <div className="ui-hero">
                  <p className="ui-title">{held ? `Awake until ${session.until}` : 'Keep it awake for'}</p>
                  <Timer seconds={held ? left : minutes * 60} width={SCREEN - 48} />
                </div>
                <div
                  ref={line}
                  className="ui-line"
                  role="slider"
                  tabIndex={0}
                  aria-label={held ? 'Time left' : 'Session length'}
                  aria-valuemin={5}
                  aria-valuemax={480}
                  aria-valuenow={shown}
                  aria-valuetext={spoken(shown)}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setPulling(true);
                    pick(event);
                  }}
                  onPointerMove={pick}
                  onPointerUp={drop}
                  onPointerCancel={drop}
                  onKeyDown={(event) => {
                    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
                    if (!by) return;
                    event.preventDefault();
                    step(by);
                  }}
                >
                  <KnotLine width={SCREEN} labels={STOP_LABELS} active={held ? undefined : STOPS.indexOf(minutes)} fraction={fraction} sag={sag} />
                </div>
                <p className="ui-hint">{held ? 'Pull the ring to change when it ends.' : 'Pull the ring to a time.'}</p>
                <div className="ui-actions">
                  {held ? (
                    <div className="ui-row">
                      {[15, 30, 60].map((more) => (
                        <button key={more} type="button" className="ui-line-button" onClick={() => {
                            session.extend(more);
                            session.signal();
                          }}>
                          +{more < 60 ? `${more} min` : '1 h'}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <label className="ui-row ui-option">
                      Keep the screen on too
                      <input type="checkbox" role="switch" checked={session.screenOn} onChange={(event) => session.setScreenOn(event.target.checked)} />
                    </label>
                  )}
                  <button
                    ref={main}
                    type="button"
                    className="ui-main"
                    onClick={() => {
                      if (held) session.end();
                      else session.hold(minutes);
                      session.signal();
                    }}
                  >
                    {held ? 'End session' : 'Keep awake'}
                  </button>
                  <p className="ui-note">Closing the lid, choosing Sleep or a low battery still puts it to sleep.</p>
                </div>
              </div>
            </div>
          </div>
        </Stage>
      </div>
    </section>
  );
}
