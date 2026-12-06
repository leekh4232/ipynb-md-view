# ipynb · md Viewer

[NotePDF](https://notepdf.hossam.kr) VS Code 확장의 크롬 확장 버전입니다. `.ipynb` · `.md` 파일을 NotePDF와 같은 테마(Indigo 페이지 테마 + Markdown Reader Dark 코드 테마)로 보여 주고 PDF로 변환합니다.

## 기능

| 기능 | 내용 |
|:--|:--|
| 파일 자동 열기 | 크롬에서 `file://` 의 `.ipynb` · `.md` 를 열면 뷰어로 넘어감. 팝업에서 끌 수 있음 |
| 왼쪽 목차 | 1~6수준 제목 목록. 스크롤하면 지금 보는 절과 상위 절이 강조됨. 제목 찾기 입력란 |
| 오른쪽 미니맵 | 문서 전체를 축소해 보여 줌. 누르거나 끌어서 이동 |
| 사이드바 열기/닫기 | 툴바 양 끝 단추. 상태를 기억함 |
| 색상 테마 | 라이트: Orca Light · VS Code Light · GitHub Light. 다크: Orca Dark · VS Code Dark · GitHub Dark · Dracula · One Dark · Nord. 코드 블록도 같은 이름의 코드 테마로 바뀜. PDF는 테마와 상관없이 NotePDF 기본 모양(Indigo + Markdown Reader Dark 코드)으로 만듦 |
| 글자 크기 | `−` · `원본` · `+` (70~200%). PDF는 원본 크기로 만듦 |
| PDF 변환 | A4, 여백 48px(0.5in), 머릿말에 파일 이름, 꼬릿말에 `쪽 / 전체 쪽`. 글자 선택·검색 가능, 제목이 책갈피가 됨. 다운로드 폴더에 저장하고 같은 이름이 있으면 번호를 붙임 |
| Teacher Mode | 켜면 **강사 PDF** 단추가 생김. 통합 · 호쌤 · 쭈쌤 중 고른 강사 마크를 모든 페이지 오른쪽 위에 넣음 |
| 비밀번호 PDF | **PDF** 옆 자물쇠 단추, 또는 강사 PDF 메뉴의 **비밀번호 걸기**. NotePDF와 같이 AES-256으로 암호화하고 메모 · 양식 입력만 허용(인쇄 · 복사 · 편집은 막음). 입력한 비밀번호로 소유자 권한도 풀림. **이 비밀번호를 기억하기**를 켜면 다음에 미리 채워 둠 |
| 자동 새로 고침 | 파일이 바뀌면 1초 안에 다시 그림. 읽던 위치 유지 |
| 끌어다 놓기 | 뷰어 창에 파일을 끌어다 놓거나 **파일 열기**로 고름 |

## 설치

1. 저장소를 받습니다.
2. 크롬에서 `chrome://extensions` 를 열고 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 눌러 `extension` 폴더를 고릅니다.
4. 확장의 **세부정보**에서 **파일 URL에 대한 액세스 허용**을 켭니다. 켜지 않으면 로컬 파일을 자동으로 열 수 없습니다.

## PDF 변환 방식

`chrome.debugger` 의 `Page.printToPDF` 로 만듭니다. 변환하는 동안 크롬 위쪽에 "디버깅을 시작했습니다" 알림줄이 잠깐 보입니다. 그 탭에 개발자 도구가 열려 있으면 변환할 수 없습니다.

## 개발

렌더러 `src/render.ts` · `src/notebook.ts` 는 NotePDF에서 그대로 가져왔습니다. 암호화 `src/encrypt.ts` 는 NotePDF와 같은 `@cantoo/pdf-lib` 를 씁니다. 고친 뒤 번들을 다시 만듭니다.

```sh
npm install
npm run build   # extension/vendor/render.js · encrypt.js
npm run pack    # ipynb-md-view.zip
```

`extension/media` 의 테마 CSS와 강사 마크도 NotePDF의 `media` 에서 복사한 것입니다.
