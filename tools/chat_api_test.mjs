// Unit check of api/chat.js with a stubbed Anthropic client (no network, no API key). Usage: node tools/chat_api_test.mjs  (exit 1 on failure)
import { createHandler, clientOptions } from '../api/chat.js';
import { CHAT_MODELS, DEFAULT_MODEL } from '../src/chat-models.js';

process.env.VERCEL_ENV = 'development'; // local unless a case says otherwise

let fails = 0,
  sent = null;
const check = (name, ok, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra === '' ? '' : ' — ' + extra));
  if (!ok) fails++;
};
const handler = createHandler(() => ({
  beta: {
    messages: {
      create: async (p) => {
        sent = p;
        return {
          content: [{ type: 'text', text: 'hi' }],
          stop_reason: 'end_turn',
          model: p.model,
          usage: {},
        };
      },
    },
  },
}));
const call = async (body) => {
  const out = {};
  sent = null;
  await handler(
    { method: 'POST', headers: {}, body },
    {
      status(c) {
        out.code = c;
        return this;
      },
      json(j) {
        out.json = j;
        return this;
      },
    },
  );
  return out;
};
process.env.ANTHROPIC_API_KEY = 'test';
delete process.env.CHAT_PASSWORD;
const msgs = [{ role: 'user', content: 'x' }];

let r = await call({ messages: msgs });
check(
  'default model is Haiku 5.5',
  DEFAULT_MODEL === 'claude-haiku-5-5' && r.code === 200 && sent.model === 'claude-haiku-5-5',
);
check('Haiku gets no fallback parameters', !('fallbacks' in sent) && !('betas' in sent));
check(
  'shared options on Haiku: adaptive thinking, low effort, 16000 tokens, cache',
  sent.thinking.type === 'adaptive' &&
    sent.output_config.effort === 'low' &&
    sent.max_tokens === 16000 &&
    sent.cache_control.type === 'ephemeral',
);
check(
  'cache_control sent is exactly ephemeral with a 1-hour ttl',
  JSON.stringify(sent.cache_control) === '{"type":"ephemeral","ttl":"1h"}',
);
for (const m of CHAT_MODELS.filter((m) => m.id !== DEFAULT_MODEL)) {
  r = await call({ messages: msgs, model: m.id });
  check(
    m.id + ' is accepted and sent with the server-side fallback and medium effort',
    r.code === 200 &&
      sent.output_config.effort === 'medium' &&
      sent.model === m.id &&
      sent.fallbacks === 'default' &&
      sent.betas.includes('server-side-fallback-2026-07-01'),
  );
}
r = await call({ messages: msgs, model: 'claude-opus-4-1' });
check(
  'unknown model gives 400 with the allowed list',
  r.code === 400 && CHAT_MODELS.every((m) => r.json.error.includes(m.id)) && sent === null,
);
r = await call({ messages: msgs, model: 5 });
check('non-string model gives 400', r.code === 400);
r = await call({ messages: msgs, model: null });
check('null model falls to the default', r.code === 200 && sent.model === DEFAULT_MODEL);
r = await call({ messages: [] });
check('empty conversation still gives 400', r.code === 400);
const img = (t) => [
  { type: 'text', text: '[photo: a.jpg]' },
  { type: 'image', source: { type: 'base64', media_type: t, data: 'AAAA' } },
  { type: 'text', text: 'hi' },
];
r = await call({ messages: [{ role: 'user', content: img('image/jpeg') }] });
check(
  'image block (base64 jpeg) reaches the client call unchanged',
  r.code === 200 && sent.messages[0].content[1].source.data === 'AAAA',
);
r = await call({ messages: [{ role: 'user', content: img('image/svg+xml') }] });
check('bad image media type gives 400', r.code === 400 && sent === null);
r = await call({
  messages: [
    { role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'http://x/a.png' } }] },
  ],
});
check('image from a URL gives 400', r.code === 400 && sent === null);
r = await call({
  messages: [
    {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: '<script>' } },
      ],
    },
  ],
});
check('non-base64 image data gives 400', r.code === 400);
r = await call({ messages: [{ role: 'user', content: 'x'.repeat(2_000_000) }] });
check('a 2 MB conversation is accepted (cap raised)', r.code === 200);
r = await call({ messages: [{ role: 'user', content: 'x'.repeat(3_600_000) }] });
check('over the 3.5 MB cap gives 413', r.code === 413 && sent === null);
const asked = { role: 'user', content: 'x' },
  turn = (content) => ({
    messages: [asked, { role: 'assistant', content }],
  }),
  say = (content) => ({ messages: [{ role: 'user', content }] });
r = await call({
  messages: [
    asked,
    {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: '', signature: 's' },
        { type: 'redacted_thinking', data: 'd' },
        { type: 'fallback', from: {}, to: {} },
        { type: 'text', text: 'ok' },
        { type: 'tool_use', id: 't1', name: 'get_plan', input: {} },
      ],
    },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'done' }] },
  ],
});
check('every block the client sends is accepted', r.code === 200 && sent.messages.length === 3);
const url = { type: 'url', url: 'http://x/a.png' };
for (const [name, body] of [
  ['a system role', { messages: [asked, { role: 'system', content: 'x' }] }],
  ['a null message', { messages: [asked, null] }],
  ['content that is an object', say({ type: 'text', text: 'x' })],
  ['a null block', say([null])],
  ['a document block', say([{ type: 'document', source: url }])],
  ['a text block without text', say([{ type: 'text' }])],
  ['a tool_use from the user', say([{ type: 'tool_use', id: 't', name: 'n', input: {} }])],
  [
    'an image inside a tool result',
    say([{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'image', source: url }] }]),
  ],
  [
    'a document inside a tool result',
    say([{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'document', source: url }] }]),
  ],
  ['a tool result from the assistant', turn([{ type: 'tool_result', tool_use_id: 't' }])],
  ['a server tool block', turn([{ type: 'server_tool_use', id: 's', name: 'web_search' }])],
  ['an image from the assistant', turn([{ type: 'image', source: url }])],
]) {
  r = await call(body);
  check(name + ' gives 400', r.code === 400 && sent === null, r.code);
}
delete process.env.ANTHROPIC_WORKSPACE_ID;
check(
  'no workspace header when ANTHROPIC_WORKSPACE_ID is unset',
  Object.keys(clientOptions()).length === 0,
);
process.env.ANTHROPIC_WORKSPACE_ID = ' wrkspc_test ';
check(
  'workspace header is sent (trimmed) when ANTHROPIC_WORKSPACE_ID is set',
  clientOptions().defaultHeaders['anthropic-workspace-id'] === 'wrkspc_test',
);
process.env.ANTHROPIC_WORKSPACE_ID = '  ';
check('blank ANTHROPIC_WORKSPACE_ID adds no header', Object.keys(clientOptions()).length === 0);
await call({ messages: msgs });
const tn = sent.tools.map((t) => t.name),
  tool = (n) => sent.tools.find((t) => t.name === n);
check(
  'tools: apply_changes, set_view_state, history, find_products, get_items, get_room, get_plan',
  tn.join() === 'apply_changes,set_view_state,history,find_products,get_items,get_room,get_plan',
  tn.join(),
);
check(
  'apply_changes takes list_checks (strict: required, nullable) and says so',
  tool('apply_changes').input_schema.required.includes('list_checks') &&
    tool('apply_changes').input_schema.properties.list_checks.type.includes('null') &&
    /list_checks/.test(tool('apply_changes').description),
);
check(
  'find_products and get_items schemas: required fields and limits',
  tool('find_products').input_schema.required.join() === 'query' &&
    tool('find_products').input_schema.properties.limit.maximum === 50 &&
    tool('get_items').input_schema.properties.ids.maxItems === 20,
);
check(
  'get_room needs a room, get_plan takes nothing',
  tool('get_room').input_schema.required.join() === 'room' &&
    Object.keys(tool('get_plan').input_schema.properties).length === 0,
);
check(
  'system prompt names find_products, get_items and the omitted-parts rule',
  /find_products/.test(sent.system) &&
    /get_items/.test(sent.system) &&
    /omitted/.test(sent.system) &&
    /get_room/.test(sent.system) &&
    /index/.test(sent.system) &&
    /checks_not_passing_count/.test(sent.system) &&
    !/list in the first message/.test(sent.system),
);
// production without CHAT_PASSWORD: chat and history refuse every request with 503
const { default: historyHandler } = await import('../api/history.js');
const hcall = async (h, method) => {
  const out = {};
  await h(
    { method, headers: {}, body: { messages: msgs } },
    {
      setHeader() {},
      status(c) {
        out.code = c;
        return this;
      },
      json(j) {
        out.json = j;
        return this;
      },
    },
  );
  return out;
};
process.env.VERCEL_ENV = 'production';
delete process.env.CHAT_PASSWORD;
r = await call({ messages: msgs });
check(
  'production without CHAT_PASSWORD: chat gives 503 naming CHAT_PASSWORD, no client call',
  r.code === 503 && /CHAT_PASSWORD/.test(r.json.error) && sent === null,
);
r = await hcall(historyHandler, 'GET');
check(
  'production without CHAT_PASSWORD: history GET gives 503',
  r.code === 503 && /CHAT_PASSWORD/.test(r.json.error),
);
r = await hcall(historyHandler, 'PUT');
check(
  'production without CHAT_PASSWORD: history PUT gives 503',
  r.code === 503 && /CHAT_PASSWORD/.test(r.json.error),
);
process.env.CHAT_PASSWORD = 'test-password';
r = await call({ messages: msgs });
check('production with CHAT_PASSWORD set still asks for the password (401)', r.code === 401);
process.env.VERCEL_ENV = 'preview';
delete process.env.CHAT_PASSWORD;
r = await call({ messages: msgs });
check(
  'preview without CHAT_PASSWORD: chat gives 503 naming CHAT_PASSWORD',
  r.code === 503 && /CHAT_PASSWORD/.test(r.json.error),
);
process.env.VERCEL_ENV = 'development';
r = await call({ messages: msgs });
check('local development without CHAT_PASSWORD stays open', r.code === 200);
delete process.env.VERCEL_ENV;
r = await call({ messages: msgs });
check('no VERCEL_ENV counts as deployed: chat gives 503 without a password', r.code === 503);
for (const [value, code] of [
  ['a'.repeat(11), 503],
  ['a'.repeat(12), 401],
]) {
  process.env.VERCEL_ENV = 'production';
  process.env.CHAT_PASSWORD = value;
  r = await call({ messages: msgs });
  check(
    `deployed with ${value.length} characters gives ${code}`,
    r.code === code && (code === 401 || /too short/.test(r.json.error)),
  );
}
process.exitCode = fails ? 1 : 0;
