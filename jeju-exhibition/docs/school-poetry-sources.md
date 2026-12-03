# 학교 전시의 시구 길이와 물음형 빈도

학교 전시에서 두 단어로 새 시구를 만들 때 참고하는 길이는 **21~38자**, 물음형 빈도는 **약 15회에 한 번(6.72%)**으로 집계했다. 2026-12-03부터 학교 전시는 평서문만 쓰므로 물음형 빈도는 기록으로만 남기고 생성 지침에는 길이만 적용한다. 윤동주의 『하늘과 바람과 별과 시』에서 「서시」부터 「별 헤는 밤」까지 19편을 읽어 계산했다. 판매 상위 10권 중 이 한 권의 형식 통계를 생성 지침에 적용한다. 문장을 쓰는 언어 모델은 기존 가중치를 사용한다.

## 도서와 판본

예스24는 2026년 3월 20일 발표한 2016~2026년 자사 판매 집계에서 윤동주 유고시집 초판 복간본을 4위로 소개했다. 판매 순위는 도서 선정에만 사용했다. 본문은 별도로 한국어 위키문헌의 1948년판 전사를 읽었다. 1941년 자선시집에 해당하는 「서시」와 이어지는 18편을 표본으로 삼았다. [예스24 판매 집계](https://ch.yes24.com/article/details/82023) · [연세대학교 윤동주기념관의 자선시집 해설](https://artsandculture.google.com/story/ZQVxOv5SmmRsAw?hl=ko) · [위키문헌 1948년판 목차와 출처 표시](https://ko.wikisource.org/w/index.php?oldid=393074)

## 측정

위키문헌 전사에서 시 본문으로 표시된 블록만 읽고 제목, 날짜, 서문, 해설, 페이지 번호를 제외했다. 각 작품에서 빈 줄로 나뉜 연을 먼저 분리하고, 연 안에서 마침표·물음표·느낌표로 끝나는 구간과 마지막 남은 구간을 하나씩 세었다. 행만 바뀌는 곳은 한 칸의 공백으로 이어 원문의 여러 행이 만드는 호흡을 한 문장으로 비교했다. 글자 수는 유니코드 NFC 정규화 후 내부 공백과 문장부호를 포함해 센다.

19편에서 **119개 구간**이 나왔다. 글자 수를 오름차순으로 정렬한 뒤 25·75백분위에 해당하는 30번째·90번째 값을 택하면 각각 **21자·38자**다. 물음표로 끝나거나 ‘까·까나·냐·는가·인가·을가요·누구요’로 끝나는 구간은 **8개**였다. 이 비율은 표기와 어미로 식별한 물음형 빈도여서 문맥 속 의문을 모두 세지는 못한다. 시편별 평균 대신 119개 구간에 같은 가중치를 주었다.

| 전사 본문 | 구간 | 물음형 |
| --- | ---: | ---: |
| [서시](https://ko.wikisource.org/w/index.php?oldid=387685) | 3 | 0 |
| [자화상](https://ko.wikisource.org/w/index.php?oldid=387749) | 9 | 0 |
| [소년](https://ko.wikisource.org/w/index.php?oldid=387750) | 8 | 0 |
| [눈 오는 지도](https://ko.wikisource.org/w/index.php?oldid=387751) | 7 | 2 |
| [돌아와 보는 밤](https://ko.wikisource.org/w/index.php?oldid=387752) | 5 | 0 |
| [병원](https://ko.wikisource.org/w/index.php?oldid=387755) | 9 | 0 |
| [새로운 길](https://ko.wikisource.org/w/index.php?oldid=387756) | 5 | 0 |
| [간판 없는 거리](https://ko.wikisource.org/w/index.php?oldid=387757) | 8 | 0 |
| [태초의 아침](https://ko.wikisource.org/w/index.php?oldid=387758) | 4 | 0 |
| [또 태초의 아침](https://ko.wikisource.org/w/index.php?oldid=387759) | 6 | 1 |
| [새벽이 올 때까지](https://ko.wikisource.org/w/index.php?oldid=387760) | 5 | 0 |
| [무서운 시간](https://ko.wikisource.org/w/index.php?oldid=387761) | 6 | 1 |
| [십자가](https://ko.wikisource.org/w/index.php?oldid=387762) | 5 | 1 |
| [바람이 불어](https://ko.wikisource.org/w/index.php?oldid=387763) | 7 | 2 |
| [슬픈 족속](https://ko.wikisource.org/w/index.php?oldid=387764) | 2 | 0 |
| [눈감고 간다](https://ko.wikisource.org/w/index.php?oldid=387766) | 4 | 0 |
| [또 다른 고향](https://ko.wikisource.org/w/index.php?oldid=387767) | 6 | 1 |
| [길](https://ko.wikisource.org/w/index.php?oldid=387768) | 8 | 0 |
| [별 헤는 밤](https://ko.wikisource.org/w/index.php?oldid=387769) | 12 | 0 |
| **합계** | **119** | **8** |

## 재현과 갱신

Python 3 표준 라이브러리로 계산할 수 있다. 앱 폴더에서 아래를 실행하면 위 표의 판본을 읽어 작품별 집계와 상수 파일의 차이를 확인한다. 위키문헌 페이지가 인용하는 개별 스캔 페이지의 전사가 이후 교정될 수 있다.

```sh
python3 scripts/fit-poetry-form.py --wikisource > /tmp/gesture-school-poetry-form.ts &&
diff -u shared/schoolPoetryForm.ts /tmp/gesture-school-poetry-form.ts
```

사용 권한이 있는 시집 원문을 더 확보하면 작품당 UTF-8 텍스트 파일 하나에 제목·주석을 뺀 본문을 넣고 연 사이에 빈 줄을 둔다. 다음처럼 파일을 지정하면 같은 산식으로 다시 계산한다.

```sh
python3 scripts/fit-poetry-form.py /path/to/poems/*.txt > /tmp/gesture-school-poetry-form.ts
```

표준 출력에는 TypeScript 상수만, 표준 오류에는 구간 수와 물음형 수만 나온다. 새 자료의 판본·작품 수·집계 범위를 기록한 후 확인한 상수를 [학교 전시 형식 설정](../shared/schoolPoetryForm.ts)에 반영한다.
