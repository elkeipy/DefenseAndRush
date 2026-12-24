# TODO List

## 지침

- 지침 부분은 삭제하지마라.
- `## 계획`을 확인하고 `## 답변`에 답변만 작성해라. (구현은 하지 않는다.)
- `## 작업`을 확인하여 구현을 진행한다.
  - 완료되면 체크박스를 체크한다.
  - `## 답변` 영역에 발생 원인 및 간략한 구현 내용을 작성해라.
- 개발은 `develop` 브랜치에서 한다. `master`에는 `배포해` 때만 병합한다.
- CHANGELOG.md 와 README.md 파일을 늘 최신으로 유지해라.
- 게임 수치는 `packages/data` 에서만 바꾼다. `packages/sim/src` 에 숫자를 직접 쓰지 않는다.
- 구현 후에는 `npm test`, `npm run typecheck`, `npm run build`(배포 빌드)를 통과시켜라.
  - 수치나 규칙을 바꿨으면 `npm run sim` 결과(승률, 역전률)를 `## 답변`에 적는다.
  - 버그를 고치면 재현 테스트(vitest)를 추가하고, 화면 동작 버그면 `tools/client-smoke.ts`에도 확인 항목을 추가한다.
- `깃에 올려` 라고 하면 적당한 메시지를 추가해서 `develop`에 git commit/push 해라.
- `배포해` 라고 하면 `develop`을 master 에 병합하고, 태그 추가하고 푸시한다.
  - 배포 전에 위 검사와 `npm run smoke`(dev 서버를 띄운 상태)를 통과해야 한다. 직접 플레이 확인은 사용자가 `npm run dev` 로 한다.

## 계획

## 작업

- [ ] 

## 답변
