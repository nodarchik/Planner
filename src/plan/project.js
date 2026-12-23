// Which apartment is open (?p=<id>) and what belongs to it. Pure: the server functions import it too.
export const DEFAULT_ID = 'palace1';
export const validId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(id);
export let PROJECT = DEFAULT_ID; // live binding, set by boot.js before the app is imported
export const setProject = (id) => {
  PROJECT = id;
};
