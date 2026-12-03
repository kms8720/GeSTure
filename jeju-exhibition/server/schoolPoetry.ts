import { CloudSentence, SentencePart, sentenceText, sentenceWords } from '../shared/wordCloud.js';
import { particle } from './hangul.js';
import { SCHOOL_POETRY_FORM } from '../shared/schoolPoetryForm.js';

// 한 단어쌍에서도 시선과 문장의 호흡을 번갈아 사용한다.
const directions = [
  '사물 하나를 만지기 전과 뗀 뒤에 손에 남은 차이를 구체적인 동사로 보여 준다.',
  '한 소리가 멎은 뒤에야 들리는 작은 소리를 포착한다. 짧고 긴 두 호흡을 대비한다.',
  '사물과 비친 모습이 서로 다르게 움직이도록 그린다. 두 단어에서 비칠 곳을 찾는다.',
  '떠난 사람이 남긴 흔적을 따라간다. 그 사람을 직접 부르는 말투를 쓴다.',
  '두 사물의 크기가 뒤바뀐 듯 낯설게 바라본다. 한 번의 비유로 두 단어를 잇는다.',
  '조금 전과 지금 사이에 달라진 한 가지를 쓴다. 시간을 나타내는 말로 시작한다.'
];

export function schoolWritingDirection(turn: number): string
{
  const minChars = Math.max(12, Math.min(70, SCHOOL_POETRY_FORM.minChars));
  const maxChars = Math.max(minChars, Math.min(70, SCHOOL_POETRY_FORM.maxChars));
  const questionRate = SCHOOL_POETRY_FORM.questionRate;
  const question = Math.floor((turn + 1) * questionRate) > Math.floor(turn * questionRate);
  return directions[turn % directions.length] + ' ' + (question ? '물음표로 끝나는 짧은 질문으로 쓴다.' : '끝맺는 말과 리듬을 다르게 한다.')
    + ` 띄어쓰기 포함 약 ${minChars}~${maxChars}자로 쓴다.`;
}


/** 전시용으로 새로 쓴 대체 문장. 연결부에도 짧은 입력 단어가 나타날 수 있어 위치를 직접 기록한다. */
export function schoolFallbackParts([a, b]: string[]): SentencePart[][]
{
  const frames = [
    ['', `${particle(a, '을', '를')} 적은 자리를 지우니 종이 뒷면에 `, `${particle(b, '이', '가')} 만져진다.`],
    ['주머니에는 ', ' 하나, 집에 닿을 때까지 그 안에서 ', `${particle(b, '이', '가')} 바스락거렸다.`],
    ['네가 떠난 뒤 나는 ', `${particle(a, '을', '를')} 접어 `, ' 곁에 두었다.'],
    ['누가 ', `${particle(a, '과', '와')} `, ' 사이에 저 가느다란 연필선을 그었을까?'],
    ['종이 울리기 전에는 ', ', 모두 돌아간 자리에는 ', '의 끝소리.'],
    ['유리에 손을 대면 ', `${particle(a, '은', '는')} 이쪽에, `, `${particle(b, '은', '는')} 건너편에 어른거린다.`],
    ['이른 기차가 ', ' 곁을 지나자 맞은편 ', '의 윤곽이 잠깐 떨렸다.'],
    ['간밤의 눈밭에는 ', ' 대신 ', ' 한 자국이 찍혔다.'],
    ['혀끝에서 ', ' 이야기가 멎자 ', ' 맛이 오래 남았다.'],
    ['나는 ', ' 쪽으로 조약돌을 던졌다가 ', '만 건져 올렸다.'],
    ['마룻장이 삐걱일 때마다 ', '에서 ', '까지 거리가 한 뼘씩 줄었다.'],
    ['자정의 라디오에서는 ', ' 다음에 ', '의 첫 음이 흘러나왔다.'],
    ['아직 마르지 않은 ', '의 가장자리에 ', ' 색이 조용히 번졌다.'],
    ['찻잔을 돌리면 ', '보다 먼저 ', '의 향이 일어난다.'],
    ['낮은 담벼락은 ', `${particle(a, '을', '를')} 품고 `, ' 쪽으로 기울었다.']
  ];
  return frames.map(([before, between, after]) => [
    { text: before, source: '' }, { text: a, source: a }, { text: between, source: '' },
    { text: b, source: b }, { text: after, source: '' }
  ]);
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
