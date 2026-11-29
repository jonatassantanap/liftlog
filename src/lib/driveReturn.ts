import { handleAuthRedirect } from './googleDrive';

/** Evaluated once at startup (before the router reads the URL): result of returning from Google sign-in, if any. */
export const driveReturn = handleAuthRedirect();
