import { CloudSentence, SentencePart } from '../shared/wordCloud.js';
import { particle } from './hangul.js';
import { SCHOOL_POETRY_FORM } from '../shared/schoolPoetryForm.js';

// 한 단어쌍에서도 시선과 문장의 호흡을 번갈아 사용한다.
const directions = [
  '손끝에 닿는 사물 하나를 가까이서 관찰한다. 촉감의 변화로 끝맺는다.',
  '한 소리가 멎은 뒤에야 들리는 작은 소리를 포착한다. 짧고 긴 두 호흡을 대비한다.',
  '창에 비친 안과 밖을 한 장면에 겹쳐 놓는다. 빛이 옮겨 가는 자리에서 멈춘다.',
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
    ['유리에 손을 대면 ', `${particle(a, '은', '는')} 이쪽에, `, `${particle(b, '은', '는')} 건너편에 어른거린다.`]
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

export function repeatsRecentForm(line: CloudSentence, recent: CloudSentence[]): boolean
{
  const current = trigrams(line);
  return recent.some((previous) => {
    const before = trigrams(previous);
    let common = 0;
    for (const group of current) if (before.has(group)) common++;
    return common > 0 && 2 * common / (before.size + current.size) >= 0.70;
  });
}
