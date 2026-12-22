import { betterAuth } from 'better-auth';

import { config } from './config.ts';
import { db } from './db.ts';
import { sendMail } from './mail.ts';

function create() {
  const { baseUrl, authSecret, mail } = config();
  return betterAuth({
    appName: 'Holdfast',
    baseURL: baseUrl,
    secret: authSecret,
    database: db(),
    telemetry: { enabled: false },
    rateLimit: { enabled: true },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: mail !== null,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendMail(user.email, 'Reset your Holdfast password', `Choose a new password:\n${url}\n\nIf you didn’t ask for this, ignore it.`),
    },
    emailVerification: {
      sendOnSignUp: mail !== null,
      sendOnSignIn: mail !== null,
      autoSignInAfterVerification: true,
      sendVerificationEmail: ({ user, url }) =>
        sendMail(user.email, 'Confirm your Holdfast email', `Confirm this address to finish signing in:\n${url}`),
    },
  });
}

let cached: ReturnType<typeof create> | undefined;
export const auth = () => (cached ??= create());
