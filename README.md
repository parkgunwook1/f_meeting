# 우리 언제 만날까? (MeetDay)

친구들이 각자 되는 날짜를 고르면, 가장 많이 겹치는 날을 추천하는 웹 서비스입니다.

이번 버전은 날짜만 다룹니다. 한 모임은 최대 30명, 조율 기간은 1일에서 360일입니다. 시간대, 장소 투표, 알림, 회원 가입은 없습니다.

## 시스템 아키텍처

브라우저의 HTML, CSS, JavaScript만 사용합니다. 데이터는 Firebase Anonymous Authentication과 Cloud Firestore에 저장하고, 사이트는 GitHub Pages에 올립니다. 별도의 서버는 없습니다.

```text
index.html / room.html
        │
        ▼
   js/store.js  ── 설정이 없으면 localStorage 데모
        │
        ▼
 Anonymous Auth + Firestore
```

모임 주소는 `room.html?id={roomId}` 입니다. GitHub Pages는 주소 재작성을 지원하지 않고, 저장소 페이지의 하위 경로에서도 동작해야 하므로 CSS와 JS는 상대 경로를 씁니다.

익명 로그인의 `uid`는 이 브라우저에만 남습니다. 저장소를 지우거나 다른 브라우저, 카카오톡 인앱에서 열면 새 참여자가 됩니다.

### 데이터 구조

```text
rooms/{roomId}
  name, ownerUid, startDate, endDate, memberCount, createdAt, confirmedDate, status

rooms/{roomId}/members/{uid}
  nickname, joinedAt, submittedAt, updatedAt, availableDates

rooms/{roomId}/nicknameLocks/{nickname}
  uid

rooms/{roomId}/banned/{uid}
  nickname, bannedAt

users/{uid}/rooms/{roomId}
  name, owner, joinedAt, status, confirmedDate, startDate, endDate
```

날짜는 `YYYY-MM-DD` 문자열입니다. 한국 시간대의 연·월·일을 직접 붙이며, `toISOString()`으로 날짜를 자르지 않습니다. 일정은 사람마다 문서를 나눠 동시에 저장해도 덮어쓰지 않습니다. 닉네임 잠금과 `memberCount`로 중복 닉네임과 30명 상한을 규칙에서 확인합니다. 내보내기는 현재 참여만 끝내고, 같은 초대 링크로 다시 들어올 수 있습니다.

내 모임 목록은 `users/{uid}/rooms`만 읽습니다. 모임 전체 목록 조회는 규칙에서 거부합니다.

## Firebase 프로젝트 만들기

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만듭니다. 이 저장소의 프로젝트 ID는 `frendis-meeting`입니다.
2. Google Analytics는 켜지 않아도 됩니다.

## Firestore 활성화

1. 빌드 → Firestore Database → 데이터베이스 만들기를 누릅니다.
2. 위치는 `asia-northeast3` (서울)을 고릅니다. 만든 뒤에는 위치를 바꿀 수 없습니다.
3. 이 폴더에서 규칙을 배포합니다.

```bash
firebase deploy --only firestore:rules --project frendis-meeting
```

이미 `project/made`에서 `firebase init`을 했다면, 그 `firebase.json`의 rules 경로가 `meetday/firestore.rules`를 가리키는지 확인합니다.

## Anonymous Authentication

1. Authentication → 시작하기 → Sign-in method에서 **익명**을 켭니다.
2. 자동 정리는 끄고 둡니다. 켜면 30일이 지난 익명 계정이 삭제되어 기존 일정과 연결이 끊깁니다.

## 승인된 도메인

Authentication → Settings → 승인된 도메인에 다음을 넣습니다.

- `localhost`
- `parkgunwook1.github.io`

`https://` 없이 도메인만 입력합니다.

## Firebase Config

1. 프로젝트 설정 → 일반 → 내 앱에서 웹 앱을 등록합니다. Hosting은 체크하지 않습니다.
2. `js/firebase-config.example.js`를 `js/firebase-config.js`로 복사하고 `firebaseConfig` 값을 채웁니다.
3. `apiKey`가 `YOUR_`로 시작하면 데모 모드로 동작하고, Firestore에는 쓰지 않습니다. 값이 채워지면 Firestore만 사용합니다.

웹 앱 설정은 사이트에 공개되는 값입니다. 보안은 Firestore Rules가 담당합니다. Admin SDK 서비스 계정 키는 저장소에 넣지 않습니다.

GitHub Pages에서 바로 실행되도록 이 저장소에는 공개 클라이언트 설정이 포함되어 있습니다.

## Firestore Security Rules

규칙은 `firestore.rules`입니다. 테스트 모드처럼 일정 기간 모든 읽기와 쓰기를 허용하지 않습니다. 그 상태로 배포하면 링크를 아는 사람이 모임을 지울 수 있습니다.

규칙은 인증, 필드 타입, 이름과 닉네임 형식, 본인 일정만 수정, 방장만 설정 변경을 검사합니다. 내보내진 사람도 열린 모임에는 다시 참여할 수 있습니다. 기간 360일과 날짜 목록의 각 값은 화면에서 한 번 더 거릅니다. Rules에는 리스트 전체를 순회하거나 두 날짜의 일수를 계산하는 기능이 없습니다.

배포:

```bash
firebase deploy --only firestore:rules --project frendis-meeting
```

## 로컬 실행

ES Module은 `file://`로 열리지 않습니다. 모임 폴더에서 정적 서버를 띄웁니다.

```bash
npx --yes serve -l 5173
```

브라우저에서 `http://localhost:5173`을 엽니다.

## GitHub Pages

1. `https://github.com/parkgunwook1/f_meeting` 저장소의 `main` 브랜치 루트에 이 폴더의 파일을 올립니다.
2. 저장소 Settings → Pages → Branch를 `main`, 폴더를 `/ (root)`로 저장합니다.
3. 공개 주소는 `https://parkgunwook1.github.io/f_meeting/` 입니다.

상대 경로를 쓰는 이유: 사이트가 도메인 루트가 아니라 `/f_meeting/` 아래에 생기기 때문입니다. `/css/common.css`처럼 루트 절대 경로를 쓰면 파일을 찾지 못합니다.

## 초대 링크

```text
https://parkgunwook1.github.io/f_meeting/room.html?id={roomId}
```

`roomId`는 `crypto.randomUUID()`로 만든 값입니다. 이 주소가 입장에 필요한 비밀입니다.

## 비용

Spark 요금제의 무료 한도는 Firebase 콘솔 → 사용량 및 청구에서 확인합니다. Firestore 무료 한도는 하루 읽기 50,000, 쓰기 20,000, 삭제 20,000입니다.

모임방을 열면 참여자 수만큼 문서를 읽고, 이후에는 변경된 문서만 읽습니다. 날짜를 누를 때마다 저장하지 않고 저장 버튼에서 본인 문서 1건만 갱신합니다. 30명, 360일 제한은 이 한도 안에 두기 위한 것입니다.

## 테스트

```bash
node --test tests/logic.test.mjs
```

브라우저에서는 두 개의 시크릿 창으로 같은 초대 링크에 참여해 일정이 새로고침 없이 반영되는지 확인합니다. 같은 닉네임, 31번째 참여, 내보낸 뒤 같은 링크로 다시 입장, 일반 참여자의 확정 버튼이 없는지도 확인합니다.

## 주요 오류

| 증상 | 확인 |
| --- | --- |
| 권한이 없습니다 | Rules가 배포되었는지, 익명 로그인이 켜져 있는지 확인합니다. |
| 이 주소에서는 익명 로그인을 사용할 수 없습니다 | 승인된 도메인에 현재 호스트가 있는지 확인합니다. |
| 이미 사용 중인 닉네임입니다 | 같은 모임 안에서 닉네임은 하나뿐입니다. 영문 대소문자는 다른 이름입니다. |
| 모임 인원이 가득 찼습니다 | 참여자는 30명까지입니다. |
| 날짜가 하루 밀립니다 | `toISOString().slice(0, 10)`을 쓰지 말고 한국 시간대의 연·월·일을 붙입니다. |
| 데모와 실제 데이터가 섞입니다 | `firebase-config.js`의 키가 비어 있으면 데모, 채워져 있으면 Firestore만 사용합니다. |
