import assert from 'node:assert/strict';
import test from 'node:test';
import { hasMalformedConjugation } from './koreanPoeticDiction.js';

test('rejects invalid present endings in complete verbs, compounds and quoted speech', () =>
{
  const invalid = [
    '파도가 숨을 끊고, 바다 위로 흔들리는 빛을 쏘는다.',
    '등대는 불빛을 내리쏘는다고 했다.',
    '네 그림자는 조용히 가는다.',
    '너는 종이배의 모서리를 접고 나는 모서리를 펼는다.',
    '저 소리가 종이 위로 흐르는다.',
    '지나간 구름을 보았는다.',
    '종이배는 작은 섬이 됬다.'
  ];
  for (const line of invalid) assert.equal(hasMalformedConjugation(line.normalize('NFD')), true, line);
});

test('accepts valid verbs, modifiers and a standalone conjugation of 늘다', () =>
{
  const valid = [
    '등대가 파도에 빛을 쏜다.',
    '거품이 솟는다, 아이는 웃는다.',
    '숨을 고르며 잠깐 꿈을 꾼다.',
    '잎을 갉아먹는 벌레 곁에서 새가 운다.',
    '문을 여는 손끝에 아침이 닿는다.',
    '빛을 쏘는 등대와 흐르는 물 사이로 새가 난다.',
    '봄비가 내릴 때마다 강물이 는다.',
    '함께 걸으면 발자국이 는다고 했다.',
    '누군가는 피리를 분다는 소식에 귀를 기울였다.',
    '해 질 무렵 종이배는 작은 섬이 됐다.'
  ];
  for (const line of valid) assert.equal(hasMalformedConjugation(line), false, line);
});
