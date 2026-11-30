# omp-korean-ui

Tern에서 실행하는 `omp` 대화 화면을 한국어로 표시하는 TypeScript 플러그인입니다. 시작 팁, 슬래시 명령 설명, 설정, 승인 버튼, `/git`과 `/hotkeys` 등 내장 화면의 문구를 번역합니다. 대화 내용, 파일명, 명령, 도구 출력은 원문 그대로 표시합니다.

지원 환경은 **Tern의 네이티브 대화 세션과 omp 19.3.0**입니다. `omp --version`으로 버전을 확인할 수 있습니다. Tern 자체 메뉴, 셸의 도움말, 독립 `omp git` 화면은 영어로 표시됩니다.

## 설치와 실행

Tern에서 이 저장소 폴더를 열고 다음 명령으로 이번 실행에만 적용합니다.

```sh
omp -e "$PWD"
```

이후 실행에도 적용하려면 같은 폴더에서 로컬 플러그인으로 연결한 뒤 Tern에서 `omp`를 실행합니다.

```sh
omp plugin link "$PWD"
omp
```

- `/settings`에서 `마우스 클릭으로 포커스 이동` 또는 `tui.mouse`를 검색하면 같은 설정이 나옵니다.
- `/git`에서 `?`를 누르면 한국어 Git 단축키를 열거나 닫을 수 있습니다.
- `/hotkeys`에서 한국어 동작 설명과 현재 키 바인딩을 확인할 수 있습니다.

플러그인이 로드되기 전 시작 안내가 잠시 영어로 보일 수 있습니다. 이미 열린 `omp` 세션에는 다시 시작하면 적용됩니다.

## 셸에서 사용하는 명령

```sh
omp --help
omp --model openai/gpt-5.2
omp --profile work
omp --no-session
omp -e "$PWD"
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

Bun과 Tern, `omp 19.3.0`을 설치하고 `tern`과 `omp`를 `PATH`에서 실행할 수 있는지 확인합니다. 테스트는 임시 사용자 디렉터리와 로컬 모델 응답을 사용합니다.

```sh
bun install --frozen-lockfile
bun test test/project-frame.test.ts test/settings.test.ts test/tern.test.ts
```

## 라이선스

[MIT](LICENSE)입니다. 설치와 모델 연결에 관한 자세한 안내는 [공식 omp 문서](https://github.com/can1357/oh-my-pi)를 참고하세요.
