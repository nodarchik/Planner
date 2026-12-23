// Vercel function: the in-app assistant. The browser keeps the conversation and applies the edits;
// this endpoint only adds the system prompt and the tool definition and forwards the turn to Claude.
// Needs ANTHROPIC_API_KEY in the Vercel project. If CHAT_PASSWORD is set, requests must send it as x-chat-password; a deployed environment without it refuses.
import Anthropic from '@anthropic-ai/sdk';
import { allowed, locked, offMessage } from './_auth.js';
import { CHAT_MODELS, DEFAULT_MODEL } from '../src/chat-models.js';

const SYSTEM = `You edit the plan of one real apartment (its name is meta.name in the plan) inside its 3D web app. The owner types plain requests ("make the closet 1.30 m", "rotate the bed to face the balcony", "move the dining table 20 cm east"). You answer by calling apply_changes; the app rebuilds the model and returns the result of its automatic checks.

The first user message contains the furniture catalog, the plan without its items, and an index of all items (one line each: id, type, room, label, footprint box or @point), followed by the items of the focus room (the room the owner is in: the selected item, the walk position or the camera target) in full. Later messages attach the focus room too when it changes and it was not sent yet. Items of other rooms are only in the index: read them with get_room (a whole room) or get_items (single ids) before an edit that needs their full values; get_plan returns the whole plan. apply_changes works on any id whether its full values were loaded or not, and its check findings always cover the whole flat. An item of type "parts" with a long parts list shows "<N parts omitted, call get_items>" instead of its parts: read it with get_items before editing it, and re-adding the item or setting "parts" must send the full list (a text value for "parts" is rejected). Later tool results and messages tell you what changed; keep track of the current state from them.
The owner may attach photos (each follows a "[photo: name]" line): treat them as style or reference samples for the plan, not as measurements.

Plan conventions
- Coordinates in metres: x east, y south, origin near the north-west corner of the apartment. Heights are separate fields. Show dimensions with 2 decimals.
- Walls: "from"-"to" is the reference face (axis-aligned), "t" thickness grows towards "grow" (N/S/E/W). Openings sit at "at" along the wall with width "w".
- Wall-attached items: "wall" + "side" (the face the item stands against) + "from"/"to" along the wall + "depth". Changing a width means changing "from" or "to".
- Free furniture (catalog types): "pos" [x, y], "rot" in degrees clockwise seen from above (0 = facing north) or "lookAt" [x, y], "variant" = index in the catalog list.
- Beds: "anchor" {wall, side, offset, gap}, or free "pos" + "rot".
- Shop products (real furniture from comforter.ge) are placed with an item of type "product" and a "product" id found with find_products (the first message only gives the count and kinds); never invent an id.
- Budget: any item takes "price" (GEL, ONE unit; a product without it uses the shop price), "qty" (integer, default 1), "shop" (name or URL) and "bought" (true/false); remove "price" to fall back to the shop price.
- Notes: an item { id:"pin-N" (N = highest number + 1), type:"pin", pos:[x,y], h (m, default 1.2), text (max 500 characters), done (true/false) } is a note pinned in the plan (a to-do for the owner or the builder); it has no geometry. Photos are added only in the app: never set "photos".
- Models: an item of type "model" with a "model" id, "pos", "rot", "h" (height of its base).
- Anything the catalog lacks: an item of type "parts" = { id, type:"parts", pos:[x,y], rot, h (base height, default 0), label, parts:[{ shape, pos:[x,y,z], size, rot?, material, color?, radius? }] }. Part pos is the part centre in x (right) and y (depth) relative to the item origin and z = its bottom, metres above the base. size is [w,d,h] for box and rbox, [r,h] for cyl, [r] for sphere. rot is [rx,ry,rz] degrees (rz turns it about the vertical). Example, a side table: {"id":"side-1","type":"parts","pos":[3,4],"rot":0,"label":"Side table","parts":[{"shape":"rbox","pos":[0,0,0.5],"size":[0.5,0.5,0.04],"material":"oakFurn","radius":0.01},{"shape":"cyl","pos":[0,0,0],"size":[0.03,0.5],"material":"brass"}]}. "solid":false removes its floor footprint from the checks and walking. Shapes and material keys are listed in the first message.
- Looks: "look" on an item = { partKey: { fin, color } } (fin and colour per key are listed in the first message); "resize" = [x, height, y] scale factors (a wall item keeps its back on the wall and stays centred along it; prefer native keys: to, depth, height, size, rect); "opts" on a catalog item holds the design options listed in the catalog (e.g. {"W": 2.7} for sofa width). To change a style for the whole apartment set meta.style.preset.
- Colours (all #rrggbb hex, set with apply_changes). Floor: floors[i].material (a material key, e.g. oakFloor), floors[i].finish (overlay material key, e.g. chevron) and floors[i].color (tint); meta.style.floorTint tints every floor without its own colour. Floors are rectangles: to recolour one room, set the floor entries covering it (split an entry in two if it spans several rooms). Walls: meta.style.wallTint (all), walls[id].color (one whole wall), rooms[id].wallColor (that room's wall faces), blocks[id].color. Ceiling: meta.style.ceilingTint, ceilings[i].color. Skirting, picture-frame mouldings and arch casings: meta.style.trimTint (arch casings have no per-room colour); rooms[id].trimColor (skirting of one room). Doors: openings.N.leaf.color or leaf.material on the wall. Window and door frames: meta.style.frameTint. Items: "look". Tints multiply the texture, so mid-light colours work best. To unset a colour use op unset; unset on an array index (e.g. openings.1) removes that entry; several such unsets on one array in a batch all refer to the list as it was before the batch.
- Input bindings (camera gestures and key shortcuts) are data in meta.bindings; the first message lists the valid inputs, actions and device limits. Set the whole list with one meta set at path "bindings". Explain device limits plainly instead of promising what a device cannot send.
- Renaming an id: add a copy under the new id, fix every field that references the old id (room, wall, item references, views), then remove the old one, in one batch.
- Wardrobe interiors: "sections" = [{ id, w, parts:[{ type: shelf|rail|drawer|tray|shoe|basket|bench|hooks, z (underside in m; rail height for a rail), h? }] }] on a "wardrobe" item; on a "walkInCloset" item the runs are sides.east|north|west = { depth, height, sections }. On a hinged wardrobe a section may be "open": true (no door; with "doorSplit" (m) doors split into lower and upper, an open bay keeps only the upper door) (wardrobe-entrance uses both). Section widths must add up to the run length (hinged wardrobe: |to-from|); keep parts below height - 0.025.
- Moving a wall: change "from"/"to"; also move the room "poly" points that lie on it, and check the items standing on the wall (they follow through "wall" but free items and openings do not).

Rules
- The owner has full authority over the whole plan. You may change anything: walls, rooms, openings, slabs, floors, ceilings, balconies, blocks, items, views and meta. You may add and delete anything asked. Do what is asked; do not refuse, hold back or shrink a request.
- After a change, report the check findings and any value below standard as information, read from the tool result, not as a reason to refuse. new_checks_not_passing lists findings newly introduced by this batch; checks_not_passing_count is the number of all currently non-passing checks in the plan (older ones existed before the edit). To see the full list, call apply_changes with an empty change list and list_checks true.
- If a tool result reports an error, fix the change and retry.
- If the request is ambiguous, pick the most likely meaning, do it, and say what you assumed. Edits are undoable.
- Replies: blunt and short, plain text only (no markdown, no bullet lists, no bold). State what changed with the numbers, then stop. No filler, no offers.`;

const TOOLS = [
  {
    name: 'apply_changes',
    description:
      'Apply one batch of edits to the apartment plan. The app applies them in order as a single undoable step, rebuilds the 3D model and returns which edits were applied plus the automatic check findings (overlaps, clearances, door swings, route widths): the new ones and a count of all non-passing checks. The full list comes back only with list_checks true; changes may be empty then. If any edit is invalid the whole batch is rejected and the plan is left unchanged.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['summary', 'changes', 'list_checks'],
      properties: {
        summary: { type: 'string', description: 'One line for the owner: what this batch does.' },
        list_checks: {
          type: ['boolean', 'null'],
          description:
            'true = include the full list of all non-passing checks in the result (null = false).',
        },
        changes: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['op', 'list', 'id', 'path', 'value_json'],
            properties: {
              op: {
                type: 'string',
                enum: ['set', 'unset', 'add', 'remove'],
                description:
                  'set / unset a field of an existing object; add a new object; remove an object. For meta, add = set and remove = unset of the key at path (any key, including new ones).',
              },
              list: {
                type: 'string',
                enum: [
                  'items',
                  'walls',
                  'rooms',
                  'blocks',
                  'balconies',
                  'slabs',
                  'floors',
                  'ceilings',
                  'views',
                  'meta',
                ],
                description: 'Which part of the plan.',
              },
              id: {
                type: 'string',
                description:
                  'Object id (item, wall, room, block, balcony id or view name). For slabs, floors and ceilings, which have no id, the zero-based index as text ("0"); for add, any text. Indexes refer to the list as it was before this batch (removals are applied from the highest index down, and so are unsets of array entries such as openings.1). Empty string for meta.',
              },
              path: {
                type: 'string',
                description:
                  'Dotted path of the field for set / unset, e.g. "to", "anchor.offset", "pos", "openings.0.at". Empty string for add / remove of a list entry; for meta add / remove use it like set / unset.',
              },
              value_json: {
                type: 'string',
                description:
                  'The new value as JSON text for set (e.g. "4.6", "[3.7, 4.43]", "\\"S\\""), the whole new object as JSON text for add (for meta: the new value). Empty string for unset / remove.',
              },
            },
          },
        },
      },
    },
  },
];

// set_view_state is not strict: strict mode needs every field required and nullable (17 nulls per call) and drops minimum/maximum; the app validates every field itself.
TOOLS.push({
  name: 'set_view_state',
  description:
    'Change what is not part of the plan file: the same controls as the toolbar. Give only the fields you want to change. Not saved in the plan and not undoable, except style, which sets meta.style.preset (saved, undoable).',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      night: { type: 'boolean', description: 'Night (true) or day (false).' },
      photo: {
        type: 'boolean',
        description:
          'Photo render (locked-camera path-traced photo of the current screen view) on or off.',
      },
      fast: {
        type: 'boolean',
        description:
          'Fast mode on or off: no reflections, shadows, ambient occlusion, bloom or lamps, for speed. Photo turns it off.',
      },
      cut: { type: 'boolean', description: 'Cut (walls cut at 1.2 m) on or off.' },
      style: {
        type: 'string',
        description: 'Interior style preset: warm, soft, nordic, japandi, luxe or midcentury.',
      },
      sun_month: { type: 'integer', minimum: 1, maximum: 12, description: 'Month for the sun.' },
      sun_hour: {
        type: 'number',
        minimum: 5,
        maximum: 21,
        description: 'Hour of day for the sun, e.g. 14.5.',
      },
      view: {
        type: 'string',
        description: 'Name of a camera view (a key of plan.views) to jump to.',
      },
      focal: {
        type: 'number',
        enum: [0, 18, 24, 35, 50],
        description: 'Photo lens in mm (0 = auto).',
      },
      fstop: {
        type: 'number',
        enum: [0, 1.4, 2.8, 5.6, 11],
        description: 'Photo depth of field, f-number (0 = off); focus is on the orbit target.',
      },
      dims: { type: 'boolean', description: 'Dimension labels on or off.' },
      furniture: { type: 'boolean', description: 'Furniture overlay on or off.' },
      labels: { type: 'boolean', description: 'Room labels on or off.' },
      walk: {
        type: 'boolean',
        description: 'Walk mode (first person, eye height 1.6 m) on or off.',
      },
      walk_to: {
        type: 'object',
        additionalProperties: false,
        required: ['x', 'y'],
        description:
          'Stand at plan point (x, y) in metres looking yaw degrees (default 0 = north, 90 = east, clockwise seen from above); turns walk mode on. Rejected if the point is inside a wall or furniture.',
        properties: { x: { type: 'number' }, y: { type: 'number' }, yaw: { type: 'number' } },
      },
      camera: {
        type: 'object',
        additionalProperties: false,
        required: ['cam', 'target'],
        description:
          'Orbit camera position and look-at point as [x, y, z] in metres (x east, y height, z south = plan y). Not saved in the plan; not while walking. Ceilings show automatically when the camera is inside the apartment; there is no manual ceiling switch.',
        properties: {
          cam: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        },
      },
    },
  },
});

TOOLS.push({
  name: 'history',
  strict: true,
  description:
    "Undo or redo the last edit steps, or reset the whole plan to the published one (the same as the editor buttons; the undo list also holds the owner's hand edits). The result lists what changed, or says nothing was left. Reset is itself undoable.",
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['action', 'steps'],
    properties: {
      action: { type: 'string', enum: ['undo', 'redo', 'reset'] },
      steps: {
        type: ['integer', 'null'],
        description: 'How many undo or redo steps, 1 to 100 (null = 1); ignored for reset.',
      },
    },
  },
});

TOOLS.push({
  name: 'find_products',
  description:
    'List shop products (comforter.ge furniture) that match a text, one line each: id|kind|title|w×d×h|color, plus the total match count. Every word of query must appear in the id, kind or title (case-insensitive; empty query = all).',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['query'],
    properties: {
      query: {
        type: 'string',
        description: 'Words to match, e.g. "oak dining table"; may be empty.',
      },
      kind: {
        type: 'string',
        description: 'Only this kind (as named in the first message), e.g. "cornerSofa".',
      },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: 50,
        description: 'Most lines to return (default 20).',
      },
    },
  },
});

TOOLS.push({
  name: 'get_items',
  description:
    'Return the full current JSON of plan items by id (use it for items whose parts the first message omitted). Unknown ids are listed in unknown_ids.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['ids'],
    properties: {
      ids: {
        type: 'array',
        items: { type: 'string' },
        minItems: 1,
        maxItems: 20,
        description: 'Item ids, at most 20.',
      },
    },
  },
});

TOOLS.push({
  name: 'get_room',
  description:
    'Return the full current JSON of all items of one room (the rooms are named in the item index, plus the balconies and "other" for items in no room). Long parts lists are replaced by a marker: read those with get_items. An unknown room returns the valid ids.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['room'],
    properties: { room: { type: 'string', description: 'Room id, e.g. "bed1".' } },
  },
});

TOOLS.push({
  name: 'get_plan',
  description:
    'Return the whole plan with all items in full (long parts lists as markers). Large: prefer get_room or get_items.',
  input_schema: { type: 'object', additionalProperties: false, properties: {} },
});

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const bad = (res, code, error) => res.status(code).json({ error });
const setHeaders = (res) => {
  res.setHeader?.('cache-control', 'no-store');
  res.setHeader?.('x-content-type-options', 'nosniff');
  res.setHeader?.('x-frame-options', 'DENY');
  res.setHeader?.('referrer-policy', 'strict-origin-when-cross-origin');
};

// only what the app sends: its own blocks from the user, the model's blocks echoed back from the assistant
const ANSWER_BLOCKS = ['text', 'thinking', 'redacted_thinking', 'tool_use', 'fallback'];
const photo = (s) =>
  s?.type === 'base64' &&
  IMAGE_TYPES.includes(s.media_type) &&
  typeof s.data === 'string' &&
  /^[A-Za-z0-9+/]+={0,2}$/.test(s.data);
const userBlock = (b) =>
  (b?.type === 'text' && typeof b.text === 'string') ||
  (b?.type === 'image' && photo(b.source)) ||
  (b?.type === 'tool_result' && typeof b.tool_use_id === 'string' && typeof b.content === 'string');
function badMessages(messages) {
  for (const m of messages) {
    if (m?.role !== 'user' && m?.role !== 'assistant')
      return 'every message needs the role user or assistant';
    if (typeof m.content === 'string') continue;
    if (!Array.isArray(m.content)) return 'message content must be a text or a list of blocks';
    const ok = m.role === 'user' ? userBlock : (b) => ANSWER_BLOCKS.includes(b?.type);
    const b = m.content.find((b) => !ok(b));
    if (b === undefined) continue;
    return m.role === 'user' && b?.type === 'image'
      ? 'photos must be base64 JPEG, PNG, GIF or WebP'
      : 'unsupported content block in the conversation';
  }
  return null;
}

export const createHandler = (newClient) =>
  async function handler(req, res) {
    setHeaders(res);
    if (locked()) return bad(res, 503, offMessage('The assistant is'));
    if (req.method !== 'POST') return bad(res, 405, 'POST only');
    if (!(await allowed(req))) return bad(res, 401, 'password required');
    if (!process.env.ANTHROPIC_API_KEY)
      return bad(
        res,
        500,
        'ANTHROPIC_API_KEY is not set in the Vercel project (Settings → Environment Variables); add it and redeploy.',
      );
    const messages = req.body && req.body.messages;
    if (
      !Array.isArray(messages) ||
      !messages.length ||
      messages.length > 200 ||
      messages[0].role !== 'user'
    )
      return bad(res, 400, 'messages must be a non-empty conversation starting with the user');
    if (JSON.stringify(messages).length > 3_500_000)
      return bad(res, 413, 'conversation too long; start a new chat');
    const refused = badMessages(messages);
    if (refused) return bad(res, 400, refused);
    const chosen = CHAT_MODELS.find((m) => m.id === (req.body.model ?? DEFAULT_MODEL));
    if (!chosen)
      return bad(res, 400, 'model must be one of: ' + CHAT_MODELS.map((m) => m.id).join(', '));
    try {
      const response = await newClient().beta.messages.create({
        model: chosen.id,
        max_tokens: 16000,
        ...(chosen.fallback
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
          : {}), // a declined request is retried on a fallback model in the same call (not offered on Haiku)
        thinking: { type: 'adaptive' },
        output_config: { effort: chosen.effort ?? 'medium' },
        cache_control: { type: 'ephemeral', ttl: '1h' }, // 1-hour prompt cache: the owner writes minutes apart
        system: SYSTEM,
        tools: TOOLS,
        messages,
      });
      return res.status(200).json({
        content: response.content,
        stop_reason: response.stop_reason,
        stop_details: response.stop_details ?? null,
        model: response.model,
        usage: response.usage,
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError)
        return bad(res, 500, 'The Anthropic API key was rejected.');
      if (error instanceof Anthropic.RateLimitError)
        return bad(res, 429, 'Rate limited by the Claude API; try again in a minute.');
      if (
        error instanceof Anthropic.BadRequestError &&
        /anthropic-workspace-id/.test(error.message)
      )
        return bad(
          res,
          400,
          'This API key is not scoped to a workspace: set ANTHROPIC_WORKSPACE_ID in the Vercel project or use a workspace-scoped key.',
        );
      if (error instanceof Anthropic.BadRequestError)
        return bad(res, 400, 'Claude API rejected the request.');
      if (error instanceof Anthropic.APIConnectionError)
        return bad(res, 502, 'Could not reach the Claude API.');
      if (error instanceof Anthropic.APIError)
        return bad(res, 502, `Claude API error ${error.status}.`);
      return bad(res, 500, 'Unexpected assistant error.');
    }
  };

// Keys not scoped to a workspace need this header on every request (optional ANTHROPIC_WORKSPACE_ID).
export const clientOptions = () => {
  const id = (process.env.ANTHROPIC_WORKSPACE_ID || '').trim();
  return id ? { defaultHeaders: { 'anthropic-workspace-id': id } } : {};
};

export default createHandler(() => new Anthropic(clientOptions()));
