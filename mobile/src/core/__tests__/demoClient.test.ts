import { createDemoClient } from '../demoClient';

function setup() {
  let time = 1000;
  const client = createDemoClient({ now: () => time });
  return { client, advance: (ms: number) => (time += ms) };
}

it('holds, counts down, expires and releases', async () => {
  const { client, advance } = setup();
  await expect(client.status()).resolves.toMatchObject({ held: false, available: true });
  await client.hold(1, true);
  advance(10000);
  await expect(client.status()).resolves.toEqual({
    held: true, remainingSeconds: 50, keepDisplayOn: true, available: true,
    power: 'ac', maxSeconds: 86400, cutByBattery: false,
  });
  advance(50000);
  await expect(client.status()).resolves.toMatchObject({ held: false, keepDisplayOn: false });
  await client.hold(5, false);
  await expect(client.release()).resolves.toMatchObject({ held: false, remainingSeconds: 0 });
});

it('extends a hold up to eight hours on battery and refuses without one', async () => {
  const { client } = setup();
  client.setPower('battery');
  await expect(client.extend(5)).rejects.toMatchObject({ kind: 'not_held' });
  await client.hold(400, false);
  await expect(client.extend(30)).resolves.toMatchObject({ remainingSeconds: 430 * 60 });
  await expect(client.extend(480)).resolves.toMatchObject({ remainingSeconds: 480 * 60 });
});

it('rejects bad minutes and can unpair', async () => {
  const { client } = setup();
  await expect(client.hold(0, false)).rejects.toMatchObject({ kind: 'bad_request' });
  await client.hold(5, false);
  await client.unpair();
  await expect(client.status()).resolves.toMatchObject({ held: false });
});

it.each([
  ['remote_locked', 'remote_locked'],
  ['revoked', 'unknown_device'],
  ['offline', 'mac_offline'],
] as const)('simulates the %s test state', async (testState, kind) => {
  const client = createDemoClient({ testState });
  await expect(client.status()).rejects.toMatchObject({ kind, message: expect.stringContaining('test state') });
  await expect(client.hold(5, false)).rejects.toMatchObject({ kind });
});

it('sets a new end, never under five minutes or over the limit', async () => {
  const { client } = setup();
  await expect(client.setEnd(600)).rejects.toMatchObject({ kind: 'not_held' });
  await client.hold(60, true);
  await expect(client.setEnd(1200)).resolves.toMatchObject({ remainingSeconds: 1200, keepDisplayOn: true });
  await expect(client.setEnd(1)).resolves.toMatchObject({ held: true, remainingSeconds: 300 });
  await expect(client.setEnd(86400)).resolves.toMatchObject({ remainingSeconds: 86400 });
  await expect(client.setEnd(0)).rejects.toMatchObject({ kind: 'bad_request' });
});

it('cuts a long session to eight hours when unplugged, and does not give the time back', async () => {
  const { client } = setup();
  await client.hold(1440, false);
  client.setPower('battery');
  const cut = { held: true, remainingSeconds: 28800, maxSeconds: 28800, power: 'battery', cutByBattery: true };
  await expect(client.status()).resolves.toMatchObject(cut);
  client.setPower('ac');
  await expect(client.status()).resolves.toMatchObject({ ...cut, maxSeconds: 86400, power: 'ac' });
  await expect(client.setEnd(36000)).resolves.toMatchObject({ remainingSeconds: 36000, cutByBattery: false });
});

it('leaves a short session alone when unplugged', async () => {
  const { client } = setup();
  await client.hold(60, false);
  client.setPower('battery');
  await expect(client.status()).resolves.toMatchObject({ remainingSeconds: 3600, cutByBattery: false });
});

it('simulates a draining battery, and one without an estimate yet', async () => {
  const { client, advance } = setup();
  expect(await client.status()).not.toHaveProperty('batterySeconds');
  client.setPower('battery');
  const { batterySeconds } = await client.status();
  advance(60000);
  await expect(client.status()).resolves.toMatchObject({ power: 'battery', batterySeconds: batterySeconds! - 60 });
  client.setPower('battery_no_estimate');
  const status = await client.status();
  expect(status).toMatchObject({ power: 'battery', maxSeconds: 28800, batteryPercent: expect.any(Number) });
  expect(status).not.toHaveProperty('batterySeconds');
});

it('simulates a Mac that goes quiet during a session', async () => {
  const client = createDemoClient({ now: () => 5000, testState: 'stops' });
  await expect(client.status()).resolves.toMatchObject({ held: true, remainingSeconds: 3600 });
  await expect(client.status()).rejects.toMatchObject({ kind: 'mac_offline', lastSeen: 5 });
  await expect(client.release()).rejects.toMatchObject({ kind: 'mac_offline' });
});

it('sleeps with its lid closed unless closed-lid mode covers a session', async () => {
  const client = createDemoClient({ now: () => 5000, lid: 'open' });
  await expect(client.setLid(true)).resolves.toMatchObject({ lid: { closed: false, mode: 'ready' } });
  await expect(client.hold(60, false)).resolves.toMatchObject({ lid: { closed: false, mode: 'active' } });
  client.moveLid('closed');
  await expect(client.status()).resolves.toMatchObject({ held: true, lid: { closed: true, mode: 'active' } });
  await expect(client.setLid(false)).rejects.toMatchObject({ kind: 'mac_offline', lastSeen: 5 });
});

it('simulates closed-lid mode that was never set up, and one that stopped', async () => {
  const client = createDemoClient({ lid: 'not_set_up' });
  await expect(client.setLid(true)).rejects.toMatchObject({ kind: 'lid_setup_needed' });
  client.moveLid('stopped');
  await expect(client.status()).resolves.toMatchObject({ lid: { mode: 'stopped', stop: 'battery' } });
  await expect(client.setLid(true)).resolves.toMatchObject({ lid: { closed: false, mode: 'ready' } });
});
