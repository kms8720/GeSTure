// 학교 시구 비교 실측: 운영 코드의 generateCloudSentence를 그대로 쓰고, Ollama 요청만 Claude로 바꿔 보낸다.
// 실행: jeju-exhibition에서 npx tsx bench/compare-models.ts [모델...]   (기본 claude-haiku-5-5, 키는 .env의 ANTHROPIC_API_KEY)
// 응답 시간·토큰 비용·대체문 횟수를 잰다. 결과는 bench/results/ (Git 제외).
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateCloudSentence, schoolFallbackSentences, validateModelSentence } from '../server/sentenceComposition.js';
import { repeatsRecentForm } from '../server/schoolPoetry.js';
import { CloudSentence, sentenceText, sentenceWords } from '../shared/wordCloud.js';
import { schoolStartingWords } from '../server/schoolArchive.js';

process.loadEnvFile('.env');
delete process.env.SENTENCE_PROVIDER; // Ollama 경로로 보내 아래에서 가로챈다

const MODELS: Record<string, [number, number]> = { // 100만 토큰당 입력·출력 달러
  'claude-haiku-5-5': [0.1, 0.5], 'claude-sonnet-5-5': [2, 10], 'claude-opus-5-5': [4, 20]
};
// BENCH_WORDS=손,바람,... 로 다른 시작 단어 다섯 개의 10쌍을 잰다. 없으면 운영 시작 단어로 4B 실측과 같은 12회.
const START = process.env.BENCH_WORDS?.split(',') ?? schoolStartingWords;
const PAIRS = [...START.flatMap((a, i) => START.slice(i + 1).map((b) => [a, b])), ...(process.env.BENCH_WORDS ? [] : [[START[0], START[1]], [START[0], START[2]]])];
const RECENT_SCHOOL_LINES = 12; // server/wordCloud.ts와 같은 값

const realFetch = globalThis.fetch;
const client = new Anthropic({ fetch: realFetch });

// Claude 구조화 출력이 받지 않는 길이·개수 제약은 빼고 보낸다. 검사는 운영 코드가 다시 한다.
const strip = (schema: any): any => JSON.parse(JSON.stringify(schema, (key, value) =>
  ['maxLength', 'minLength', 'minItems', 'maxItems'].includes(key) ? undefined : value));

async function runModel(model: string)
{
  const usage = { input: 0, output: 0, calls: 0 };
  // 이 실행 안에서만 Ollama 요청을 가로챈다. 모델별 실행은 순서대로 돌린다.
  globalThis.fetch = (async (url: any, init: any) =>
  {
    if (!String(url).endsWith('/api/chat')) return realFetch(url, init);
    const body = JSON.parse(init.body);
    const response = await client.messages.create({
      model, max_tokens: 4000, messages: body.messages,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: strip(body.format) } }
    } as any, { signal: init.signal });
    usage.input += response.usage.input_tokens; usage.output += response.usage.output_tokens; usage.calls++;
    if (response.stop_reason !== 'end_turn') console.warn(`  ${model} stop_reason=${response.stop_reason}`);
    const text = response.content.find((block) => block.type === 'text')?.text ?? 'null';
    return new Response(JSON.stringify({ message: { content: text } }), { status: 200 });
  }) as typeof fetch;

  const sentences: CloudSentence[] = [];
  const rows = [];
  for (const [turn, words] of PAIRS.entries())
  {
    const recent = sentences.slice(-RECENT_SCHOOL_LINES);
    const avoidSentences = sentences.map(sentenceText).filter((text) => words.every((word) => text.includes(word)));
    const started = Date.now();
    let result: CloudSentence | null = null;
    let error = '';
    try
    {
      const generated = await generateCloudSentence(words, AbortSignal.timeout(120_000), { profile: 'school', turn, recent, avoidSentences, timeoutMs: 120_000 });
      result = generated && validateModelSentence({ text: sentenceText(generated), words: sentenceWords(generated) }, words, 'school');
      if (result && (avoidSentences.includes(sentenceText(result)) || repeatsRecentForm(result, recent))) result = null;
    }
    catch (e) { error = String(e).slice(0, 120); }
    const ms = Date.now() - started;
    if (!result)
    {
      const choices = schoolFallbackSentences(words);
      for (let i = 0; i < choices.length && !result; i++)
      {
        const choice = choices[(turn + i) % choices.length];
        if (!repeatsRecentForm(choice, recent)) result = choice;
      }
    }
    if (result) sentences.push(result);
    rows.push({ words: words.join(' + '), text: result ? sentenceText(result) : '', origin: result?.origin ?? 'none', seconds: +(ms / 1000).toFixed(1), error });
    console.log(`${model} ${turn + 1}/${PAIRS.length} ${words.join('+')} ${(ms / 1000).toFixed(1)}s [${result?.origin}] ${result ? sentenceText(result) : error}`);
  }
  const [inPrice, outPrice] = MODELS[model];
  const dollars = (usage.input * inPrice + usage.output * outPrice) / 1e6;
  return { model, rows, usage, dollars };
}

const results = [];
const chosen = process.argv.slice(2).length ? process.argv.slice(2) : ['claude-haiku-5-5'];
for (const model of chosen) results.push(await runModel(model));
globalThis.fetch = realFetch;

// 모델 이름을 가린 비교표와 정답표를 따로 쓴다.
const labels = ['A', 'B', 'C'].slice(0, results.length).sort(() => Math.random() - 0.5);
const blind = results.map((result, i) => ({ ...result, label: labels[i] })).sort((a, b) => a.label.localeCompare(b.label));
const out = fileURLToPath(new URL(`./results/${process.env.BENCH_WORDS ? START.join('-') + '/' : ''}`, import.meta.url));
fs.mkdirSync(out, { recursive: true });
let table = '| # | 단어 | ' + blind.map((r) => r.label).join(' | ') + ' |\n|---|---|' + blind.map(() => '---').join('|') + '|\n';
PAIRS.forEach((words, i) => table += `| ${i + 1} | ${words.join(' + ')} | ` + blind.map((r) => r.rows[i].text + (r.rows[i].origin === 'template' ? ' *(대체문)*' : '')).join(' | ') + ' |\n');
fs.writeFileSync(out + 'blind.md', table);
fs.writeFileSync(out + 'key.json', JSON.stringify(blind.map((r) => ({
  label: r.label, model: r.model, dollars: +r.dollars.toFixed(4), usage: r.usage,
  fallbacks: r.rows.filter((row) => row.origin !== 'model').length,
  medianSeconds: [...r.rows.map((row) => row.seconds)].sort((a, b) => a - b)[Math.floor(r.rows.length / 2)],
  over18s: r.rows.filter((row) => row.seconds > 18).length, rows: r.rows
})), null, 2));
console.log('\n' + table + '\n정답표: bench/results/key.json');
