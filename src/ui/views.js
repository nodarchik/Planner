import { V3, camera, controls, state } from '../scene.js';
import { plan } from '../plan/plan.js';
import { DEFAULT_ID, PROJECT } from '../plan/project.js';
import { viewName } from '../i18n.js';

/* ================= camera views ================= */
// camera presets live in the plan: views.<name> = { cam: [x, height, y], target: [x, height, y] }

// the options in index.html are palace1's own list; another apartment lists the views of its plan
function fillViews(select) {
  if (PROJECT === DEFAULT_ID && import.meta.env.VITE_SHIP_PALACE1) {
    for (const o of select.options)
      if (plan.views[o.value])
        o.text = viewName(plan.meta, o.value, { ...plan.views[o.value], label: o.text });
    return;
  }
  select.replaceChildren(
    ...Object.entries(plan.views).map(([k, v]) => {
      const label = v.label || plan.meta.viewLabels?.[k]; // palace1 keeps its English names in meta
      return new Option(viewName(plan.meta, k, { ...v, label }), k);
    }),
  );
}

export function setView(name, instant) {
  if (state.photo) return;
  if (!plan.views[name]) name = Object.keys(plan.views)[0]; // a missing name falls back to the first view
  const { cam: p, target: t } = plan.views[name];
  const select = document.getElementById('view');
  fillViews(select);
  select.value = name;
  if (state.walk) return state.teleport(name);
  const to = { p: new V3(...p), t: new V3(...t) };
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    camera.position.copy(to.p);
    controls.target.copy(to.t);
    controls.update();
    if (state.fovNow) {
      camera.fov = state.fovNow();
      camera.updateProjectionMatrix();
    }
    return;
  }
  state.anim = {
    from: { p: camera.position.clone(), t: controls.target.clone() },
    to,
    t0: performance.now(),
  };
}
document.getElementById('view').onchange = (e) => setView(e.target.value);
