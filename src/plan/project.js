// Which apartment is open (?p=<id>) and what belongs to it. Pure: the server functions import it too.
import { t } from '../i18n.js';
export const DEFAULT_ID = 'palace1';
export const BUILTIN = ['palace1', 'demo']; // plans in the code; api/project.js does not store the ones the deployment ships
// is this plan file of one of these apartments: same name and same room ids
const identity = (p) => JSON.stringify([p.meta?.name, (p.rooms || []).map((r) => r.id).sort()]);
export const sameApartment = (file, plans) => plans.some((p) => identity(p) === identity(file));
// null = the file is this apartment's own; else what to ask before it replaces the open one
export const importQuestion = (file, plans) =>
  sameApartment(file, plans)
    ? null
    : t(
        'The file is "{0}", the open apartment is "{1}", and their name or rooms differ. Replace the contents of "{1}" with the file?',
        file.meta?.name || t('unnamed'),
        plans[0].meta?.name,
      );
export const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(id);
export let PROJECT = DEFAULT_ID; // live binding, set by boot.js before the app is imported
export const setProject = (id) => {
  PROJECT = id;
};
// browser storage keys of one apartment; palace1 keeps the names it has always had
export const storageKey = (name, id = PROJECT) =>
  id === DEFAULT_ID ? `palace1-${name}` : `planner:${id}:${name}`;
// an api URL for the open apartment; palace1 sends no id, as before
export const withProject = (url) =>
  PROJECT === DEFAULT_ID ? url : `${url}${url.includes('?') ? '&' : '?'}p=${PROJECT}`;
