import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { getRandomBytes } from 'expo-crypto';

/** The key is the UTF-8 bytes of the hex string itself, per the contract. */
const sign = (key: string, ...parts: (string | number)[]) =>
  bytesToHex(hmac(sha256, utf8ToBytes(key), utf8ToBytes(parts.join('\n'))));

const hash = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));

export const randomHex = () => bytesToHex(getRandomBytes(16));

export const pairProof = (secret: string, code: string, deviceId: string) =>
  sign(secret, 'pair', code, deviceId);

export const deriveDeviceKey = (secret: string, deviceId: string) =>
  sign(secret, 'holdfast-device-v1', deviceId);

export const pairOkSignature = (deviceKey: string, deviceId: string, body: string) =>
  sign(deviceKey, 'pair-ok', deviceId, hash(body));

export const requestSignature = (
  deviceKey: string,
  method: 'GET' | 'POST',
  path: string,
  time: number,
  nonce: string,
  body: string,
) => sign(deviceKey, 'req', method, path, time, nonce, hash(body));

export const responseSignature = (deviceKey: string, nonce: string, status: number, body: string) =>
  sign(deviceKey, 'res', nonce, status, hash(body));
