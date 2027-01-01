# omp-korean-ui

`omp`의 `/settings` 화면과 기본 슬래시 명령 자동완성 메뉴를 한국어로 표시하는 TypeScript 플러그인입니다. Tern과 일반 터미널에서 설정 이름과 설명을 한국어로 검색할 수 있습니다. 입력창에 `/`를 입력하면 명령 설명, 하위 명령 안내, 현재 상태를 한국어로 볼 수 있습니다. `/settings`, `/session info`처럼 명령 이름과 인수는 그대로 입력합니다.


## 설치와 실행

터미널에서 `omp`와 `git`을 실행할 수 있다면, 다음 한 줄로 설치합니다.

```sh
omp plugin install github:devonlyian/omp-korean-ui
```

설치가 끝나면 `omp`를 새로 실행하고 `/settings`를 엽니다. `마우스 클릭으로 포커스 이동`이나 `tui.mouse`를 검색하면 같은 설정을 찾을 수 있습니다.

GitHub에서 설치한 플러그인은 아래 명령으로 업데이트한 뒤 `omp`를 다시 시작합니다.

```sh
omp plugin upgrade omp-korean-ui
```

### 독립 Git 화면

`omp git [REVISION] [FLAGS]`는 diff 화면, 스테이징 사이드바, 커밋 메시지 입력창을 갖춘 전체 화면 Git 인터페이스를 엽니다. `REVISION`을 생략하면 작업 트리를 보고, 지정하면 해당 커밋을 봅니다. `-C, --dir=<value>`는 현재 디렉터리 대신 지정한 디렉터리에서 실행합니다.

```sh
omp git --help
omp git
omp git HEAD~2
omp git -C ~/projects/app
```

## 검증

Bun과 `omp 19.9.2` 버전이 필요합니다. Tern 테스트를 실행하려면 `tern`도 `PATH`에 추가합니다. 테스트는 임시 사용자 디렉터리를 사용합니다.

```sh
bun install --frozen-lockfile
bun test test/project-frame.test.ts test/settings.test.ts test/terminal.test.ts test/tern.test.ts
```

## omp 새 버전 자동 지원

`omp update`는 `main`에 푸시할 때 npm에서 새 omp 버전을 확인하며, 10분 간격으로도 실행을 예약합니다. [GitHub Actions 예약 실행](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)은 지연되거나 누락될 수 있습니다. 바로 확인하려면 Actions → `omp update` → `Run workflow`에서 `rehearse`를 끈 채 실행하세요.

새 버전이 나오면 번역할 항목을 정리한 이슈를 만들어 Copilot에게 할당합니다. Copilot이 PR을 올리면 `check` 워크플로로 검증하고, 통과하면 기존 커밋 형식에 맞춘 메시지로 자동 머지합니다. 검증이 세 번 실패하거나 진행이 멈추면 `needs-human` 라벨을 붙이고 사람을 기다립니다.

이 워크플로를 쓰려면 저장소 Secret `COPILOT_PAT`이 필요합니다. 이 저장소에만 접근하는 fine-grained 토큰을 만들고 Metadata 읽기 권한과 Actions·Contents·Issues·Pull requests 읽기/쓰기 권한을 줍니다.

Actions 탭에서 `omp update`를 `rehearse`를 켜고 수동 실행하면 현재 omp 버전으로 같은 과정을 끝까지 돌려 봅니다. 이 경우 PR은 머지하지 않고 닫습니다.

## 라이선스

[MIT](LICENSE)입니다. 설치와 모델 연결에 관한 자세한 안내는 [공식 omp 문서](https://github.com/can1357/oh-my-pi)를 참고하세요.
