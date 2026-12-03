import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { CloudSentence, SentencePart, sentenceText } from '../shared/wordCloud.js';
import { EXHIBITION_THEME, ExhibitionProfile, SCHOOL_THEME } from '../shared/exhibitionTheme.js';
import { repeatsRecentForm, schoolPrewrittenLines, schoolWritingDirection } from './schoolPoetry.js';
import { particle } from './hangul.js';
import { hasMalformedConjugation } from './koreanPoeticDiction.js';
import { hasBlockedWords } from './wordCorrection.js';

const part = (text: string, source = ''): SentencePart => ({ text, source });

function sentence(parts: SentencePart[], origin: CloudSentence['origin']): CloudSentence
{
  const text = parts.map((piece) => piece.text).join('');
  return { id: createHash('sha256').update(text).digest('hex').slice(0, 16), parts, origin };
}

export function schoolFallbackSentences(words: string[]): CloudSentence[]
{
  // 미리 쓴 문장도 모델 문장과 같은 검사로 단어 위치를 찾는다. 시작 단어 쌍이 아니면 빈 목록이다.
  return schoolPrewrittenLines(words).flatMap((text) =>
  {
    const line = validateModelSentence({ text, words }, words, 'school');
    return line ? [{ ...line, origin: 'template' as const }] : [];
  });
}

/** 제주 전시의 기본 연결 문장. */
export function createFallbackSentence(words: string[]): CloudSentence
{
  const [a, b] = words;
  return sentence([
    part('우리는 ‘'), part(a, a), part(`’${particle(a, '과', '와')} ‘`), part(b, b),
    part(`’${particle(b, '을', '를')} 저마다의 방식으로 표현하며 한 장면을 함께 채웠다.`)
  ], 'template');
}

/** 실제 단어 노드와 문장 안의 위치를 연결한다. 같은 단어의 중복 사용은 애니메이션을 깨므로 거부한다. */
export function validateModelSentence(value: unknown, knownWords: string[], profile: ExhibitionProfile = 'jeju'): CloudSentence | null
{
  const candidate = value as { text?: unknown; words?: unknown } | null;
  if (!candidate || typeof candidate.text !== 'string' || !Array.isArray(candidate.words)) return null;
  const text = candidate.text.normalize('NFC').trim().replace(/\s+/g, ' ');
  // 학교 전시도 평서문만 쓴다. 물음형은 장면 묘사 끝에 억지로 붙어 어색했다.
  const ending = profile === 'school' ? /[가-힣][.!]$/u : /다\.$/u;
  if (text.length < 12 || text.length > 70 || !/^[가-힣 ,.?!'‘’“”·…-]+$/u.test(text) ||
      !ending.test(text) || (text.match(/[.?!]/g)?.length ?? 0) !== 1 || hasBlockedWords(text)) return null;
  if (profile === 'school' && hasMalformedConjugation(text)) return null;
  const words = candidate.words;
  if (words.length < 2 || words.length > 3 || new Set(words).size !== words.length ||
      words.some((word) => typeof word !== 'string' || !knownWords.includes(word))) return null;
  const ordered = (words as string[]).slice().sort((a, b) => b.length - a.length);
  const found = new Set<string>();
  const parts: SentencePart[] = [];
  let filler = '';
  for (let index = 0; index < text.length;)
  {
    const word = ordered.find((entry) => text.startsWith(entry, index));
    if (word)
    {
      if (found.has(word)) return null;
      if (filler) parts.push(part(filler));
      filler = '';
      parts.push(part(word, word));
      found.add(word);
      index += word.length;
    }
    else filler += text[index++];
  }
  if (filler) parts.push(part(filler));
  return found.size === words.length ? sentence(parts, 'model') : null;
}

export function parseSentenceCandidates(value: unknown, words: string[], profile: ExhibitionProfile = 'jeju'): CloudSentence[]
{
  if (words.length !== 2 || new Set(words).size !== 2) return [];
  const candidates = (value as { candidates?: unknown } | null)?.candidates;
  if (!Array.isArray(candidates) || candidates.length > 2) return [];
  // 선택한 단어는 서버가 알고 있으므로 작성 응답에서 다시 받아 대조할 필요가 없다.
  const valid = candidates.map((text) =>
  {
    // 완결 어미 뒤의 마침표를 생략한 모델 응답에도 문장부호만 보완한다.
    const trimmed = typeof text === 'string' ? text.trim() : text;
    const punctuated = typeof trimmed === 'string' && (profile === 'school' ? /[가-힣]$/u.test(trimmed) : trimmed.endsWith('다')) ? trimmed + '.' : trimmed;
    return validateModelSentence({ text: punctuated, words }, words, profile);
  }).filter((entry): entry is CloudSentence => entry !== null);
  return valid.filter((entry, index) => valid.findIndex((other) => entry.id === other.id) === index);
}

export function selectReviewedSentence(value: unknown, candidates: CloudSentence[]): CloudSentence | null
{
  const review = value as { best?: unknown; natural?: unknown; coherent?: unknown; usesWords?: unknown; themeAligned?: unknown; respectful?: unknown; themeEvidence?: unknown } | null;
  if (!review || !Number.isInteger(review.best) || review.natural !== true || review.coherent !== true ||
      review.usesWords !== true || review.themeAligned !== true || review.respectful !== true) return null;
  const candidate = candidates[review.best as number];
  if (!candidate || typeof review.themeEvidence !== 'string') return null;
  const evidence = review.themeEvidence.normalize('NFC').trim().replace(/\s+/g, ' ');
  const text = candidate.parts.map((piece) => piece.text).join('');
  // 판정만 true로 내놓거나 다른 후보의 근거를 인용한 응답은 전시하지 않는다.
  if (evidence.length < 8 || evidence.length > 70 || !text.includes(evidence) ||
      !/서로|각자|저마다|한 사람|다른 사람|두 사람|다른 이|한 명|각기/u.test(evidence)) return null;
  return candidate;
}

/** SENTENCE_PROVIDER=claude이면 문장 작성·검토만 Claude로 보낸다. 단어 교정은 계속 로컬 Ollama다. */
export const usesClaudeSentences = () => process.env.SENTENCE_PROVIDER === 'claude' && Boolean(process.env.ANTHROPIC_API_KEY);
let claude: Anthropic | undefined;

// Claude 구조화 출력은 길이·개수 제약을 받지 않는다. 그 검사는 parseSentenceCandidates가 다시 한다.
const claudeSchema = (format: Record<string, unknown>) => JSON.parse(JSON.stringify(format, (key, value) =>
  ['maxLength', 'minLength', 'minItems', 'maxItems'].includes(key) ? undefined : value));

async function requestClaude(prompt: string, signal: AbortSignal, format: Record<string, unknown>): Promise<unknown>
{
  claude ??= new Anthropic();
  // temperature는 Claude 최신 모델이 받지 않아 뺐다. 문장 다양성은 프롬프트의 시선 순환이 맡는다.
  const response = await claude.messages.create({
    model: process.env.SENTENCE_MODEL ?? 'claude-haiku-5-5', max_tokens: 4000,
    messages: [{ role: 'user', content: prompt }],
    output_config: { format: { type: 'json_schema', schema: claudeSchema(format) } }
  }, { signal });
  if (response.stop_reason !== 'end_turn') throw new Error(`문장 모델 응답 중단 (${response.stop_reason})`);
  const text = response.content.find((block) => block.type === 'text')?.text;
  return JSON.parse(text ?? 'null');
}

async function requestModel(prompt: string, signal: AbortSignal, numPredict: number, temperature: number, format: Record<string, unknown>): Promise<unknown>
{
  if (usesClaudeSentences())
  {
    try { return await requestClaude(prompt, signal, format); }
    catch (error)
    {
      if (signal.aborted) throw error;
      // 인터넷 단절·API 오류는 남은 시간 안에서 로컬 모델로 이어 쓴다.
      console.warn(`Claude 문장 요청 실패, 로컬 모델로 전환: ${String(error).slice(0, 160)}`);
    }
  }
  const response = await fetch(`${(process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL ?? 'qwen2.5:7b-instruct', stream: false, think: false, format, keep_alive: process.env.OLLAMA_KEEP_ALIVE ?? '8h',
      messages: [{ role: 'user', content: prompt }], options: { temperature, num_predict: numPredict }
    })
  });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`문장 모델 응답 실패 (${response.status})`); }
  const body = await response.json() as { message?: { content?: string } };
  return JSON.parse(body.message?.content ?? 'null');
}

export type SentenceOptions = {
  timeoutMs?: number;
  avoidSentences?: string[];
  profile?: ExhibitionProfile;
  turn?: number;
  recent?: CloudSentence[];
};

function writerSchema(count: number)
{
  return { type: 'object', properties: { candidates: {
    type: 'array', minItems: count, maxItems: count, items: { type: 'string', maxLength: 70 }
  } }, required: ['candidates'], additionalProperties: false };
}

// 학교 시구는 개연성을 우선한다. 예시는 필수 단어가 들어 있지 않은 것만 보여 준다.
const PLAUSIBLE_SCENE = `두 단어가 실제로 가진 성질(모양, 무게, 온도, 움직임, 빛, 소리)을 먼저 떠올리고, 그 성질대로 두 단어가 실제로 만나는 장면 하나를 쓴다.
필수 단어 말고 다른 큰 사물이나 사건을 끌어들이지 않는다. 사물이 사람처럼 생각하거나 말하지 않게 한다. 크기와 인과를 억지로 비틀지 않는다. 처음 읽는 사람도 장면을 바로 떠올릴 수 있게 쓴다.`;
// 예시는 시작 단어와 겹치지 않는 사물로 쓴다. 예시의 단어가 다른 쌍의 문장에 끼어들지 않게 한다.
const SCHOOL_EXAMPLES = [
  '마당의 빨래가 햇볕 아래에서 천천히 마른다.',
  '빗방울이 떨어질 때마다 웅덩이에 작은 동그라미가 퍼진다.',
  '고양이가 난로 곁에 몸을 말고 눈을 가늘게 뜬다.',
  '첫눈이 내린 운동장에 발자국이 한 줄로 이어진다.',
  '주전자가 끓기 시작하자 부엌 유리에 김이 서린다.'
];

async function generateSchoolSentence(words: string[], signal: AbortSignal, options: SentenceOptions): Promise<CloudSentence | null>
{
  const recent = options.recent ?? [];
  const avoid = options.avoidSentences ?? [];
  const examples = SCHOOL_EXAMPLES.filter((line) => !words.some((word) => line.includes(word))).slice(0, 3);
  const prompt = `학교 전시 ${SCHOOL_THEME.name}의 화면에 나타날 한국어 문장 한 줄을 두 가지로 써라.
필수 단어 ${JSON.stringify(words)}. 각 줄에 두 단어 모두 원형 그대로 한 번씩. 각 줄은 한 문장이다.
${PLAUSIBLE_SCENE}
형식: ${schoolWritingDirection(options.turn ?? 0)}
두 후보는 장소와 동작을 서로 다르게 정한다. 군더더기 수식어를 덜어낸다.
결이 비슷한 예시(다른 단어로 쓴 것이니 옮기지 않는다): ${JSON.stringify(examples)}
동사의 활용, 조사, 주어와 서술어의 호응을 확인한다. 남의 시구를 인용하지 않는다. JSON candidates에 새로 쓴 문장 문자열 두 개만 넣는다.`;
  const eligible = (response: unknown) => parseSentenceCandidates(response, words, 'school')
    .filter((candidate) => !avoid.includes(sentenceText(candidate)) && !repeatsRecentForm(candidate, recent));
  let candidates = eligible(await requestModel(prompt, signal, 160, 0.85, writerSchema(2)));
  if (!candidates.length)
  {
    const retry = `필수 단어 ${JSON.stringify(words)}를 각각 딱 한 번 써서, 새로운 한국어 시 한 문장을 20~32자로 완성한다.
${PLAUSIBLE_SCENE}
형식: ${schoolWritingDirection(options.turn ?? 0)}
앞 시도와 다른 장소와 동작을 고른다. 한 장면만 쓰고 마침표나 물음표는 맨 끝에 하나만 둔다.
활용과 조사를 점검한 뒤 JSON candidates에 한 줄만 담는다.`;
    candidates = eligible(await requestModel(retry, signal, 85, 0.75, writerSchema(1)));
    if (!candidates.length) return null;
  }
  const review = await requestModel(`한국어 시 편집자다. 필수 단어 ${JSON.stringify(words)}. 후보 ${JSON.stringify(candidates.map(sentenceText))}.
각 후보의 동사·형용사 활용과 조사, 주어와 서술어가 어울리는지 먼저 교정자의 눈으로 확인한다. 잘못된 활용이 있는 후보는 탈락시킨다.
남은 후보에서 실제로 일어날 수 있고 처음 읽는 사람도 바로 떠올릴 수 있는 장면을 고른다. 두 단어의 실제 성질과 맞지 않는 동작, 억지 비유, 사물의 의인화, 근거 없는 인과가 있는 후보는 탈락시킨다.
grammarOK는 선택한 후보의 활용·조사가 올바른 경우에만 true다.
best에 후보 번호(첫째 0, 둘째 1), image에 장면을 가장 잘 보여 주는 구절을 원문 그대로 넣는다. 적합한 후보가 없으면 best=-1, image=""이다.`,
    signal, 95, 0, { type: 'object', properties: {
      best: { type: 'integer', enum: [-1, ...candidates.map((_, i) => i)] },
      grammarOK: { type: 'boolean' }, image: { type: 'string', maxLength: 70 }
    }, required: ['best', 'grammarOK', 'image'], additionalProperties: false }) as { best?: unknown; grammarOK?: unknown; image?: unknown } | null;
  if (!review || !Number.isInteger(review.best) || review.grammarOK !== true || typeof review.image !== 'string') return null;
  const selected = candidates[review.best as number];
  const evidence = review.image.trim();
  return selected && evidence.length >= 3 && sentenceText(selected).includes(evidence) ? selected : null;
}

/** 단어 선택은 호출자가 끝낸다. 모델은 고정된 두 단어로 문장만 작성한다. */
export async function generateCloudSentence(words: string[], signal: AbortSignal, options: SentenceOptions = {}): Promise<CloudSentence | null>
{
  if (words.length !== 2 || new Set(words).size !== 2) return null;
  const timeout = options.timeoutMs ?? Number(process.env.SENTENCE_DEADLINE_MS ?? 18000);
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('SENTENCE_DEADLINE_MS는 양수여야 합니다.');
  // 작성과 검토가 각각 시간을 새로 받지 않고 하나의 데드라인을 공유한다.
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
  const avoidSentences = options.avoidSentences ?? [];
  if (options.profile === 'school') return generateSchoolSentence(words, bounded, options);
  const candidates = parseSentenceCandidates(await requestModel(`제주 ${EXHIBITION_THEME.event} 전시 문장을 쓴다.
각 문장은 두 관객이 하나의 작품을 함께 만드는 짧은 장면이다. 한 사람이 첫 소재를 표현하고, 다른 사람이 둘째 소재를 다른 방법으로 보탠다. 사람의 행동을 구체적으로 쓴다.
출력 예시. 입력 ["바람","온기"]
{"candidates":["한 사람은 바람을 종이에 선으로 그리고 다른 사람은 온기를 그 위에 색으로 더했다.","온기를 색종이로 붙인 사람 곁에서 다른 이는 바람을 천의 움직임으로 표현했다."]}
실제 입력 ${JSON.stringify(words)}. 각 문장에 이 두 단어만 필수 단어로 삼아 원형 그대로 한 번씩 넣는다.
예시와 다른 행동과 작품을 쓴다. 사물을 사람처럼 행동하게 하지 않는다. 동정, 극복, 구호는 피한다.
문장마다 주어가 다른 두 관객의 역할을 보여 준다. '한 사람은'과 '다른 사람은'처럼 구분해도 좋다. 한 항목에 짧은 과거형 문장 하나만 쓴다.
반복 금지 ${JSON.stringify(avoidSentences.slice(-4))}
JSON의 candidates에 문장 문자열 두 개만 넣는다.`, bounded, 160, 0.45, writerSchema(2)), words).filter((candidate) => !avoidSentences.includes(candidate.parts.map((piece) => piece.text).join('')));
  if (!candidates.length) return null;
  const reviewSchema = { type: 'object', properties: {
    best: { type: 'integer', enum: [-1, ...candidates.map((_, index) => index)] },
    natural: { type: 'boolean' }, coherent: { type: 'boolean' }, usesWords: { type: 'boolean' },
    themeAligned: { type: 'boolean' }, respectful: { type: 'boolean' }, themeEvidence: { type: 'string', maxLength: 70 }
  }, required: ['best', 'natural', 'coherent', 'usesWords', 'themeAligned', 'respectful', 'themeEvidence'], additionalProperties: false };
  const review = await requestModel(`한국어 문장 편집자다. 필수 단어 ${JSON.stringify(words)}.
후보 배열 ${JSON.stringify(candidates.map((entry) => entry.parts.map((piece) => piece.text).join('')))}
문장 자체에서 다섯 항목을 판단한다.
natural: 문법과 표현이 자연스럽다.
coherent: 장면과 두 단어의 연결을 이해할 수 있다. 근거 없는 의인화나 억지 인과는 탈락이다.
usesWords: 두 단어를 실제 의미나 작품의 소재로 썼다.
themeAligned: 두 사람이 각각 한 구체적 표현을 같은 작품에 보탠다. 한 사람의 감상이나 사물이 행동하는 장면은 탈락이다.
respectful: 각자가 표현의 주체다. 동정·극복·일방적 시혜가 없다.
다섯 항목이 모두 참인 후보의 배열 번호를 best에 넣는다. 첫 문장은 0, 둘째 문장은 1이다. themeEvidence에는 그 문장에서 '서로', '각자', '한 사람', '다른 사람' 같은 참여 주체와 행동을 함께 보여 주는 구절을 원문 그대로 복사한다. 적합한 후보가 없으면 best는 -1, themeEvidence는 빈 문자열이다. 판정은 JSON boolean으로 쓴다.`, bounded, 130, 0, reviewSchema);
  return selectReviewedSentence(review, candidates);
}
