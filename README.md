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

Bun과 `omp 19.4.0`이 필요합니다. Tern 테스트를 실행하려면 `tern`도 `PATH`에 추가합니다. 테스트는 임시 사용자 디렉터리를 사용합니다.

```sh
bun install --frozen-lockfile
bun test test/project-frame.test.ts test/settings.test.ts test/terminal.test.ts test/tern.test.ts
```

## 라이선스

[MIT](LICENSE)입니다. 설치와 모델 연결에 관한 자세한 안내는 [공식 omp 문서](https://github.com/can1357/oh-my-pi)를 참고하세요.
