import { deriveDeviceKey, pairProof, randomHex, requestSignature } from '../crypto';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('crypto').randomBytes(count)),
}));

const secret = '00112233445566778899aabbccddeeff';
const deviceId = '0123456789abcdef0123456789abcdef';
const deviceKey = '8e08b8d74bafd5f4f91aae69aacfe4d181e3f99402161e7062a45abba03bc3f8';

it('matches the contract test vectors', () => {
  expect(pairProof(secret, '4821', deviceId)).toBe(
    'a23983dbb3253946f4a4885f9c08b97d2bc6c0046d9c19167132abf20dc7a3fc',
  );
  expect(deriveDeviceKey(secret, deviceId)).toBe(deviceKey);
  expect(
    requestSignature(deviceKey, 'GET', '/v1/status', 1800000000, 'ffeeddccbbaa99887766554433221100', ''),
  ).toBe('513bdb59ca66b102de7d7a59d7fefd820c5187fba49d4838b04f2f574e494c5a');
});

it('makes 32 hex character random values', () => {
  expect(randomHex()).toMatch(/^[0-9a-f]{32}$/);
  expect(randomHex()).not.toBe(randomHex());
});
