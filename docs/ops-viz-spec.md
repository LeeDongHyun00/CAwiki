# 운영 교과서 도식 명세 (ops/data/viz/*.json)

교과서 페이지(`ops.html`)는 절마다 **도식을 먼저** 보여 주고 원문은 "본문 읽기"로 접어 둔다.
도식은 장마다 JSON 파일 하나(`ops/data/viz/<장 id>.json`)에 데이터로 적고, `lib/ops-viz.js`가 그린다.
작성 후 `node tools/validate_viz.mjs <장 id>`로 검사한다.

## 파일 형식

```json
{
  "id": "ch5",
  "hook": "IP가 만든 길 위에, 순서를 지키고 잃으면 다시 보내는 통로(TCP)와 문 번호(포트)를 놓는다.",
  "sections": {
    "inmap": [ { "type": "seq", ... } ],
    "s5-1":  [ { "type": "cards", ... } ],
    "s5-3":  [ { "type": "seq", ... }, { "type": "callout", ... } ]
  }
}
```

- `id`: `ops/data/book.json`의 장 id (`ch1`~`ch36`, `intro`, `p6sum`, `appendix`).
- `hook`: 장 카드와 장 머리에 쓰는 한 문장(60자 안팎). 이 장이 지도에서 무엇을 하는지.
- `sections`: 키는 book.json의 절 id(`inmap`, `s5-1`, `practice` 등). 값은 도식 배열(보통 1개, 많아야 3개).
  - `where`(지도에서 이 장의 위치), `summary`(핵심 정리), `interview`(면접 질문)는 페이지가 직접 그리므로 **적지 않는다**.
  - 도식이 없는 절은 원문이 펼쳐진 채로 나온다. 모든 절에 도식을 다는 것이 목표다.

## 작성 원칙

1. **교과서에 있는 내용만** 도식으로 옮긴다. 새 사실·수치를 지어내지 않는다.
2. 도식은 "읽지 않고 보는" 용도다. 라벨은 짧게(`label` 14자 안팎, `sub` 40자 안팎). 긴 설명은 원문 몫이다.
3. 내용의 **모양**에 맞는 종류를 고른다.
   - 순서가 있는 단계 → `flow` (주고받음이 있으면 `seq`)
   - 하나에서 여럿으로 갈라짐 → `branch`
   - 위아래 계층(스택, 메모리 계층, OSI) → `layers`
   - 두세 방식 비교 → `compare` / 여러 항목 × 여러 기준 → `matrix`
   - 크기·속도 차이 → `scale` / 한계선이 있는 사용률 → `meters`
   - 되풀이 고리(재시도 폭풍, 캐시 갱신) → `cycle`
   - 증상 → 원인 → 확인 → `triage`
   - 같은 무게의 개념 나열 → `cards` / 위계 → `tree` / 시간 흐름 → `timeline`
   - 명령어 모음 → `cmds` / 외워 둘 한 줄 → `callout`
4. 원문의 ASCII 그림과 표는 거의 항상 도식으로 바꿀 대상이다.
5. 인라인 서식은 `` `코드` ``와 `**굵게**`만 쓴다.
6. `tone`은 강조가 필요한 곳에만: `accent`(핵심), `bad`(고장·위험), `ok`(정상·권장), `warn`(주의), `muted`(부차).

모든 도식은 공통으로 `title`(선택), `caption`(선택, 한두 문장)을 가질 수 있다.

## 종류별 필드

| type | 필수 필드 | 항목 필드 |
| --- | --- | --- |
| `flow` | `nodes[]`, 선택 `dir: "h"\|"v"` | `label`, `sub?`, `tone?`, `edge?`(다음 노드로 가는 화살표 위 글) |
| `branch` | `from{label,sub?,tone?}`, `to[]` | `label`, `sub?`, `edge?`, `tone?` |
| `layers` | `items[]` (위에서 아래 순) | `label`, `sub?`, `tag?`(왼쪽 작은 꼬리표), `tone?` |
| `seq` | `actors[]`(2~5개, 각 10자 이내), `steps[]` | 메시지 `{from,to,label,tone?,dashed?}` 또는 메모 `{note, at, tone?}`. `from==to`면 자기 자신 처리 |
| `compare` | `cols[]` (2~4개) | `title`, `sub?`, `points[]`, `foot?`, `tone?` |
| `matrix` | `headers[]`, `rows[][]` | 칸 값 `O`, `X`, `△`는 기호로 그려짐. 첫 열은 행 이름 |
| `scale` | `items[]`, 선택 `linear: true` | `label`, `value`(숫자, 같은 단위), `display`(보일 글), `tone?` |
| `meters` | `items[]` | `label`, `value`(0~100), `limit?`(0~100 한계선), `display?`, `tone?` |
| `cycle` | `items[]` (3~6개), 선택 `center` | `label`(8자 이내), `sub?`, `tone?` |
| `triage` | `rows[]`, 선택 `heads[3]` | `symptom`, `cause`, `check`, `tone?` |
| `cards` | `items[]` | `title`, `body?`, `tag?`, `tone?` |
| `callout` | `text`, 선택 `sub`, `tone` | — |
| `timeline` | `items[]` | `t`(시각·순번), `label`, `sub?`, `tone?` |
| `tree` | `root` | `label`, `sub?`, `tone?`, `children[]?` |
| `cmds` | `items[]` | `cmd`, `what` |

## 예시

```json
{ "type": "seq", "title": "연결 수립: 3-way handshake",
  "actors": ["클라이언트", "서버"],
  "steps": [
    { "from": "클라이언트", "to": "서버", "label": "SYN" },
    { "from": "서버", "to": "클라이언트", "label": "SYN + ACK" },
    { "from": "클라이언트", "to": "서버", "label": "ACK" },
    { "note": "이제 데이터를 보낼 수 있음", "at": "서버", "tone": "ok" }
  ],
  "caption": "왕복 한 번(1 RTT)이 지나야 첫 데이터를 보낼 수 있습니다." }
```

```json
{ "type": "triage", "rows": [
  { "symptom": "connection refused", "cause": "포트에서 듣는 프로세스 없음", "check": "`ss -ltnp`", "tone": "bad" },
  { "symptom": "timeout", "cause": "중간에서 패킷이 버려짐(방화벽)", "check": "`nc -vz 호스트 포트`" } ] }
```
