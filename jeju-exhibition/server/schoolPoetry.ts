import { CloudSentence, sentenceText, sentenceWords } from '../shared/wordCloud.js';
import { SCHOOL_POETRY_FORM } from '../shared/schoolPoetryForm.js';

// 시선·시간대 같은 장치를 매번 강제하면 억지 비유와 어긋난 장면(한낮의 등불 등)이 나온다.
// 다양성은 두 후보의 장소·동작 차이와 최근 문장 반복 검사가 맡는다.

export function schoolWritingDirection(_turn: number): string
{
  const minChars = Math.max(12, Math.min(70, SCHOOL_POETRY_FORM.minChars));
  const maxChars = Math.max(minChars, Math.min(70, SCHOOL_POETRY_FORM.maxChars));
  return `물음표 없이 마침표로 끝나는 평서문으로 쓴다. 띄어쓰기 포함 약 ${minChars}~${maxChars}자로 쓴다.`;
}


// 시작 단어 다섯 개의 열 쌍마다 미리 써 둔 대체문. 모델이 실패하면 최근 표현과 겹치지 않는 줄을 고른다.
// 관객 단어가 섞인 쌍에는 대체문이 없다. 단어를 끼워 넣는 틀 문장은 개연성이 어긋나서, 대신 직전 시구를 그대로 둔다.
const PREWRITTEN: Record<string, string[]> = {
  '손+숨': [
    '꽁꽁 언 손에 따뜻한 숨을 호호 불어 준다.',
    '숨을 고르며 떨리는 손으로 첫 건반을 누른다.',
    '잠든 아기의 가슴에 손을 얹으면 고른 숨이 느껴진다.',
    '계단을 다 오른 아이가 무릎에 손을 짚고 숨을 몰아쉰다.',
    '물속에서 나온 아이가 내 손을 잡고 숨을 크게 들이쉰다.'
  ],
  '손+바람': [
    '바람이 세지자 아이는 두 손으로 연줄을 꼭 감아쥔다.',
    '바람이 차가워 아이는 주머니 속 손을 꺼내지 않는다.',
    '바람 부는 언덕에서 우리는 서로의 손을 놓지 않았다.',
    '바람에 날아가려는 모자를 손으로 꾹 누른다.',
    '빨래를 너는 손 위로 바람이 지나가며 셔츠를 부풀린다.'
  ],
  '손+창': [
    '김 서린 창에 손으로 동그라미를 그려 바깥을 내다본다.',
    '창에 손을 대자 겨울 유리의 찬 기운이 스며든다.',
    '아이는 창 너머 친구에게 작은 손을 흔든다.',
    '비 오는 날 아이가 손으로 창을 따라 흐르는 빗방울을 쫓는다.',
    '엄마는 마른 걸레를 쥔 손으로 창을 닦는다.'
  ],
  '손+등불': [
    '등불을 감싼 두 손 사이로 따뜻한 빛이 새어 나온다.',
    '어두운 골목에서 그는 등불을 든 손을 높이 들어 길을 비춘다.',
    '등불 아래에서 할머니의 손이 천천히 바늘을 움직인다.',
    '정전된 밤 할아버지가 손으로 더듬어 등불에 불을 붙인다.',
    '등불을 건네받은 손이 추위에 조금 떨린다.'
  ],
  '숨+바람': [
    '언덕 끝에 오르자 숨이 차고 바람이 땀을 식혀 준다.',
    '바람이 거세 숨을 들이쉬기도 버거운 바닷가에 섰다.',
    '바람이 멎은 들판에서 내 숨소리만 크게 들린다.',
    '달리기를 마친 아이들이 바람을 맞으며 숨을 고른다.',
    '겨울 산길에서 내쉰 숨이 바람을 따라 하얗게 흩어진다.'
  ],
  '숨+창': [
    '차가운 창에 숨을 내쉬자 하얗게 김이 서린다.',
    '창에 서린 숨 위에 손가락으로 이름을 쓴다.',
    '창을 활짝 열고 아침 공기를 깊은 숨으로 들이마신다.',
    '버스 창에 기대 잠든 아이의 숨이 유리를 흐리게 한다.',
    '창 너머로 눈이 내리는 동안 방 안은 숨소리만 고요하다.'
  ],
  '숨+등불': [
    '숨을 조심스레 내쉬어도 등불 불꽃이 가늘게 흔들린다.',
    '아이는 숨을 크게 들이쉬고 등불을 후 불어 끈다.',
    '등불을 끄고 누우니 어둠 속에서 서로의 숨소리만 들린다.',
    '등불 아래 책을 읽던 할머니가 안경을 벗고 숨을 고른다.',
    '등불 곁에서 개가 고른 숨을 쉬며 깊이 잠들어 있다.'
  ],
  '바람+창': [
    '열어 둔 창으로 바람이 들어와 커튼을 크게 부풀린다.',
    '밤새 바람이 창을 두드려 덜컹거리는 소리에 잠을 설쳤다.',
    '창을 조금 열자 비 냄새를 머금은 바람이 방 안을 돈다.',
    '바람에 덜 닫힌 창이 조금씩 열렸다 닫혔다 한다.',
    '바람 부는 날 창 밖 나뭇가지가 유리를 톡톡 두드린다.'
  ],
  '바람+등불': [
    '바람이 불 때마다 처마 끝 등불이 흔들리며 그림자를 늘였다 줄인다.',
    '바람이 거세지자 등불 속 작은 불꽃이 한쪽으로 눕는다.',
    '바람이 잦아들자 등불은 다시 곧게 서서 골목을 비춘다.',
    '바람이 불어도 유리 갓을 씌운 등불은 꺼지지 않는다.',
    '골목 어귀의 등불이 바람에 삐걱이며 흔들린다.'
  ],
  '창+등불': [
    '늦은 밤 창마다 등불이 하나씩 꺼지고 골목이 조용해진다.',
    '창에 비친 등불이 흘러내리는 빗물을 따라 일렁인다.',
    '창가에 등불을 켜 두고 돌아올 사람을 기다린다.',
    '먼 길을 돌아오는 밤, 창 너머 등불이 먼저 보인다.',
    '눈 내리는 저녁, 창 안쪽 등불이 마당까지 노랗게 번진다.'
  ]
};

export function schoolPrewrittenLines([a, b]: string[]): string[]
{
  return PREWRITTEN[`${a}+${b}`] ?? PREWRITTEN[`${b}+${a}`] ?? [];
}

// 단어 자리를 가리고 나머지 음절 세 개씩을 비교해, 명사만 바뀐 문장도 잡는다.
function trigrams(line: CloudSentence): Set<string>
{
  const skeleton = line.parts.map((part) => part.source ? '◇' : part.text).join('').replace(/[^가-힣◇]/gu, '');
  return new Set(Array.from({ length: Math.max(0, skeleton.length - 2) }, (_, i) => skeleton.slice(i, i + 3)));
}

// 조사만 바뀐 이미지도 비교하되, '종이'처럼 어휘 자체가 조사로 끝날 수 있어 원형도 보관한다.
const particleSuffix = /^(?:에게서|한테서|에서|에게|한테|으로부터|로부터|으로|로|처럼|보다|만큼|부터|까지|마다|조차|마저|[은는이가을를과와의에만도])(?:까지|조차|마저|부터|[은는만도])?$/u;
const functionWords = new Set('이 그 저 한 두 나 너 내 네 우리 나는 내가 어느 어떤 모든 같은 다른 할 하는 수 것 때 듯 채 더 좀 또 그저 있는 없는 있다 없다'.split(' '));
const determiners = new Set('이 그 저 한 두 내 네 우리 어느 어떤 모든 같은 다른'.split(' '));

// '그 순간' 같은 일상적 결합은 두 줄까지 허용하고, 구체적인 이미지의 재사용은 바로 거른다.
function imagePhrases(line: CloudSentence): Map<string, number>
{
  const phrases = new Map<string, number>();
  const anchors = new Set(sentenceWords(line));
  for (const clause of sentenceText(line).split(/[^가-힣\s]+/u))
  {
    const words = (clause.match(/[가-힣]+/gu) ?? []).map((surface) => {
      const forms = [surface];
      for (let i = 1; i < surface.length; i++)
        if (particleSuffix.test(surface.slice(i))) forms.push(surface.slice(0, i));
      return { forms, anchor: forms.some(word => anchors.has(word)), common: forms.some(word => functionWords.has(word)) };
    });
    for (let i = 1; i < words.length; i++)
    {
      const left = words[i - 1], right = words[i];
      const determined = determiners.has(left.forms[0]);
      if ((!determined && left.common) || right.common || (left.anchor && right.anchor)) continue;
      for (const a of left.forms) for (const b of right.forms)
      {
        if (determined || a.length + b.length >= 3) phrases.set(a + ' ' + b, determined ? 2 : 1);
      }
    }
  }
  return phrases;
}

export function repeatsRecentForm(line: CloudSentence, recent: CloudSentence[]): boolean
{
  const current = trigrams(line);
  const phrases = imagePhrases(line);
  const firstOccurrence = new Map<string, string>();
  return recent.some((previous) => {
    for (const phrase of imagePhrases(previous).keys())
    {
      const limit = phrases.get(phrase);
      if (limit === undefined) continue;
      const seenIn = firstOccurrence.get(phrase);
      if (limit === 1 || (seenIn !== undefined && seenIn !== previous.id)) return true;
      firstOccurrence.set(phrase, previous.id);
    }
    const before = trigrams(previous);
    let common = 0;
    for (const group of current) if (before.has(group)) common++;
    return common > 0 && 2 * common / (before.size + current.size) >= 0.70;
  });
}
