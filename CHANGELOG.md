# Changelog

## 2026.0.2

- Run and Run with Input File work on Windows. The program runs through
  `cmd.exe` whatever the default terminal shell is, and the file's previous
  run terminal is closed before compiling, since Windows cannot overwrite a
  running `.exe`. Linux and macOS behave as before.
- Releases are published to Open VSX from CI.

## 2026.0.1

First public release. Changes from 0.0.11, the version shipped on contest
machines:

- `F5` and `Ctrl+F5` no longer act during a debug session, so `F5` continues
  the debugger instead of starting a new run.
- Buttons in the editor title bar act on the file of that editor, not on
  whichever editor is active.
- Running a file again closes its previous run terminal instead of opening
  another one.
- A second compilation does not start while one is running.
- The input file is chosen before compiling, so cancelling the dialog does
  not compile.
- `.CPP` and other upper-case extensions get the shortcuts and buttons too.
- `CXXFLAGS` is split like in a POSIX shell (no escapes inside single
  quotes); `-D NAME` and `-U NAME` written as two words are kept for
  debugging.
- No `-static` in the default flags on macOS.
- Run says it is not supported on Windows instead of sending a command the
  shell does not understand.
- Removed strings left over from the removed "paste test input" feature and
  the `onCommand` activation events that VS Code generates itself.
