const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildRunCommand,
  buildWindowsRunArgs,
  defaultCxxFlags,
  isCppFile,
  pickDebugCxxFlags,
  shellQuote,
  splitShellWords
} = require("../lib/flags");

test("splitShellWords splits on whitespace", () => {
  assert.deepEqual(splitShellWords("  -std=c++23   -O3\t-static "), ["-std=c++23", "-O3", "-static"]);
  assert.deepEqual(splitShellWords(""), []);
});

test("splitShellWords handles quotes and backslashes like sh", () => {
  assert.deepEqual(splitShellWords(`-DNAME="a b" -DX='c d'`), ["-DNAME=a b", "-DX=c d"]);
  assert.deepEqual(splitShellWords(`-DX='a\\b'`), ["-DX=a\\b"]);
  assert.deepEqual(splitShellWords(`-DX="a\\"b"`), [`-DX=a"b`]);
  assert.deepEqual(splitShellWords(`-DX="a\\nb"`), ["-DX=a\\nb"]);
  assert.deepEqual(splitShellWords(`a\\ b c`), ["a b", "c"]);
  assert.deepEqual(splitShellWords(`'' x`), ["", "x"]);
});

test("splitShellWords rejects an unterminated quote", () => {
  assert.throws(() => splitShellWords(`-DX="abc`), /Unterminated quote/);
});

test("pickDebugCxxFlags keeps only -std, -D and -U", () => {
  assert.deepEqual(
    pickDebugCxxFlags(["-std=c++23", "-O3", "-static", "-s", "-DLOCAL", "-UNDEBUG", "-Wall"]),
    ["-std=c++23", "-DLOCAL", "-UNDEBUG"]
  );
  assert.deepEqual(pickDebugCxxFlags(["-D", "LOCAL", "-O2", "-U", "X"]), ["-D", "LOCAL", "-U", "X"]);
  assert.deepEqual(pickDebugCxxFlags(["-O2", "-D"]), []);
});

test("defaultCxxFlags matches the judge, without -static on macOS", () => {
  assert.deepEqual(defaultCxxFlags("linux"), ["-std=c++23", "-O3", "-static"]);
  assert.deepEqual(defaultCxxFlags("darwin"), ["-std=c++23", "-O3"]);
});

test("shellQuote and buildRunCommand quote paths for a POSIX shell", () => {
  assert.equal(shellQuote("/tmp/it's a"), `'/tmp/it'\\''s a'`);
  assert.equal(buildRunCommand("/tmp/a b/a"), `'/tmp/a b/a'`);
  assert.equal(buildRunCommand("/tmp/a", "/tmp/in 1.txt"), `'/tmp/a' < '/tmp/in 1.txt'`);
});

test("buildWindowsRunArgs runs the binary through cmd.exe /k", () => {
  assert.equal(buildWindowsRunArgs("C:\\a b\\a.exe"), `/d /s /k ""C:\\a b\\a.exe""`);
  assert.equal(
    buildWindowsRunArgs("C:\\a b\\a.exe", "C:\\t\\in 1.txt"),
    `/d /s /k ""C:\\a b\\a.exe" < "C:\\t\\in 1.txt""`
  );
});

test("isCppFile accepts .cpp, .cc and .cxx in any case", () => {
  assert.ok(isCppFile("/x/a.cpp"));
  assert.ok(isCppFile("/x/A.CC"));
  assert.ok(isCppFile("/x/b.cxx"));
  assert.ok(!isCppFile("/x/a.c"));
  assert.ok(!isCppFile("/x/a.cpp.txt"));
  assert.ok(!isCppFile("/x.cpp/a"));
});
