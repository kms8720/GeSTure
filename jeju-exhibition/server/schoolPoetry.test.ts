import assert from 'node:assert/strict';
import test from 'node:test';
import { repeatsRecentForm } from './schoolPoetry.js';
import { schoolStartingWords } from './schoolArchive.js';
import { schoolFallbackSentences, validateModelSentence } from './sentenceComposition.js';

function line(text: string, words: string[])
{
  const result = validateModelSentence({ text, words }, words, 'school');
  assert.ok(result, text);
  return result;
}

test('only start-word pairs have prewritten fallbacks; other pairs have none', () =>
{
  assert.deepEqual(schoolFallbackSentences(['파도', '쏘는다']), []);
  assert.deepEqual(schoolFallbackSentences(['파도', '숨']), []);
  assert.equal(schoolFallbackSentences(['숨', '손']).length, 5);
});
test('school catches a short shared image in otherwise unrelated lines despite a change of particle', () =>
{
  const previous = line('우산을 털다가 흐르는 빛을 두 손으로 받았다.', ['우산', '손']);
  for (const phrase of ['흐르는 빛', '흐르는 빛은', '흐르는 빛에서도'])
  {
    const next = line(`겨울 틈에 놓인 ${phrase} 저녁 종이 울릴 무렵 사라졌다.`, ['겨울', '저녁']);
    assert.equal(repeatsRecentForm(next, []), false);
    assert.equal(repeatsRecentForm(next, [previous]), true, phrase);
  }
  const other = line('창에 식은 찻잔을 대니 손바닥이 간지럽다.', ['창', '손바닥']);
  assert.equal(repeatsRecentForm(other, [
    line('골목 끝 식은 찻잔에는 비가 한 모금 담겼다.', ['골목', '비'])
  ]), true);
});

test('school can distinguish required words from optional recycled imagery around them', () =>
{
  const previous = line('흐르는 빛을 등불 곁에 담아 걸었다.', ['빛', '등불']);
  assert.equal(repeatsRecentForm(line('새벽마다 흐르는 빛이 우체통 바닥에서 깜박인다.', ['빛', '우체통']), [previous]), true);
  const pair = ['파도', '숨'];
  const first = line('파도와 숨이 만나는 골목 끝에 꽃집 하나가 있었다.', pair);
  assert.equal(repeatsRecentForm(line('파도는 숨 곁에서 우산 장수에게 편지를 부쳤다.', pair), [first]), false);
});

test('school allows a single shared noun and everyday grammatical phrases', () =>
{
  const first = line('그 순간 빛이 낙엽 사이를 걷는 소리를 들을 수 있었다.', ['낙엽', '소리']);
  const second = line('그 순간 등불에 비친 빛은 도무지 잡을 수 없었다.', ['등불', '빛']);
  assert.equal(repeatsRecentForm(second, [first]), false);
});

test('a determiner and noun may recur once but not in three different lines', () =>
{
  const first = line('그 순간 파도가 먼 방파제를 넘어왔다.', ['파도', '방파제']);
  const second = line('등불 아래서 그 순간이 종이처럼 접혔다.', ['등불', '종이']);
  const third = line('주머니 속에서 꺼낸 그 순간을 아이는 꽃잎에 얹었다.', ['아이', '꽃잎']);
  assert.equal(repeatsRecentForm(second, [first]), false);
  assert.equal(repeatsRecentForm(third, [second, second]), false);
  assert.equal(repeatsRecentForm(third, [first, second]), true);
  const different = line('바람을 삼킨 매 순간마다 새벽은 멀어진다.', ['바람', '새벽']);
  assert.equal(repeatsRecentForm(different, [first, second]), false);

  const anchors = ['우리', '자리'];
  const one = line('우리 자리에 고양이가 기지개를 켰다.', anchors);
  const two = line('늦도록 우리 자리만 달빛에 젖어 있었다.', anchors);
  const three = line('우체부는 우리 자리를 향해 엽서를 던졌다.', anchors);
  assert.equal(repeatsRecentForm(three, [one, two]), false);
});

test('every start-word pair has five prewritten lines that pass the checks and do not repeat each other', () =>
{
  for (const [i, a] of schoolStartingWords.entries()) for (const b of schoolStartingWords.slice(i + 1))
  {
    const choices = schoolFallbackSentences([a, b]);
    assert.equal(choices.length, 5, `${a}+${b}`);
    for (const choice of choices)
      assert.equal(repeatsRecentForm(choice, choices.filter((other) => other !== choice)), false, choice.parts.map(part => part.text).join(''));
  }
});