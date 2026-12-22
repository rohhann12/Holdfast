import { auth } from '../../../../lib/auth.ts';

const handler = (request: Request) => auth().handler(request);
export { handler as GET, handler as POST };
