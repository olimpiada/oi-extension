const { execFile } = require("child_process");
const { basename, dirname, extname, join } = require("path");
const { window, commands, debug, workspace, ProgressLocation, Uri, l10n } = require("vscode");
const {
  buildRunCommand,
  buildWindowsRunArgs,
  defaultCxxFlags,
  isCppFile,
  pickDebugCxxFlags,
  splitShellWords
} = require("./lib/flags");

let outputChannel;

// One run terminal per source file. A new run of the same file closes the
// previous terminal (and the program, if it is still running), so terminals
// do not pile up and the binary is not in use when it is rebuilt.
const runTerminals = new Map();

// Set while a compilation is running, so that pressing F5 twice does not
// start two compilers writing the same binary.
let compiling = false;

function activate(context) {
  outputChannel = window.createOutputChannel(l10n.t("OI Extension"));

  context.subscriptions.push(
    outputChannel,
    commands.registerCommand("oiExtension.buildActiveCppFile", (uri) => buildCppFile(uri)),
    commands.registerCommand("oiExtension.runActiveCppFile", (uri) => runCppFile(uri, false)),
    commands.registerCommand("oiExtension.runActiveCppFileChooseInput", (uri) => runCppFile(uri, true)),
    commands.registerCommand("oiExtension.debugActiveCppFile", (uri) => debugCppFile(uri)),
    window.onDidCloseTerminal((terminal) => {
      for (const [key, value] of runTerminals) {
        if (value === terminal) {
          runTerminals.delete(key);
        }
      }
    })
  );
}

async function buildCppFile(uri) {
  const target = await prepareCppFile(uri, {
    noFile: l10n.t("There is no active C++ file to build."),
    notCpp: l10n.t("Build works only for C++ files (`.cpp`, `.cc`, `.cxx`).")
  });
  if (!target) {
    return;
  }

  const binaryPath = await compileCppDocument(target, getCxxFlags(), "build");
  if (binaryPath) {
    window.showInformationMessage(l10n.t("Compiled to {0}", binaryPath));
  }
}

async function runCppFile(uri, chooseInput) {
  const target = await prepareCppFile(uri, {
    noFile: l10n.t("There is no active C++ file to run."),
    notCpp: l10n.t("Run works only for C++ files (`.cpp`, `.cc`, `.cxx`).")
  });
  if (!target) {
    return;
  }

  // Ask for the input file first, so cancelling the dialog does not cost
  // a compilation.
  let inputPath;
  if (chooseInput) {
    const selected = await window.showOpenDialog({
      canSelectFiles: true,
      canSelectFolders: false,
      canSelectMany: false,
      defaultUri: Uri.file(dirname(target.document.fileName)),
      openLabel: l10n.t("Use as stdin")
    });
    if (!selected || selected.length === 0) {
      return;
    }
    inputPath = selected[0].fsPath;
  }

  const binaryPath = await compileCppDocument(target, getCxxFlags(), "run");
  if (!binaryPath) {
    return;
  }

  const sourcePath = target.document.uri.fsPath;
  const previous = runTerminals.get(sourcePath);
  if (previous) {
    previous.dispose();
  }

  const name = l10n.t("Run {0}", basename(sourcePath));
  const cwd = dirname(sourcePath);
  let terminal;
  if (process.platform === "win32") {
    // The default shell on Windows may be PowerShell, cmd or Git Bash, and
    // each needs a different command, so run the program through cmd.exe
    // given as the terminal's shell, whatever the default is.
    terminal = window.createTerminal({
      name,
      cwd,
      shellPath: process.env.ComSpec || "cmd.exe",
      shellArgs: buildWindowsRunArgs(binaryPath, inputPath)
    });
  } else {
    terminal = window.createTerminal({ name, cwd });
    terminal.sendText(buildRunCommand(binaryPath, inputPath));
  }
  runTerminals.set(sourcePath, terminal);
  terminal.show(true);
}

// Windows does not let the compiler overwrite a binary that is still
// running, so the run terminal of the file (and its program) is closed
// before compiling. On Linux and macOS the old run is kept until the new
// binary is ready.
async function closeRunTerminal(sourcePath) {
  const terminal = runTerminals.get(sourcePath);
  if (!terminal) {
    return;
  }
  runTerminals.delete(sourcePath);
  if (terminal.exitStatus !== undefined) {
    terminal.dispose();
    return;
  }

  await new Promise((resolve) => {
    const timer = setTimeout(finish, 3000);
    const subscription = window.onDidCloseTerminal((closed) => {
      if (closed === terminal) {
        finish();
      }
    });
    function finish() {
      clearTimeout(timer);
      subscription.dispose();
      resolve();
    }
    terminal.dispose();
  });
}

async function debugCppFile(uri) {
  const target = await prepareCppFile(uri, {
    noFile: l10n.t("There is no active C++ file to debug."),
    notCpp: l10n.t("Debug works only for C++ files (`.cpp`, `.cc`, `.cxx`).")
  });
  if (!target) {
    return;
  }

  // Take the language standard (and macros) from CXXFLAGS, so code that
  // compiles with Run and on the judge also compiles for debugging. Without
  // -std the compiler falls back to its own default (gnu++17 on g++ 14).
  const flags = ["-g", "-O0", ...pickDebugCxxFlags(getCxxFlags())];
  const binaryPath = await compileCppDocument(target, flags, "debug");
  if (!binaryPath) {
    return;
  }

  const sourcePath = target.document.uri.fsPath;
  try {
    const started = await debug.startDebugging(undefined, {
      name: l10n.t("Debug {0}", basename(sourcePath)),
      type: "lldb",
      request: "launch",
      program: binaryPath,
      args: [],
      cwd: dirname(sourcePath),
      stopOnEntry: false,
      terminal: "integrated"
    });

    if (!started) {
      window.showErrorMessage(
        l10n.t("Could not start the C++ debugger. Install the CodeLLDB extension.")
      );
    }
  } catch (error) {
    outputChannel.appendLine(`[lldb] ${formatError(error)}`);
    outputChannel.show(true);
    window.showErrorMessage(
      l10n.t("Starting the C++ debugger failed. Details are available in the Output panel.")
    );
  }
}

// Finds the document the command is for, saves it and finds a compiler.
// Commands from the editor title bar get the editor's URI; commands from
// a keybinding or the Command Palette use the active editor.
async function prepareCppFile(uri, messages) {
  const document = await getSavedDocument(uri, messages.noFile);
  if (!document) {
    return undefined;
  }

  if (!isCppFile(document.fileName)) {
    window.showInformationMessage(messages.notCpp);
    return undefined;
  }

  const compiler = await findFirstAvailableExecutable(["g++", "clang++"]);
  if (!compiler) {
    window.showErrorMessage(l10n.t("Could not find `g++` or `clang++` in PATH."));
    return undefined;
  }

  return { document, compiler };
}

async function getSavedDocument(uri, missingEditorMessage) {
  let document;
  if (uri instanceof Uri) {
    document =
      workspace.textDocuments.find((doc) => doc.uri.toString() === uri.toString()) ||
      (await workspace.openTextDocument(uri));
  } else if (window.activeTextEditor) {
    document = window.activeTextEditor.document;
  } else {
    window.showWarningMessage(missingEditorMessage);
    return undefined;
  }

  if (document.isUntitled) {
    window.showWarningMessage(l10n.t("Save the file before running this action."));
    return undefined;
  }

  if (document.uri.scheme !== "file") {
    window.showWarningMessage(l10n.t("This extension works only for files saved on disk."));
    return undefined;
  }

  if (document.isDirty && !(await document.save())) {
    window.showWarningMessage(l10n.t("Could not save the file before running this action."));
    return undefined;
  }

  return document;
}

async function findFirstAvailableExecutable(candidates) {
  for (const candidate of candidates) {
    try {
      await runProcess(candidate, ["--version"], { quiet: true });
      return candidate;
    } catch (error) {
      outputChannel.appendLine(`[probe] ${candidate}: ${formatError(error)}`);
    }
  }
  return undefined;
}

// Compiles the document to a binary next to the source file (a.cpp -> a).
// Returns the binary path, or undefined if compilation failed.
async function compileCppDocument({ document, compiler }, flags, purpose) {
  if (compiling) {
    window.showInformationMessage(l10n.t("A compilation is already running."));
    return undefined;
  }

  const sourcePath = document.uri.fsPath;
  const binaryPath = buildBinaryPath(sourcePath);
  const args = [...flags, sourcePath, "-o", binaryPath];

  compiling = true;
  try {
    if (process.platform === "win32") {
      await closeRunTerminal(sourcePath);
    }
    await window.withProgress(
      {
        location: ProgressLocation.Notification,
        title: l10n.t("Compiling {0}", basename(sourcePath)),
        cancellable: false
      },
      async () => {
        outputChannel.appendLine(`[compile:${purpose}] ${compiler} ${args.join(" ")}`);
        await runProcess(compiler, args, { cwd: dirname(sourcePath) });
      }
    );
    return binaryPath;
  } catch (error) {
    outputChannel.show(true);
    window.showErrorMessage(
      l10n.t("C++ compilation failed. Details are available in the Output panel.")
    );
    return undefined;
  } finally {
    compiling = false;
  }
}

function buildBinaryPath(sourcePath) {
  const suffix = process.platform === "win32" ? ".exe" : "";
  return join(dirname(sourcePath), `${basename(sourcePath, extname(sourcePath))}${suffix}`);
}

function getCxxFlags() {
  const rawValue = process.env.CXXFLAGS;
  if (rawValue && rawValue.trim()) {
    try {
      const flags = splitShellWords(rawValue);
      outputChannel.appendLine(`[cxxflags] Using CXXFLAGS=${rawValue}`);
      return flags;
    } catch (error) {
      outputChannel.appendLine(`[cxxflags] Ignoring invalid CXXFLAGS: ${formatError(error)}`);
      window.showWarningMessage(l10n.t("Could not parse `CXXFLAGS`, so they were ignored."));
    }
  }

  const flags = defaultCxxFlags();
  outputChannel.appendLine(`[cxxflags] CXXFLAGS not set, using ${flags.join(" ")}`);
  return flags;
}

function runProcess(command, args, { quiet = false, ...options }) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { ...options, maxBuffer: 10 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!quiet) {
        if (stdout) {
          outputChannel.append(stdout.toString());
        }
        if (stderr) {
          outputChannel.append(stderr.toString());
        }
      }

      if (error) {
        if (!quiet) {
          outputChannel.appendLine(`[process] ${command} failed: ${formatProcessError(error)}`);
        }
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function formatError(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function formatProcessError(error) {
  const details = [];
  if (error.code !== undefined && error.code !== null) {
    details.push(`code=${String(error.code)}`);
  }
  if (error.signal) {
    details.push(`signal=${String(error.signal)}`);
  }
  const suffix = details.length > 0 ? ` (${details.join(", ")})` : "";
  return `${formatError(error)}${suffix}`;
}

function deactivate() {}

module.exports = {
  activate,
  deactivate
};
