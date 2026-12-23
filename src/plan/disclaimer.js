// The client disclaimer, in one place. Georgian texts are in src/i18n/ka.js (to be checked by a native speaker and a lawyer).
import { msg } from '../i18n.js';

export const DISCLAIMER = [
  msg('These drawings are a visual guide.'),
  msg('All sizes must be checked on site before anything is ordered or built.'),
  msg(
    'Structural, gas, plumbing and electrical work must be designed and done by qualified people.',
  ),
  msg('The automatic checks cover space and fit, not building safety.'),
];
export const DISCLAIMER_SHORT = msg(
  'Visual guide only: check sizes on site. Structural, gas, plumbing and electrical work needs qualified people.',
);
