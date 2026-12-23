// Entry: picks the apartment from ?p=, loads its plan, then starts the app. Switching apartment is a page load.
import { initPlan } from './plan/plan.js';
import { DEFAULT_ID, setProject } from './plan/project.js';

const PLANS = {
  palace1: () => import('./plan/palace1.json'),
  demo: () => import('./plan/demo.json'),
};
const loader = document.getElementById('loader');

async function boot() {
  const id = new URLSearchParams(location.search).get('p') || DEFAULT_ID;
  if (!Object.hasOwn(PLANS, id)) {
    const a = document.createElement('a');
    a.href = location.pathname;
    a.textContent = 'Open the default apartment';
    loader.replaceChildren(`There is no apartment "${id}". `, a);
    return;
  }
  const { default: data } = await PLANS[id]();
  setProject(id);
  initPlan(data);
  await import('./main.js');
}
boot().catch((err) => {
  console.error(err);
  loader.textContent = 'Could not load the apartment: ' + err.message;
});
