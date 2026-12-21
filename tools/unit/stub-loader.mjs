// Node resolve hook: swaps the three.js scene-bound modules for empty stubs so src/plan/frame.js loads without a DOM.
const STUBS = {
  'primitives.js': 'B C RB S add lathe tube',
  'furniture/storage.js': 'cab',
  'furniture/pulls.js': 'placePulls',
};
export async function resolve(specifier, context, next) {
  for (const [file, names] of Object.entries(STUBS))
    if (specifier.endsWith(file)) {
      const src = names
        .split(' ')
        .map((n) => `export const ${n} = () => {};`)
        .join('');
      return { url: 'data:text/javascript,' + encodeURIComponent(src), shortCircuit: true };
    }
  return next(specifier, context);
}
