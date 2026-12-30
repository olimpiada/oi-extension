# OI Extension

Rozszerzenie do VSCodium i VS Code, którego używamy na stanowiskach
zawodników Olimpiady Informatycznej. Kompiluje, uruchamia i debuguje
aktywny plik C++ jednym klawiszem, z tymi samymi flagami kompilatora co
sprawdzarka OI.

*An extension for VSCodium and VS Code used on the contestants' machines of
the Polish Olympiad in Informatics. It builds, runs and debugs the active C++
file with one key, using the judge's compiler flags.*

## Co robi

W pliku `.cpp`, `.cc` albo `.cxx` zapisanym na dysku:

| Akcja | Skrót | Gdzie | Co się dzieje |
| --- | --- | --- | --- |
| Uruchom | `F5` | przycisk ▶ w pasku edytora | kompiluje i uruchamia program w terminalu, wejście z klawiatury |
| Uruchom z pliku wejściowego | – | przycisk z ikoną pliku | pyta o plik, kompiluje i uruchamia z tym plikiem na stdin |
| Debuguj | `Ctrl+F5` (`Cmd+F5` na macOS) | przycisk debugowania | kompiluje z `-g -O0` i startuje debugger CodeLLDB |
| Skompiluj | – | paleta poleceń | tylko kompiluje |

Szczegóły:

- Przed każdą akcją niezapisany plik jest zapisywany.
- Binarka trafia obok źródła: `a.cpp` daje `a`.
- Każdy plik ma swój terminal „Uruchom a.cpp”. Kolejne uruchomienie tego
  samego pliku zamyka poprzedni terminal, razem z programem, jeśli jeszcze
  działa.
- Błędy kompilacji są w panelu Output, kanał „OI Extension”. Tam też widać
  dokładne polecenie kompilacji.
- Skróty są odwrotnie niż domyślnie w VS Code (tam `F5` to debugowanie):
  na zawodach częściej się uruchamia niż debuguje. Działają tylko, gdy
  kursor jest w edytorze pliku C++ i nie trwa sesja debugowania. W trakcie
  debugowania `F5` dalej znaczy „kontynuuj”.

## Flagi kompilatora

Uruchom i Skompiluj biorą flagi ze zmiennej środowiskowej `CXXFLAGS`, jeśli
widzi ją proces edytora. Bez niej używają tego, czym kompiluje sprawdzarka:

```
-std=c++23 -O3 -static
```

Na macOS bez `-static`, bo tam nie da się zlinkować statycznie.

Debuguj kompiluje z `-g -O0` i bierze z `CXXFLAGS` (albo z powyższych
domyślnych) tylko `-std=`, `-D` i `-U`. Kod, który kompiluje się do
uruchomienia, kompiluje się więc też do debugowania, a optymalizacje nie
przeszkadzają debuggerowi.

`CXXFLAGS` jest dzielone na słowa tak jak w powłoce, więc działają
cudzysłowy, np. `CXXFLAGS='-std=c++20 -DLOCAL "-DNAME=a b"'`. Edytor musi
dostać tę zmienną przy starcie: ustaw ją w profilu powłoki albo uruchom
edytor z terminala.

Statyczne linkowanie wymaga statycznych bibliotek. Na Debianie i Ubuntu są
w standardowych pakietach (`g++`). Na Fedorze trzeba doinstalować
`glibc-static` i `libstdc++-static`, albo ustawić `CXXFLAGS` bez `-static`.

## Wymagania

- `g++` albo `clang++` w `PATH` (najpierw szukany jest `g++`),
- do debugowania rozszerzenie [CodeLLDB](https://open-vsx.org/extension/vadimcn/vscode-lldb),
- VSCodium albo VS Code 1.85 lub nowsze.

Działa na Linuksie, macOS i Windowsie. Na Windowsie potrzebny jest `g++`
z MinGW-w64 (np. z [MSYS2](https://www.msys2.org/)) w `PATH`. Uruchom
odpala tam program przez `cmd.exe`, niezależnie od domyślnej powłoki
terminala, a przed kompilacją zamyka poprzedni terminal tego pliku, bo
Windows nie pozwala nadpisać działającego `.exe`. Starsze kompilatory nie
znają `-std=c++23`; wtedy ustaw `CXXFLAGS`, np. `-std=c++20 -O3 -static`.

## Instalacja

Rozszerzenie jest na [Open VSX](https://open-vsx.org/extension/olimpiada/oi-extension),
więc w VSCodium wystarczy wyszukać „OI Extension” w widoku Extensions albo:

```sh
codium --install-extension olimpiada.oi-extension
```

Można też pobrać plik `.vsix` z [Releases](https://github.com/olimpiada/oi-extension/releases)
i zainstalować go:

```sh
codium --install-extension oi-extension-2026.0.2.vsix
```

albo w edytorze: widok Extensions, menu `…`, „Install from VSIX…”.

## Rozwój

Rozszerzenie jest w czystym JavaScripcie, bez zależności i bez kroku budowania.

```sh
npm test                               # testy jednostkowe (node --test, Node 22+)
npx @vscode/vsce package               # buduje oi-extension-<wersja>.vsix
```

Żeby wypróbować zmiany, otwórz ten katalog w VS Code i wciśnij `F5`
(Extension Development Host). W VSCodium zbuduj `.vsix` i zainstaluj go jak
wyżej.

Kod, który nie zależy od API edytora (dzielenie `CXXFLAGS`, wybór flag do
debugowania, cytowanie ścieżek), jest w `lib/flags.js` i ma testy w `test/`.

### Wydanie

Wersje są jak w paczkach OI: `<rok>.<główna>.<kolejna>`, np. `2026.0.1`
(VS Code wymaga trzech liczb bez zer na początku).

1. Podbij `version` w `package.json` i dopisz zmiany do `CHANGELOG.md`.
2. Utwórz na GitHubie release z tagiem `v<wersja>`, np. `v2026.0.1`.
3. Workflow `Build` sprawdzi, że tag zgadza się z wersją, zbuduje `.vsix`,
   dołączy go do release'u i opublikuje na Open VSX (trusted publishing,
   environment `openvsx`, bez tokenu w repo).

Każdy push i pull request też buduje `.vsix`; jest w artefaktach przebiegu.

## Autorzy

- Tomasz Kwiatkowski
- Mateusz Masiarz

## Licencja

[MIT](LICENSE), © Olimpiada Informatyczna
