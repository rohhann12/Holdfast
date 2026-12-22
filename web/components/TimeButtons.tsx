import { type DemoSession, spoken } from './useDemoSession.ts';

const MAX_LEFT = 479 * 60;
const MIN_LEFT = 20 * 60;

/** Less time on its own, more time as one bar, as in the Mac and phone apps' TimeControls. */
export function TimeButtons({ session, onChange }: { session: DemoSession; onChange?: () => void }) {
  const { left } = session;
  const button = (minutes: number, disabled: boolean) => (
    <button
      key={minutes}
      type="button"
      aria-label={`${minutes < 0 ? 'Take off' : 'Add'} ${spoken(Math.abs(minutes))}`}
      disabled={disabled}
      onClick={() => {
        session.change(minutes);
        onChange?.();
      }}
    >
      {minutes < 0 ? '−' : '+'}
      {Math.abs(minutes) < 60 ? `${Math.abs(minutes)}m` : '1h'}
    </button>
  );
  return (
    <div className="time-buttons">
      <div>{button(-15, left < MIN_LEFT)}</div>
      <div className="more">{[15, 30, 60].map((minutes) => button(minutes, left > MAX_LEFT))}</div>
    </div>
  );
}
