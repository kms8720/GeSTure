/** 제주 배리어프리 전시의 문장 방향. 단어 추첨이나 관객 입력은 제한하지 않는다. */
export const EXHIBITION_THEME = {
  id: 'jeju-open-senses-v2',
  event: '장애예술페스타 열린 감각 Open Senses',
  name: '서로 다른 움직임, 함께 만드는 말',
  description: '저마다의 감각·움직임·표현·속도가 동등하게 참여하여 하나의 예술과 의미를 함께 만들어 가는 만남',
  sentenceDirection: '함께 표현하는 구체적인 장면에 여운을 남긴다. 시적인 표현도 장면과 두 단어의 관계를 이해할 수 있을 때만 사용한다.',
  introduction: '각자의 휴대폰으로 한 손의 서로 다른 손가락을 움직이며, 저마다의 움직임이 하나의 말과 문장으로 만나는 참여형 작품입니다.'
} as const;

export type ExhibitionProfile = 'jeju' | 'school';

export const SCHOOL_THEME = {
  id: 'school-poetry-v1',
  event: 'Resonance',
  name: 'GeSTure: 낯선 공존',
  description: '손의 움직임이 다른 이가 남긴 말과 만나 새로운 의미로 울린다.'
} as const;
