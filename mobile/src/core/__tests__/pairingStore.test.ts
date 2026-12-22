import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { pairingStore } from '../pairingStore';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const items = new Map<string, string>();
const record = (id: string, name: string, hex: string) => ({
  id,
  name,
  relay: 'https://relay.example',
  macId: hex.repeat(32),
  deviceId: hex.repeat(32),
  deviceKey: hex.repeat(64),
});
const one = record('one', 'Desk', 'a');
const two = record('two', 'Lab', 'b');

beforeEach(() => {
  items.clear();
  jest.clearAllMocks();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => items.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => {
    items.set(key, value);
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => {
    items.delete(key);
  });
});

it('keeps several pairings, each with its own key under a safe key', async () => {
  await Promise.all([pairingStore.save(one), pairingStore.save(two)]);
  await expect(pairingStore.list()).resolves.toEqual([one, two]);
  for (const [key, , options] of jest.mocked(SecureStore.setItemAsync).mock.calls) {
    expect(key).toMatch(/^[\w.-]+$/);
    expect(options).toEqual({ keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  }
});

it('replaces and removes a pairing', async () => {
  await pairingStore.save(one);
  await pairingStore.save(two);
  await pairingStore.save({ ...one, name: 'Renamed' });
  await expect(pairingStore.list()).resolves.toEqual([{ ...one, name: 'Renamed' }, two]);
  await pairingStore.remove('one');
  await expect(pairingStore.list()).resolves.toEqual([two]);
  expect([...items.values()].join()).not.toContain(one.deviceKey);
});

it('skips corrupt entries and survives a corrupt index', async () => {
  await pairingStore.save(one);
  await pairingStore.save(two);
  items.set('holdfast.pairing.one', '{');
  await expect(pairingStore.list()).resolves.toEqual([two]);
  items.set('holdfast.pairings', 'nope');
  await expect(pairingStore.list()).resolves.toEqual([]);
});

it('reports storage failures and keeps working afterwards', async () => {
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('locked'));
  await expect(pairingStore.save(one)).rejects.toThrow('locked');
  await pairingStore.save(two);
  await expect(pairingStore.list()).resolves.toEqual([two]);
});

it('rejects an id that is not a safe key', async () => {
  await expect(pairingStore.save({ ...one, id: 'a b' })).rejects.toThrow();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});

it('is unavailable on web and stores nothing', async () => {
  const replaced = jest.replaceProperty(Platform, 'OS', 'web');
  expect(pairingStore.available).toBe(false);
  await expect(pairingStore.save(one)).rejects.toThrow();
  await expect(pairingStore.list()).resolves.toEqual([]);
  await pairingStore.remove('one');
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  replaced.restore();
});

it('skips records from the old helper format or with an insecure relay', async () => {
  await pairingStore.save(one);
  await pairingStore.save(two);
  items.set('holdfast.pairing.one', JSON.stringify({ id: 'one', name: 'x', baseUrl: 'https://a', token: 't' }));
  items.set('holdfast.pairing.two', JSON.stringify({ ...two, relay: 'http://relay.example' }));
  await expect(pairingStore.list()).resolves.toEqual([]);
});
