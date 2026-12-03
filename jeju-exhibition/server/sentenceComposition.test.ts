import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test, { after, beforeEach } from 'node:test';
import { generateCloudSentence, parseSentenceCandidates, selectReviewedSentence } from './sentenceComposition.js';
import { sentenceText, sentenceWords } from '../shared/wordCloud.js';

const known = ['새벽', '보람'];
const first = '새벽을 각자의 몸짓으로 표현한 우리는 함께 장면을 완성하는 보람을 나누었다.';
const second = '우리는 서로 다른 손끝으로 새벽을 그리며 함께 채운 그림에 보람을 담았다.';
const acceptedReview = {
  best: 1, natural: true, coherent: true, usesWords: true, themeAligned: true, respectful: true,
  themeEvidence: '서로 다른 손끝으로 새벽을 그리며 함께 채운 그림'
};
const originalOrigin = process.env.OLLAMA_URL;
let calls: unknown[] = [];
let rejectReview = false;
let malformed = false;
let stallBody = false;
let expireOnReview: (() => void) | undefined;
let wrongPair = false;
let writerCandidates: string[] | undefined;
let rewriteCandidate: string | undefined;
let reviewOverrides: Record<string, unknown> = {};
const mock = createServer((request, response) =>
{
  let body = '';
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () =>
  {
    const call = JSON.parse(body);
    calls.push(call);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    if (stallBody) { response.flushHeaders(); return; }
    if (expireOnReview && calls.length === 2) { response.flushHeaders(); expireOnReview(); return; }
    let content: unknown;
    if (call.format.properties.candidates?.maxItems === 1) content = { candidates: rewriteCandidate ? [rewriteCandidate] : [] };
    else if (call.format.properties.candidates) content = { candidates: writerCandidates ?? (wrongPair ? ['서로의 대답을 듣고 나니 마음에 평화가 찾아왔다.'] : [first, second]) };
    else content = { ...acceptedReview, best: rejectReview ? -1 : 1, coherent: !rejectReview, ...reviewOverrides };
    const output = JSON.stringify({ message: { content: malformed ? '{invalid' : JSON.stringify(content) } });
    response.end(output);
  });
});
await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${(mock.address() as { port: number }).port}`;
beforeEach(() => { process.env.OLLAMA_URL = origin; calls = []; rejectReview = false; malformed = false; stallBody = false; expireOnReview = undefined; wrongPair = false; writerCandidates = undefined; rewriteCandidate = undefined; reviewOverrides = {}; });
after(async () =>
{
  if (originalOrigin === undefined) delete process.env.OLLAMA_URL;
  else process.env.OLLAMA_URL = originalOrigin;
  mock.closeAllConnections(); await new Promise<void>((resolve) => mock.close(() => resolve()));
});

test('the model writes sentences and an independent review selects the displayed candidate', async () =>
{
  const result = await generateCloudSentence(known, new AbortController().signal);
  assert.ok(result); assert.equal(sentenceText(result), second);
  assert.deepEqual(sentenceWords(result), known);
  assert.equal(calls.length, 2);
  const writer = calls[0] as { format: { type: string; properties: { candidates: { items: { type: string } } } }; messages: { content: string }[] };
  assert.equal(writer.format.type, 'object');
  assert.equal(writer.format.properties.candidates.items.type, 'string');
  assert.ok(writer.messages[0].content.includes(JSON.stringify(known)));
  const reviewer = calls[1] as { messages: { content: string }[] };
  assert.ok(reviewer.messages[0].content.includes(JSON.stringify([first, second])));
  assert.ok(writer.messages[0].content.includes('장애예술페스타 열린 감각'));
  assert.ok(reviewer.messages[0].content.includes('themeAligned'));
  assert.ok(reviewer.messages[0].content.includes('respectful'));
  assert.ok(reviewer.messages[0].content.includes('themeEvidence'));
});

test('a negative semantic review or missing review flags never publishes a candidate', async () =>
{
  rejectReview = true;
  assert.equal(await generateCloudSentence(known, new AbortController().signal), null);
  const candidates = parseSentenceCandidates({ candidates: [first, first] }, known);
  assert.equal(candidates.length, 1);
  for (const review of [null, { best: 0 }, { best: 0, natural: true, coherent: false, usesWords: true },
    { best: 99, natural: true, coherent: true, usesWords: true }]) assert.equal(selectReviewedSentence(review, candidates), null);
});

test('malformed model output does not proceed to review', async () =>
{
  malformed = true;
  await assert.rejects(generateCloudSentence(known, new AbortController().signal));
  assert.equal(calls.length, 1);
});

test('the deadline bounds stalled response bodies and cancellation stops the complete pipeline', async () =>
{
  stallBody = true;
  const start = Date.now();
  await assert.rejects(generateCloudSentence(known, new AbortController().signal, { timeoutMs: 100 }));
  assert.ok(Date.now() - start < 1000);
  const controller = new AbortController();
  const task = generateCloudSentence(known, controller.signal);
  controller.abort();
  await assert.rejects(task);
});

test('writing and reviewing share one total deadline instead of restarting the clock', async (t) =>
{
  const deadline = new AbortController();
  const timedOut = new DOMException('deadline', 'TimeoutError');
  const timer = t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    assert.equal(ms, 120);
    return deadline.signal;
  });
  expireOnReview = () => deadline.abort(timedOut);
  await assert.rejects(generateCloudSentence(known, new AbortController().signal, { timeoutMs: 120 }), { name: 'TimeoutError' });
  assert.equal(calls.length, 2);
  assert.equal(timer.mock.callCount(), 1);
});


test('the model cannot replace the randomly selected pair, omit an anchor or choose from a larger pool', async () =>
{
  wrongPair = true;
  assert.equal(await generateCloudSentence(known, new AbortController().signal), null);
  assert.equal(calls.length, 1);
  for (const words of [[], ['새벽'], ['새벽', '새벽'], ['새벽', '보람', '평화']])
    assert.equal(await generateCloudSentence(words, new AbortController().signal), null);
  assert.equal(calls.length, 1);
  assert.deepEqual(parseSentenceCandidates({ candidates: ['새벽에 이웃의 일을 도와주고 집으로 돌아왔다.'] }, known), []);
});


test('verbatim archived sentences are rejected before review and supplied as examples to avoid', async () =>
{
  assert.equal(await generateCloudSentence(known, new AbortController().signal, { avoidSentences: [first, second] }), null);
  assert.equal(calls.length, 1);
  const writer = calls[0] as { messages: { content: string }[] };
  assert.ok(writer.messages[0].content.includes(first));
  assert.ok(writer.messages[0].content.includes('반복 금지'));
});


test('grammatical sentences without the exhibition theme never pass the review gate', () =>
{
  const candidates = parseSentenceCandidates({ candidates: [first, second] }, known);
  const review = { ...acceptedReview, themeAligned: undefined };
  assert.equal(selectReviewedSentence(review, candidates), null);
  assert.equal(selectReviewedSentence({ ...review, themeAligned: false }, candidates), null);
  assert.equal(selectReviewedSentence({ ...review, themeAligned: 'true' }, candidates), null);
  assert.equal(selectReviewedSentence({ ...review, themeAligned: true }, candidates)?.id, candidates[1].id);
});

test('grounded poetic and inflected actions reach review using just the sentence text', () =>
{
  const text = '서로 다른 손끝으로 함께 빚은 바다에 각자의 기억이 포개졌다.';
  const candidates = parseSentenceCandidates({ candidates: [text] }, ['바다', '기억']);
  assert.deepEqual(candidates.map(sentenceText), [text]);
});

test('a duplicate ending or a missing or repeated word does not block a valid second candidate', () =>
{
  for (const invalid of [
    null, { text: first }, first + ' 다.', first.replace('보람', '평화'), first.replace('보람', '보람과 보람')
  ])
  {
    const candidates = parseSentenceCandidates({ candidates: [invalid, second] }, known);
    assert.deepEqual(candidates.map(sentenceText), [second]);
  }
});

test('a declarative ending without a final period can reach review', () =>
{
  const candidates = parseSentenceCandidates({ candidates: [second.slice(0, -1)] }, known);
  assert.deepEqual(candidates.map(sentenceText), [second]);
});

test('theme evidence must come from the selected sentence and every semantic flag must be true', () =>
{
  const candidates = parseSentenceCandidates({ candidates: [first, second] }, known);
  for (const themeEvidence of [undefined, null, '', '함께', '모두가 동등하게 작품을 만들었다.', '각자의 몸짓으로 표현한'])
    assert.equal(selectReviewedSentence({ ...acceptedReview, themeEvidence }, candidates), null);
  for (const flag of ['natural', 'coherent', 'usesWords', 'themeAligned', 'respectful'])
    for (const value of [undefined, false, 'true'])
      assert.equal(selectReviewedSentence({ ...acceptedReview, [flag]: value }, candidates), null);
  for (const best of [-1, 99, '1', 0.5])
    assert.equal(selectReviewedSentence({ ...acceptedReview, best }, candidates), null);
});

test('an exact quote about an object acting alone is not evidence of shared expression', () =>
{
  const text = '대답한 새벽의 불꽃이 야경을 가득 채웠다.';
  const candidates = parseSentenceCandidates({ candidates: [text] }, ['새벽', '대답']);
  assert.equal(candidates.length, 1);
  assert.equal(selectReviewedSentence({ ...acceptedReview, best: 0, themeEvidence: text }, candidates), null);
});

test('a fabricated theme explanation cannot publish a model sentence', async () =>
{
  reviewOverrides = { themeEvidence: '장애와 비장애가 어우러지는 참여형 예술이다.' };
  assert.equal(await generateCloudSentence(known, new AbortController().signal), null);
  assert.equal(calls.length, 2);
});

test('a negative respect judgment cannot publish a model sentence', async () =>
{
  reviewOverrides = { respectful: false };
  assert.equal(await generateCloudSentence(known, new AbortController().signal), null);
  assert.equal(calls.length, 2);
});

test('the reviewer selects from the remaining candidates after repeated text is removed', async () =>
{
  reviewOverrides = { best: 0 };
  const result = await generateCloudSentence(known, new AbortController().signal, { avoidSentences: [first] });
  assert.ok(result);
  assert.equal(sentenceText(result), second);
  const reviewer = calls[1] as { format: { properties: { best: { enum: number[] } } } };
  assert.deepEqual(reviewer.format.properties.best.enum, [-1, 0]);
});

test('school rejects a repeated image frame across different word pairs before the reviewer call', async () =>
{
  const { validateModelSentence } = await import('./sentenceComposition.js');
  const old = [first, second].map((line) => validateModelSentence({
    words: ['아침', '평화'], text: line.replace('새벽', '아침').replace('보람', '평화')
  }, ['아침', '평화'])!);
  const result = await generateCloudSentence(known, new AbortController().signal, { profile: 'school', recent: old });
  assert.equal(result, null);
  assert.equal(calls.length, 2);
  const retry = calls[1] as { format: { properties: { candidates: { maxItems: number } } } };
  assert.equal(retry.format.properties.candidates.maxItems, 1);
});

test('school accepts only declarative lines and rejects questions', () =>
{
  const question = '불이 꺼진 창에 달 하나와 바다 하나를 그려 놓은 이는 누구일까?';
  const statement = '불이 꺼진 창에 달 하나와 바다 하나가 나란히 비친다.';
  assert.equal(parseSentenceCandidates({ candidates: [question] }, ['달', '바다'], 'school').length, 0);
  assert.equal(parseSentenceCandidates({ candidates: [statement] }, ['달', '바다'], 'school').length, 1);
  assert.equal(parseSentenceCandidates({ candidates: [question] }, ['달', '바다']).length, 0);
});

test('school accepts a poetic image from the reviewed candidate without requiring a two-person scene', async () =>
{
  reviewOverrides = { best: 0, grammarOK: true, image: '각자의 몸짓으로 표현한' };
  const selected = await generateCloudSentence(known, new AbortController().signal, { profile: 'school', turn: 2 });
  assert.ok(selected);
  assert.equal(sentenceText(selected), first);
  assert.equal(calls.length, 2);
});

test('the school reviewer can only select a surviving candidate for the original pair', async () =>
{
  const bad = '파도가 숨을 끊고, 바다 위로 흔들리는 빛을 쏘는다.';
  const good = '파도가 잠시 멎자 물새 한 마리가 숨을 내쉰다.';
  writerCandidates = [bad, good];
  reviewOverrides = { best: 0, grammarOK: true, image: '물새 한 마리가' };
  const selected = await generateCloudSentence(['파도', '숨'], new AbortController().signal, { profile: 'school' });
  assert.ok(selected);
  assert.equal(sentenceText(selected), good);
  const review = calls[1] as { messages: { content: string }[] };
  assert.ok(!review.messages[0].content.includes(bad));
});

test('school requires an explicit affirmative grammar verdict even for a correctly quoted image', async () =>
{
  for (const grammarOK of [false, undefined, 'true'])
  {
    calls = [];
    reviewOverrides = { best: 0, grammarOK, image: '각자의 몸짓으로 표현한' };
    assert.equal(await generateCloudSentence(known, new AbortController().signal, { profile: 'school' }), null);
  }
});

test('school can recover both invalid drafts with one short rewrite subject to the same checks and deadline', async (t) =>
{
  const bad = '물속의 파도가 숨을 모아 저 달을 쏘는다.';
  const good = '파도가 기울자 숨 한 줄기가 모래 틈을 지난다.';
  writerCandidates = [bad, bad];
  rewriteCandidate = good;
  reviewOverrides = { best: 0, grammarOK: true, image: '모래 틈을 지난다' };
  const timer = t.mock.method(AbortSignal, 'timeout', () => new AbortController().signal);
  const selected = await generateCloudSentence(['파도', '숨'], new AbortController().signal, { profile: 'school' });
  assert.ok(selected);
  assert.equal(sentenceText(selected), good);
  assert.equal(calls.length, 3);
  assert.equal(timer.mock.callCount(), 1);
  calls = [];
  rewriteCandidate = bad;
  assert.equal(await generateCloudSentence(['파도', '숨'], new AbortController().signal, { profile: 'school' }), null);
  assert.equal(calls.length, 2);
});
