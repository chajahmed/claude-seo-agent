import { google } from 'googleapis';
import { GSC_KEY_FILE } from './config.mjs';

const auth = new google.auth.GoogleAuth({
  keyFile: GSC_KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
});

export const webmasters = google.webmasters({ version: 'v3', auth });
export const searchconsole = google.searchconsole({ version: 'v1', auth });
