const { extname } = require("path");

// Helpers that do not depend on the VS Code API, so they can be unit tested
// with plain `node --test`.

const CPP_EXTENSIONS = [".cpp", ".cc", ".cxx"];

// The OI judge (SIO2) compiles with g++ -std=c++23 -O3 -static (and -s).
// These defaults are used only when CXXFLAGS is not visible to the editor
// process. macOS cannot link fully static binaries, so -static is left out
// there.
function defaultCxxFlags(platform = process.platform) {
  const flags = ["-std=c++23", "-O3"];
  if (platform !== "darwin") {
    flags.push("-static");
  }
  return flags;
}

// Only flags that change what the code means. Optimization, -static and
// -s (strip) are left out, they get in the way of the debugger.
function pickDebugCxxFlags(flags) {
  const picked = [];
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i];
    if (/^-std=/.test(flag) || /^-[DU]./.test(flag)) {
      picked.push(flag);
    } else if ((flag === "-D" || flag === "-U") && i + 1 < flags.length) {
      picked.push(flag, flags[i + 1]);
      i++;
    }
  }
  return picked;
}

// Splits a CXXFLAGS value into words the way a POSIX shell would
// (quotes and backslashes, no variable expansion).
function splitShellWords(value) {
  const result = [];
  let current = "";
  let inWord = false;
  let quote = null;

  for (let i = 0; i < value.length; i++) {
    const char = value[i];

    if (quote === "'") {
      if (char === "'") {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (quote === "\"") {
      if (char === "\"") {
        quote = null;
      } else if (char === "\\" && i + 1 < value.length && "\"\\$`".includes(value[i + 1])) {
        current += value[++i];
      } else {
        current += char;
      }
      continue;
    }

    if (char === "\\") {
      if (i + 1 < value.length) {
        current += value[++i];
      } else {
        current += char;
      }
      inWord = true;
      continue;
    }

    if (char === "'" || char === "\"") {
      quote = char;
      inWord = true;
      continue;
    }

    if (/\s/.test(char)) {
      if (inWord) {
        result.push(current);
        current = "";
        inWord = false;
      }
      continue;
    }

    current += char;
    inWord = true;
  }

  if (quote) {
    throw new Error("Unterminated quote in CXXFLAGS");
  }

  if (inWord) {
    result.push(current);
  }

  return result;
}

// Quotes a value for a POSIX shell (bash, zsh, sh; fish accepts it too).
function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function buildRunCommand(binaryPath, inputPath) {
  if (!inputPath) {
    return shellQuote(binaryPath);
  }
  return `${shellQuote(binaryPath)} < ${shellQuote(inputPath)}`;
}

// Arguments for cmd.exe that run the binary, with stdin from a file if
// given. /k keeps cmd open afterwards, so the output stays in the terminal,
// as with the shell on Linux. Windows paths cannot contain double quotes, so
// quoting each path is enough; with /s, cmd strips only the outermost pair of
// quotes around the command.
function buildWindowsRunArgs(binaryPath, inputPath) {
  const command = inputPath ? `"${binaryPath}" < "${inputPath}"` : `"${binaryPath}"`;
  return `/d /s /k "${command}"`;
}

function isCppFile(fileName) {
  return CPP_EXTENSIONS.includes(extname(fileName).toLowerCase());
}

module.exports = {
  CPP_EXTENSIONS,
  buildRunCommand,
  buildWindowsRunArgs,
  defaultCxxFlags,
  isCppFile,
  pickDebugCxxFlags,
  shellQuote,
  splitShellWords
};
