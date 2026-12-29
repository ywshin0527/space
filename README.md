# VOIDRUNNER X

끝없는 우주를 탐험하는 3D 우주 액션 게임. 설치 없이 바로 실행됩니다: https://ywshin0527.github.io/space/

## 흐름
정거장에서 의뢰 → 우주 전투·탐사 → 관문 좌표 조각 3개 → 관문 행성 착륙 → 고대 첨탑과 수호자 → 관문을 통과해 다음 지역. SECTOR X를 지나면 지역이 무한히 생성됩니다.

## 조작
| 키 | 우주 | 행성 |
| --- | --- | --- |
| WASD | 비행 | 걷기 |
| 좌클릭 / 우클릭을 누르고 이동 | 발사 / 회전 | 광선총 / 회전 |
| R | 미사일 | 궤도 포격 |
| SPACE, F, C, X | 능력 1~4 | 점프·제트팩, 구르기 |
| 1~5, 휠 | 무기 교체 | 광선총 교체 |
| SHIFT | 부스터 | 달리기 |
| E | 대화 · 도킹 · 강하 · 이륙 | |

휴대폰은 왼쪽 조이스틱으로 이동하고 오른쪽 화면을 끌어 회전합니다.

## 구조
빌드 과정이 없는 정적 사이트입니다. `src/main.js` 상태와 연결, `regions.js` 지역·행성, `surface.js` 행성 지형, `ground.js` 지상 전투·보스, `combat.js` 우주 전투, `gear.js` 무기 진화·능력·교역, `missions.js` 의뢰, `station.js` 정거장. 저장은 브라우저 localStorage에 보관됩니다.

three.js r188 (MIT), Michroma · Saira Semi Condensed (OFL). 그래픽과 소리는 모두 코드로 생성합니다.
