# omp-korean-ui

`omp`의 `/settings` 화면을 한국어로 표시하는 TypeScript 플러그인입니다. Tern과 일반 터미널에서 설정 이름과 설명을 한국어로 검색할 수 있습니다. 입력창, 대화 화면, 도구, 추론 상태, 슬래시 명령 설명은 omp의 영어 표시를 그대로 사용합니다.

Tern은 터미널 화면을 그리는 앱이며, 번역 대상은 그 안에서 실행하는 `omp`의 설정입니다. Tern 앱 자체의 메뉴와 환경설정 언어는 Tern에서 관리합니다.

`omp 19.3.0`과 `19.4.0`을 Tern 0.9.40 및 일반 터미널에서 검증했습니다. 업데이트 후에도 설정 인터페이스가 호환되면 기존 번역을 적용합니다. 새로 추가된 설정은 번역이 추가될 때까지 영어로 표시됩니다.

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

## 셸에서 사용하는 명령

```sh
omp --help
omp --model openai/gpt-5.2
omp --profile work
omp --no-session
```

| 구문 | 설명 |
| --- | --- |
| `omp [COMMAND]` | 인수 없이 대화를 열거나 `config`, `plugin`, `git` 같은 하위 명령을 실행합니다. |
| `omp [MESSAGES...]` | 첫 메시지를 전달합니다. `@파일`로 파일을 첨부할 수 있습니다. |
| `--model=<value>` | 모델을 선택합니다. `공급자/모델` 형식은 정확히 일치하는 항목을 지정합니다. |
| `--profile=<value>` | 인증, 세션, 설정, 캐시가 분리된 프로필을 사용합니다. |
| `--cwd=<value>` | 작업 디렉터리를 지정합니다. |
| `-e, --extension=<value>` | 확장 파일 또는 확장 패키지 경로를 불러옵니다. 여러 번 지정할 수 있습니다. |
| `--no-extensions` | 자동 확장 검색을 끕니다. 명시적으로 지정한 `-e`는 적용됩니다. |
| `--no-session` | 현재 대화 세션을 저장하지 않습니다. |
| `-c, --continue` | 이전 세션을 이어서 엽니다. |
| `-r, --resume=<value>` | ID 앞부분이나 경로로 세션을 다시 엽니다. 세션을 지정하지 않으면 선택기를 엽니다. |
| `-p, --print` | 대화 화면 없이 프롬프트를 처리하고 종료합니다. |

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
