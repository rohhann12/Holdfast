import { relayOrigin } from '../transport';

const flags = globalThis as unknown as { __DEV__: boolean };

afterEach(() => {
  flags.__DEV__ = true;
});

const PRIVATE = ['http://10.10.13.235:8789', 'http://172.16.0.1', 'http://172.31.255.1', 'http://192.168.1.4:80'];
const NEVER = [
  'http://relay.example',
  'http://11.0.0.1',
  'http://172.15.0.1',
  'http://172.32.0.1',
  'http://192.169.0.1',
  'http://10.0.0.256',
  'http://10.0.0',
  'http://010.0.0.1',
  'http://10.0.0.1.example.com',
];

it('allows plain http to a private address in development only', () => {
  for (const url of PRIVATE) expect(relayOrigin(url)).toBe(url);
  flags.__DEV__ = false;
  for (const url of PRIVATE) expect(relayOrigin(url)).toBeNull();
  expect(relayOrigin('https://10.10.13.235')).toBe('https://10.10.13.235');
});

it('never allows plain http to any other host', () => {
  for (const url of NEVER) expect(relayOrigin(url)).toBeNull();
});
