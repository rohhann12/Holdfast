import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { HEX_32, HEX_64, relayOrigin } from './transport';
import type { Pairing, PairingStore } from './types';

const INDEX_KEY = 'holdfast.pairings';
const ITEM_PREFIX = 'holdfast.pairing.';
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const options = () => ({ keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });

function parse(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isPairing(value: unknown, id: string): value is Pairing {
  if (typeof value !== 'object' || value === null) return false;
  const pairing = value as Record<string, unknown>;
  return (
    pairing.id === id &&
    typeof pairing.name === 'string' &&
    typeof pairing.relay === 'string' &&
    relayOrigin(pairing.relay) !== null &&
    typeof pairing.macId === 'string' &&
    HEX_32.test(pairing.macId) &&
    typeof pairing.deviceId === 'string' &&
    HEX_32.test(pairing.deviceId) &&
    typeof pairing.deviceKey === 'string' &&
    HEX_64.test(pairing.deviceKey)
  );
}

async function readIds(): Promise<string[]> {
  const value = parse(await SecureStore.getItemAsync(INDEX_KEY));
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && ID_PATTERN.test(id));
}

const writeIds = (ids: string[]) => SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(ids), options());

let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

export const pairingStore: PairingStore = {
  get available() {
    return Platform.OS === 'ios' || Platform.OS === 'android';
  },

  list() {
    if (!this.available) return Promise.resolve([]);
    return serialize(async () => {
      const pairings: Pairing[] = [];
      for (const id of await readIds()) {
        const value = parse(await SecureStore.getItemAsync(ITEM_PREFIX + id));
        if (isPairing(value, id)) pairings.push(value);
      }
      return pairings;
    });
  },

  save(pairing) {
    if (!this.available) return Promise.reject(new Error('Secure storage is not available here.'));
    const { id, name, relay, macId, deviceId, deviceKey } = pairing;
    if (!ID_PATTERN.test(id)) return Promise.reject(new Error('Invalid pairing id.'));
    return serialize(async () => {
      const value = JSON.stringify({ id, name, relay, macId, deviceId, deviceKey });
      await SecureStore.setItemAsync(ITEM_PREFIX + id, value, options());
      const ids = await readIds();
      if (!ids.includes(id)) await writeIds([...ids, id]);
    });
  },

  remove(id) {
    if (!this.available || !ID_PATTERN.test(id)) return Promise.resolve();
    return serialize(async () => {
      await SecureStore.deleteItemAsync(ITEM_PREFIX + id);
      const ids = await readIds();
      if (ids.includes(id)) await writeIds(ids.filter((other) => other !== id));
    });
  },
};
