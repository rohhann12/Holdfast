import Image from 'next/image';
import type { ReactNode } from 'react';
import { encode } from 'uqr';

import release from '../lib/release.json';
import { curve } from '../lib/rope.ts';
import icon from '../public/holdfast-icon.png';
import held from '../public/screens/held.png';
import { DownloadButton, SendToMac } from './DownloadButton.tsx';
import { Rope } from './Rope.tsx';

const size = `${(release.bytes / 1_000_000).toFixed(1)} MB`;
const chip = release.intel ? 'Any Mac' : 'Apple silicon';

const LID = 'Keep your Mac’s lid open: for now, closing it still puts the Mac to sleep.';

type GetProps = {
  href: string;
  phoneAppUrl: string | null;
  /** Beside the button. */
  also?: ReactNode;
};

/** The download itself. On a phone or tablet it becomes the phone app note and a way to get this page to the Mac. */
export function GetHoldfast({ href, phoneAppUrl, also }: GetProps) {
  return (
    <div className="get">
      <div className="on-mac">
        <div className="cta">
          <DownloadButton href={href} />
          {also}
        </div>
        <p className="get-now">
          <b>Today’s download is the free Mac timer.</b> The phone remote is{' '}
          <a href="#phone-app">{phoneAppUrl ? 'here too' : 'still in testing'}</a>.
        </p>
        <p className="get-now">{LID}</p>
        <p className="fine">
          {chip}, macOS {release.macos} or later. {release.version}, {size}.{' '}
          {!release.notarized && (
            <>
              <b>Not notarized by Apple yet,</b> so macOS blocks it at first. <a href="#install">How to open it</a>.
            </>
          )}
        </p>
      </div>
      <div className="on-phone">
        {phoneAppUrl ? (
          <a className="button accent" href={phoneAppUrl}>Get the phone app</a>
        ) : (
          <p className="get-phone">
            <b>The phone remote is still in testing.</b> There’s nothing to install on this phone yet.
          </p>
        )}
        <p>Today’s download is the free Mac timer. Open this page on your Mac to get it.</p>
        <p>{LID}</p>
        <SendToMac />
        {also && <div className="cta">{also}</div>}
      </div>
    </div>
  );
}

function DiskWindow() {
  return (
    <div className="disk" role="img" aria-label="The Holdfast disk window: the app icon on a rope that leads to the Applications folder">
      <div className="disk-bar"><i /><i /><i /><b>Holdfast</b></div>
      <div className="disk-body">
        <p>Drag Holdfast onto Applications</p>
        <svg viewBox="0 0 640 410">
          <Rope points={curve(0, 470, () => 200)} width={14} color="#fff" />
        </svg>
        <span className="disk-app">
          <Image src={icon} alt="" />
          Holdfast
        </span>
        <span className="disk-folder">
          <svg viewBox="0 0 128 128">
            <path className="back" d="M6 30q0-10 10-10h28q5 0 8 4l5 6h55q10 0 10 10v20H6z" />
            <rect x={6} y={38} width={116} height={74} rx={10} />
          </svg>
          Applications
        </span>
        {!release.notarized && (
          <small>
            First time: open Holdfast once, then go to System Settings &gt; Privacy &amp; Security and choose Open Anyway. This
            build isn’t notarized by Apple yet.
          </small>
        )}
      </div>
    </div>
  );
}

function BlockedAlert() {
  return (
    <div className="mac-alert" role="img" aria-label="macOS alert: Holdfast not opened, with Move to Trash and Done. Choose Done.">
      <Image src={icon} alt="" />
      <b>“Holdfast” Not Opened</b>
      <p>Apple could not verify “Holdfast” is free of malware that may harm your Mac or compromise your privacy.</p>
      <span>Move to Trash</span>
      <span className="pick">Done</span>
    </div>
  );
}

function PrivacyRow() {
  return (
    <div className="mac-settings" role="img" aria-label="System Settings, Privacy and Security: Holdfast was blocked to protect your Mac, with an Open Anyway button">
      <b>Privacy &amp; Security</b>
      <div>
        <p>“Holdfast” was blocked to protect your Mac.</p>
        <span className="pick">Open Anyway</span>
      </div>
    </div>
  );
}

function MenuBarEnd() {
  return (
    <div className="menu-end" role="img" aria-label="The right end of the menu bar, with the Holdfast ring in it">
      <svg className="ring" viewBox="0 0 24 18">
        <path d="M.5 9h23" />
        <circle cx={12} cy={9} r={7.25} />
      </svg>
      <svg viewBox="0 0 20 18">
        <path d="M1 7q9-8 18 0M4.5 11q5.5-4.5 11 0M8.5 14.800q1.5-1.2 3 0" />
      </svg>
      <svg viewBox="0 0 28 18">
        <rect x={1} y={4} width={22} height={11} rx={3} />
        <rect className="fill" x={4} y={7} width={13} height={5} rx={1} />
        <path d="M26 8v3" />
      </svg>
      <span>9:41</span>
    </div>
  );
}

/** What to do with the file. The two middle steps go once the build is notarized. */
export function Install({ href }: { href: string }) {
  return (
    <section className="install">
      <div className="wrap">
        <h2 id="install" tabIndex={-1}>
          Drag it in. <span>{release.notarized ? 'Open it.' : 'Allow it once.'}</span>
        </h2>
        <p className="started">
          Your download has started. Nothing there? <a href={href} download="Holdfast.dmg">Download it again.</a>
        </p>
        <ol className={release.notarized ? 'short' : undefined}>
          <li className="drag">
            <DiskWindow />
            <div>
              <h3>Drag it across</h3>
              <p>Open Holdfast.dmg from your Downloads folder. Drag the yellow icon onto Applications.</p>
            </div>
          </li>
          {!release.notarized && (
            <>
              <li className="blocked">
                <BlockedAlert />
                <div>
                  <h3>Open it, then choose Done</h3>
                  <p>
                    Open Holdfast from Applications. macOS stops it, because Apple hasn’t checked this build yet. That’s
                    expected.
                  </p>
                </div>
              </li>
              <li className="allow">
                <PrivacyRow />
                <div>
                  <h3>Choose Open Anyway</h3>
                  <p>
                    Go to System Settings &gt; Privacy &amp; Security and scroll down to Security. The button is there for
                    about an hour after you try to open the app. Then confirm with your password.
                  </p>
                </div>
              </li>
            </>
          )}
          <li className="ready">
            <MenuBarEnd />
            <div>
              <h3>Find the ring</h3>
              <p>The timer pops open when Holdfast starts. After that, click the ring in your menu bar and pick a time.</p>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}

function PhoneAppCode({ url }: { url: string }) {
  const { data, size: cells } = encode(url, { border: 0 });
  const path = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <div className="phone-code">
      <div className="qr">
        <svg viewBox={`0 0 ${cells} ${cells}`} shapeRendering="crispEdges" role="img" aria-label="QR code for the phone app">
          <path d={path} />
        </svg>
      </div>
      <p>
        Point your phone’s camera at the code, or <a href={url}>open the link</a>.
      </p>
    </div>
  );
}

/** The other half of Holdfast. `phoneAppUrl` turns "in testing" into a code to scan. */
export function PhoneApp({ phoneAppUrl, children }: { phoneAppUrl: string | null; children: ReactNode }) {
  return (
    <section id="phone-app" className="phone-app night">
      <div className="wrap">
        <div>
          <h2>
            The remote. <span>{phoneAppUrl ? 'Scan to get it.' : 'In testing.'}</span>
          </h2>
          {children}
          {phoneAppUrl ? (
            <PhoneAppCode url={phoneAppUrl} />
          ) : (
            <p className="phone-status">
              <b>In testing</b> The iPhone app isn’t available to download yet.
            </p>
          )}
        </div>
        <Image src={held} alt="The Holdfast phone app during a session, with the time left and buttons to add more" sizes="340px" />
      </div>
    </section>
  );
}
