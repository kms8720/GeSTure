import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, beforeEach } from 'node:test';
import { generateCloudSentence } from './sentenceComposition.js';
import { sentenceText } from '../shared/wordCloud.js';

// 하나의 가짜 서버가 Claude(/v1/messages)와 Ollama(/api/chat)를 함께 흉내 낸다.
const bad = '파도가 숨을 끊고, 바다 위로 흔들리는 빛을 쏘는다.';
const good = '파도가 잠시 멎자 물새 한 마리가 숨을 내쉰다.';
const review = { best: 0, grammarOK: true, image: '물새 한 마리가' };
let claudeCalls: any[] = [];
let ollamaCalls = 0;
let claudeFails = false;
const mock = createServer((request, response) =>
{
  let body = '';
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () =>
  {
    const call = JSON.parse(body);
    response.setHeader('Content-Type', 'application/json');
    if (request.url?.endsWith('/v1/messages'))
    {
      claudeCalls.push(call);
      if (claudeFails) { response.writeHead(400); response.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'test' } })); return; }
      const content = call.output_config.format.schema.properties.candidates ? { candidates: [bad, good] } : review;
      response.end(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: call.model, stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(content) }], usage: { input_tokens: 1, output_tokens: 1 } }));
      return;
    }
    ollamaCalls++;
    const content = call.format.properties.candidates ? { candidates: [bad, good] } : review;
    response.end(JSON.stringify({ message: { content: JSON.stringify(content) } }));
  });
});
await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${(mock.address() as { port: number }).port}`;
const saved = { ...process.env };
Object.assign(process.env, { SENTENCE_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: origin, OLLAMA_URL: origin });
beforeEach(() => { claudeCalls = []; ollamaCalls = 0; claudeFails = false; });
after(async () =>
{
  process.env = saved;
  mock.closeAllConnections(); await new Promise<void>((resolve) => mock.close(() => resolve()));
});

test('school sentences go to Claude Haiku with the same prompts and checks, without Ollama', async () =>
{
  const selected = await generateCloudSentence(['파도', '숨'], new AbortController().signal, { profile: 'school' });
  assert.equal(selected && sentenceText(selected), good);
  assert.equal(ollamaCalls, 0);
  assert.equal(claudeCalls.length, 2);
  assert.equal(claudeCalls[0].model, 'claude-haiku-5-5');
  assert.equal(claudeCalls[0].temperature, undefined);
  assert.ok(!JSON.stringify(claudeCalls[0].output_config).includes('maxItems'));
  assert.ok(!JSON.stringify(claudeCalls[0].output_config).includes('maxLength'));
});

test('a Claude failure falls back to the local model inside the same deadline', async () =>
{
  claudeFails = true;
  const selected = await generateCloudSentence(['파도', '숨'], new AbortController().signal, { profile: 'school' });
  assert.equal(selected && sentenceText(selected), good);
  assert.equal(claudeCalls.length, 2);
  assert.equal(ollamaCalls, 2);
});
