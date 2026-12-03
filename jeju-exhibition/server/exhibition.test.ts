import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, ChildProcess } from 'node:child_process';
import test, { before, after, beforeEach, afterEach } from 'node:test';
import { io, Socket } from 'socket.io-client';
import { createInitialHandState, FINGERS, POSE_CLASSES, type Finger, type HandState } from './poseClasses.js';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ParticipantState, ParticipationSummary } from './participantSessions.js';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until(predicate: () => boolean | Promise<boolean>, timeout = 4000): Promise<void>
{
  const startedAt = Date.now();
  while (!await predicate())
  {
    if (Date.now() - startedAt > timeout) throw new Error('조건을 기다리는 시간 초과');
    await delay(25);
  }
}
const key = 'test-operator-access-key';
const cloudDirectory = mkdtempSync(path.join(tmpdir(), 'gesture-exhibition-test-'));
let appProcess: ChildProcess;
let url = '';
let port = 0;
let mockPort = 0;
let modelDelay = 10;
let modelWord = '사랑';
let sockets: Socket[] = [];
const states = new Map<Socket, ParticipantState>();
const summaries = new Map<Socket, ParticipationSummary>();
const model = createServer((request, response) =>
{
  request.resume(); request.on('end', () =>
  {
    const word = modelWord;
    setTimeout(() => response.end(JSON.stringify({ message: { content: JSON.stringify({ correctedWord: word }) } })), modelDelay);
  });
});
const post = (route: string, body: unknown = {}, authorized = true) => fetch(url + route, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorized ? { Authorization: `Bearer ${key}` } : {}) },
  body: JSON.stringify(body)
});
const state = async () => (await (await fetch(url + '/recognition-state')).json()).recognitionState;
const hand = async () => (await (await fetch(url + '/hand-state')).json()).handState;

async function startApp(operatorKey = key, profile = 'jeju'): Promise<void>
{
  appProcess = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), SLOTS_PER_WORD: '6', POSE_HOLD_MS: '400', EXHIBITION_PROFILE: profile,
      SCHOOL_WORD_CLOUD_FILE: path.join(cloudDirectory, 'school.json'),
      OPERATOR_TOKEN: operatorKey, PUBLIC_ORIGIN: `http://192.168.50.10:${port}`, WIFI_SSID: 'GeSTure-test', WIFI_PASSWORD: 'guest-test',
      WORD_CLOUD_FILE: path.join(cloudDirectory, 'cloud.json'), EXHIBITION_STRICT: '1', OLLAMA_URL: `http://127.0.0.1:${mockPort}`, OLLAMA_TIMEOUT_MS: '700', WORD_DEADLINE_MS: '700' },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let errors = ''; appProcess.stderr?.on('data', (chunk) => { errors += chunk; });
  await until(async () =>
  {
    if (appProcess.exitCode !== null) throw new Error(errors || '서버 시작 실패');
    try { return (await fetch(url + '/health')).ok; } catch { return false; }
  });
}

async function stopApp(): Promise<void>
{
  if (appProcess.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => appProcess.once('exit', () => resolve()));
  appProcess.kill('SIGTERM'); await exited;
}

async function connectParticipant(index: number, reconnect = false, finger?: Finger): Promise<Socket>
{
  const socket = io(url, { autoConnect: false, transports: ['websocket'], reconnection: reconnect, reconnectionDelay: 100 });
  sockets.push(socket);
  socket.on('participant:state', (next) => states.set(socket, next));
  socket.on('participation:summary', (next) => summaries.set(socket, next));
  socket.on('connect', () => socket.emit('participant:join', { token: `integration-token-${index}`, finger }));
  socket.connect(); await until(() => states.has(socket)); return socket;
}

before(async () =>
{
  await new Promise<void>((resolve) => model.listen(0, '127.0.0.1', resolve));
  mockPort = (model.address() as { port: number }).port;
  const reservation = createServer();
  await new Promise<void>((resolve) => reservation.listen(0, '127.0.0.1', resolve));
  port = (reservation.address() as { port: number }).port;
  await new Promise<void>((resolve) => reservation.close(() => resolve()));
  url = `http://127.0.0.1:${port}`; await startApp();
});
beforeEach(async () =>
{
  modelDelay = 10; modelWord = '사랑';
  await post('/hand-state', Object.fromEntries(FINGERS.map((finger) => [finger, 100])));
  await post('/recognition/reset');
});
afterEach(async () =>
{
  for (const socket of sockets) if (socket.connected) socket.emit('participant:leave');
  await delay(75); for (const socket of sockets) socket.disconnect();
  sockets = []; states.clear(); summaries.clear();
  for (const finger of FINGERS) await post(`/participants/${finger}/release`);
  await post('/recognition/reset');
});
after(async () =>
{
  for (const socket of sockets) socket.disconnect();
  await stopApp(); model.closeAllConnections();
  await new Promise<void>((resolve) => model.close(() => resolve()));
  rmSync(cloudDirectory, { recursive: true, force: true });
});

test('all mutation routes require an operator key while public participation stays open', async () =>
{
  for (const route of ['/hand-state', '/recognition/reset', '/recognition/finalize',
    '/recognition/hide-word', '/participants/thumb/release', '/word-correction', '/operator/session',
    '/word-cloud/remove-word', '/word-cloud/remove-sentence', '/word-cloud/regenerate'])
  {
    assert.equal((await post(route, {}, false)).status, 401);
  }
  assert.equal((await post('/operator/session')).status, 200);
  const participant = await connectParticipant(0);
  assert.equal(states.get(participant)?.finger, 'thumb');
});

test('cloud JSON snapshots do not consume the standalone exhibition document route', async () =>
{
  const api = await fetch(url + '/word-cloud');
  assert.equal(api.status, 200);
  assert.ok(Array.isArray((await api.json()).wordCloud.words));
  const legacyApi = await fetch(url + '/word-cloud-state');
  assert.equal(legacyApi.status, 200);
  assert.ok(Array.isArray((await legacyApi.json()).wordCloudState.words));
  const display = await fetch(url + '/word-cloud/');
  // With no build present Express returns HTML 404; a built app serves the exhibit HTML.
  assert.ok(!display.headers.get('content-type')?.includes('application/json'));
});

test('missing operator configuration keeps mutations locked instead of accepting an empty key', async () =>
{
  await stopApp(); await startApp('');
  try { assert.equal((await post('/recognition/reset')).status, 503); }
  finally { await stopApp(); await startApp(); }
});

test('one pose is recorded after holding without any subsequent input and is not repeated', async () =>
{
  await post('/hand-state', POSE_CLASSES[0].flexion);
  await until(async () => (await state()).slots.length === 1);
  assert.equal((await state()).slots[0].classId, POSE_CLASSES[0].id);
  await delay(650); assert.equal((await state()).slots.length, 1);
});

test('school server opens the held hand on all screens without losing slots or control', async () =>
{
  await stopApp(); await startApp(key, 'school');
  try
  {
    const controller = await connectParticipant(99, false, 'middle');
    const initial = createInitialHandState();
    let latest: HandState | undefined;
    let resets = 0;
    controller.on('hand:state', next => { latest = next; });
    controller.on('hand:reset', () => { resets++; });
    await post('/hand-state', POSE_CLASSES[0].flexion);
    await until(async () => (await state()).slots.length === 1);
    const slots = (await state()).slots;
    await post('/hand-state', { thumb: 65, index: 10, middle: 0, ring: 20, pinky: 10 });
    controller.emit('finger:update', { value: 100 });
    await until(() => latest?.middle === 100 && latest.index === 10);
    await delay(700);
    assert.deepEqual((await state()).slots, slots);
    assert.equal(resets, 0);
    await until(() => resets === 1 && latest?.index === 100);
    assert.deepEqual(latest, initial);
    assert.deepEqual(await hand(), initial);
    assert.equal((await state()).current.status, 'rest');
    assert.deepEqual((await state()).slots, slots);
    assert.equal(states.get(controller)?.finger, 'middle');
    controller.emit('finger:update', { value: 10 });
    await until(async () => (await hand()).middle === 10);
  }
  finally { await stopApp(); await startApp(); }
});

test('three complete cycles do not carry an old pose or word into the next cycle', async () =>
{
  const initialWords = (await state()).words.length;
  const archive = path.join(cloudDirectory, 'cloud-words.txt');
  const previous = existsSync(archive) ? readFileSync(archive, 'utf8') : '';
  const generated: string[] = [];
  for (let cycle = 0; cycle < 3; cycle++)
  {
    for (let i = 0; i < 6; i++)
    {
      await post('/hand-state', POSE_CLASSES[i].flexion);
      if (i < 5) await until(async () => (await state()).slots.length === i + 1);
      else await until(async () => (await state()).words.length === initialWords + cycle + 1);
      if (i === 0) assert.equal((await state()).correction, null);
    }
    const result = await state();
    generated.push(result.correction.correctedWord);
    assert.equal(result.correction.slots.length, 6);
    assert.equal(result.slots.length, 0);
    await delay(650); assert.equal((await state()).slots.length, 0);
  }
  assert.equal(readFileSync(archive, 'utf8'), previous + generated.join('\n') + '\n');
  await stopApp();
  await startApp();
  assert.equal(readFileSync(archive, 'utf8'), previous + generated.join('\n') + '\n');
});

test('an explicit press of the current value resumes recording after reset or word completion', async () =>
{
  const client = await connectParticipant(0);
  client.emit('finger:update', { value: 0 });
  await until(async () => (await state()).slots.length === 1);
  for (const action of ['/recognition/finalize', '/recognition/reset'])
  {
    assert.equal((await post(action)).status, 200);
    await delay(650);
    assert.equal((await state()).slots.length, 0);
    assert.equal((await hand()).thumb, 0);
    client.emit('finger:update', { value: 0 });
    await until(async () => (await state()).slots.length === 1);
    await delay(650);
    assert.equal((await state()).slots.length, 1);
  }
});

test('five sockets control only their assigned fingers and three waiters succeed in order', async () =>
{
  const clients: Socket[] = [];
  for (let i = 0; i < 8; i++) clients.push(await connectParticipant(i));
  assert.deepEqual(clients.slice(0, 5).map((client) => states.get(client)?.finger), [...FINGERS]);
  assert.deepEqual(clients.slice(5).map((client) => states.get(client)?.queuePosition), [1, 2, 3]);
  clients[0].emit('finger:update', { finger: 'pinky', value: 0 });
  await until(async () => (await hand()).thumb === 0);
  assert.equal((await hand()).pinky, 100);
  let participantError = '';
  clients[0].once('participant:error', (error) => { participantError = error.message; });
  clients[0].emit('participant:join', { token: 'different-integration-token' });
  await until(() => participantError.length > 0);
  assert.equal(summaries.get(clients[1])?.occupiedCount, 5);
  const retained = await hand();
  for (let i = 0; i < 3; i++)
  {
    clients[i].emit('participant:leave');
    await until(() => states.get(clients[5 + i])?.finger === FINGERS[i]);
    assert.equal((await hand())[FINGERS[i]], retained[FINGERS[i]]);
  }
  assert.equal(summaries.get(clients[7])?.waitingCount, 0);
});

test('a second tab takes over the same token and the old tab cannot control or release it', async () =>
{
  const old = await connectParticipant(1);
  const replacement = await connectParticipant(1);
  await until(() => states.get(old)?.status === 'released');
  old.emit('finger:update', { value: 0 }); old.emit('participant:leave');
  await delay(150); assert.equal((await hand()).thumb, 100);
  replacement.emit('finger:update', { value: 25 });
  await until(async () => (await hand()).thumb === 25);
  old.disconnect(); await delay(150);
  assert.equal(summaries.get(replacement)?.connectedCount, 1);
});

test('a temporary disconnect reclaims the same slot inside the grace period', async () =>
{
  const first = await connectParticipant(2);
  first.emit('finger:update', { value: 25 }); await until(async () => (await hand()).thumb === 25);
  first.disconnect(); await delay(150);
  const restored = await connectParticipant(2);
  assert.equal(states.get(restored)?.finger, 'thumb'); assert.equal((await hand()).thumb, 25);
});

test('a pose is not recorded after the last participating socket disconnects', async () =>
{
  const client = await connectParticipant(0);
  client.emit('finger:update', { value: 0 });
  await until(async () => (await hand()).thumb === 0);
  client.disconnect(); await delay(700);
  assert.equal((await state()).slots.length, 0);
});

test('closing a read-only monitor does not cancel an operator pose', async () =>
{
  const observer = io(url, { transports: ['websocket'], reconnection: false });
  await new Promise<void>((resolve) => observer.once('connect', resolve));
  try
  {
    await post('/hand-state', POSE_CLASSES[0].flexion);
    observer.disconnect();
    await until(async () => (await state()).slots.length === 1);
  }
  finally { observer.disconnect(); }
});

test('real expiry retains the finger pose and gives the waiting participant control from that position', async () =>
{
  const clients: Socket[] = [];
  for (let i = 0; i < 6; i++) clients.push(await connectParticipant(i));
  clients[0].emit('finger:update', { value: 0 }); await until(async () => (await hand()).thumb === 0);
  clients[0].disconnect();
  await delay(600); assert.equal(states.get(clients[5])?.status, 'waiting');
  await until(() => states.get(clients[5])?.finger === 'thumb', 17000);
  assert.equal((await hand()).thumb, 0);
  clients[5].emit('finger:update', { value: 35 });
  await until(async () => (await hand()).thumb === 35);
});

test('a reset or hide during generation cancels late results and repeated finalize is rejected', async () =>
{
  modelDelay = 500;
  await post('/hand-state', POSE_CLASSES[0].flexion);
  await until(async () => (await state()).slots.length === 1);
  const first = post('/recognition/finalize');
  await until(async () => (await state()).correcting);
  assert.deepEqual((await state()).processingSlots, [{ classId: POSE_CLASSES[0].id, candidates: POSE_CLASSES[0].jamo }]);
  assert.equal((await post('/recognition/finalize')).status, 409);
  const before = (await state()).words.length;
  await post('/recognition/hide-word'); await first; await delay(700);
  const result = await state();
  assert.equal(result.correcting, false); assert.equal(result.correction, null);
  assert.equal(result.words.length, before); assert.equal(result.slots.length, 0);
  assert.deepEqual(result.processingSlots, []);
});

test('debug subscribers see all submitted inputs while a word is being generated', async () =>
{
  modelDelay = 500;
  const client = await connectParticipant(400);
  let submitted: unknown;
  client.on('recognition:state', (next) => { if (next.correcting) submitted = next.processingSlots; });
  await post('/hand-state', POSE_CLASSES[0].flexion);
  await until(async () => (await state()).slots.length === 1);
  const response = post('/recognition/finalize');
  const expected = [{ classId: POSE_CLASSES[0].id, candidates: POSE_CLASSES[0].jamo }];
  await until(() => submitted !== undefined);
  assert.deepEqual(submitted, expected);
  assert.deepEqual((await state()).processingSlots, expected);
  assert.equal((await state()).slots.length, 0);
  assert.equal((await response).status, 200);
  assert.deepEqual((await state()).processingSlots, []);
  assert.deepEqual((await state()).correction.slots, expected);
});

test('unsafe model output is replaced and an operator can remove the current word from all screens', async () =>
{
  modelWord = '병신';
  await post('/hand-state', POSE_CLASSES[0].flexion);
  await until(async () => (await state()).slots.length === 1);
  await post('/recognition/finalize');
  const result = await state(); assert.equal(result.correction.source, 'vocabulary');
  const word = result.correction.correctedWord;
  assert.notEqual(word, '병신');
  const cloud = (await (await fetch(url + '/word-cloud')).json()).wordCloud;
  assert.ok(cloud.words.includes(word));
  await post('/recognition/hide-word');
  const hidden = await state(); assert.equal(hidden.correction, null); assert.ok(!hidden.words.includes(word));
  const hiddenCloud = (await (await fetch(url + '/word-cloud')).json()).wordCloud;
  assert.ok(!hiddenCloud.words.includes(word));
  assert.ok(hiddenCloud.sentences.every((sentence: { parts: { source: string }[] }) => sentence.parts.every((part) => part.source !== word)));
});

test('rapid mobile updates are broadcast at the recognition tick rate', async () =>
{
  const client = await connectParticipant(0); let broadcasts = 0;
  client.on('recognition:state', () => broadcasts++);
  for (let i = 0; i < 50; i++) client.emit('finger:update', { value: i });
  await delay(600); assert.ok(broadcasts <= 8, `과도한 업데이트: ${broadcasts}`);
  assert.equal((await hand()).thumb, 49);
});

test('server restart makes five participants rejoin without duplicating finger ownership', async () =>
{
  const clients: Socket[] = [];
  for (let i = 0; i < 8; i++) clients.push(await connectParticipant(i, true));
  await stopApp(); await until(() => clients.every((client) => !client.connected));
  states.clear(); await startApp();
  await until(() => clients.every((client) => client.connected && states.has(client)), 8000);
  const assigned = clients.map((client) => states.get(client)).filter((entry) => entry?.status === 'assigned');
  assert.equal(assigned.length, 5); assert.equal(new Set(assigned.map((entry) => entry?.finger)).size, 5);
  assert.equal(clients.filter((client) => states.get(client)?.status === 'waiting').length, 3);
});

test('network metadata honors the configured address and never discloses the operator key', async () =>
{
  const result = await (await fetch(url + '/network-info')).json();
  assert.equal(result.joinUrl, `http://192.168.50.10:${port}/join`);
  assert.equal(result.wifiSsid, 'GeSTure-test'); assert.equal(result.configured, true);
  assert.ok(!JSON.stringify(result).includes(key));
  assert.equal((await post('/hand-state', { thumb: 'NaN' })).status, 400);
});

test('a QR rescan preserves the old pose and transfers control without recording stale input', async () =>
{
  const owner = await connectParticipant(100, false, 'thumb');
  const waiter = await connectParticipant(101, false, 'thumb');
  assert.equal(states.get(waiter)?.status, 'waiting');
  assert.equal(states.get(waiter)?.queuePosition, 1);
  owner.emit('finger:update', { value: 0 });
  await until(async () => (await hand()).thumb === 0);
  const slotsBefore = (await state()).slots.length;
  owner.emit('participant:join', { token: 'integration-token-100', finger: 'ring' });
  await until(() => states.get(owner)?.finger === 'ring' && states.get(waiter)?.finger === 'thumb');
  assert.equal((await hand()).thumb, 0);
  assert.equal(summaries.get(owner)?.occupiedCount, 2);
  await delay(650);
  assert.equal((await state()).slots.length, slotsBefore);
  owner.emit('finger:update', { finger: 'thumb', value: 25 });
  await until(async () => (await hand()).ring === 25);
  assert.equal((await hand()).thumb, 0);
  let error = '';
  owner.once('participant:error', (next) => { error = next.message; });
  owner.emit('participant:join', { token: 'integration-token-100', finger: 'unknown' });
  await until(() => error.length > 0);
  assert.equal(states.get(owner)?.finger, 'ring');
});

test('leaving and operator release preserve the pose until the next participant actually moves it', async () =>
{
  const owner = await connectParticipant(300, false, 'pinky');
  owner.emit('finger:update', { value: 12 });
  await until(async () => (await hand()).pinky === 12);
  owner.emit('participant:leave');
  await until(() => states.get(owner)?.status === 'released');
  assert.equal((await hand()).pinky, 12);
  const next = await connectParticipant(301, false, 'pinky');
  assert.equal(states.get(next)?.finger, 'pinky');
  assert.equal((await hand()).pinky, 12);
  next.emit('finger:update', { value: 34 });
  await until(async () => (await hand()).pinky === 34);
  await post('/participants/pinky/release');
  await until(() => states.get(next)?.status === 'released');
  assert.equal((await hand()).pinky, 34);
  await delay(650);
  assert.equal((await state()).slots.length, 0);
});

test('five chosen QR roles are preserved through reconnect and server restart', async () =>
{
  const requested = [...FINGERS].reverse();
  const clients: Socket[] = [];
  for (let i = 0; i < requested.length; i++) clients.push(await connectParticipant(200 + i, true, requested[i]));
  assert.deepEqual(clients.map((client) => states.get(client)?.finger), requested);
  await stopApp(); await until(() => clients.every((client) => !client.connected));
  states.clear(); await startApp();
  await until(() => clients.every((client) => client.connected && states.has(client)), 8000);
  assert.deepEqual(clients.map((client) => states.get(client)?.finger), requested);
});
