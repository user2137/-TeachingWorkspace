import { getVfs } from '../vfs/virtualFs';
import { runPython } from '../execution/pyodideRunner';

export interface TerminalResult {
  output: string;
  error?: string;
  clear?: boolean;
}

export async function executeCommand(
  input: string,
  onOutput?: (text: string) => void
): Promise<TerminalResult> {
  const trimmed = input.trim();
  if (!trimmed) return { output: '' };

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);

  const vfs = getVfs();

  switch (cmd) {
    case 'help':
      return {
        output: `Available commands:
  help          Show this help message
  clear         Clear the terminal
  echo <text>   Print text to terminal
  pwd           Print working directory
  ls [path]     List directory contents
  mkdir <dir>   Create a directory
  touch <file>  Create an empty file
  cat <file>    Display file contents
  rm <path>     Remove a file or directory
  cd <dir>      Change directory
  date          Show current date/time
  whoami        Show current user
  python <code> Run Python code (via Pyodide)
  python -c "code"  Run inline Python
  reset         Reset virtual filesystem

Note: This is a simulated browser terminal, not a real Linux shell.
Commands like npm, apt, docker, git, etc. are not available.
`,
      };

    case 'clear':
      return { output: '', clear: true };

    case 'echo':
      return { output: args.join(' ') + '\n' };

    case 'pwd':
      return { output: vfs.getCwd() + '\n' };

    case 'ls': {
      const path = args[0] || vfs.getCwd();
      const items = vfs.listDetailed(path);
      if (items.length === 0) {
        return { output: '(empty directory)\n' };
      }
      const lines = items.map((item) =>
        item.type === 'directory' ? `📁 ${item.name}/` : `📄 ${item.name}`
      );
      return { output: lines.join('\n') + '\n' };
    }

    case 'mkdir': {
      if (!args[0]) return { output: '', error: 'mkdir: missing operand\n' };
      const ok = vfs.mkdir(args[0]);
      if (!ok) return { output: '', error: `mkdir: cannot create directory '${args[0]}': File exists or invalid path\n` };
      return { output: '' };
    }

    case 'touch': {
      if (!args[0]) return { output: '', error: 'touch: missing file operand\n' };
      const ok = vfs.touch(args[0]);
      if (!ok) return { output: '', error: `touch: cannot create file '${args[0]}'\n` };
      return { output: '' };
    }

    case 'cat': {
      if (!args[0]) return { output: '', error: 'cat: missing file operand\n' };
      const content = vfs.readFile(args[0]);
      if (content === null) return { output: '', error: `cat: ${args[0]}: No such file or directory\n` };
      return { output: content + (content.endsWith('\n') ? '' : '\n') };
    }

    case 'rm': {
      if (!args[0]) return { output: '', error: 'rm: missing operand\n' };
      const ok = vfs.delete(args[0]);
      if (!ok) return { output: '', error: `rm: cannot remove '${args[0]}': No such file or directory\n` };
      return { output: '' };
    }

    case 'cd': {
      const target = args[0] || '/';
      const ok = vfs.setCwd(target);
      if (!ok) return { output: '', error: `cd: ${target}: No such directory\n` };
      return { output: '' };
    }

    case 'date':
      return { output: new Date().toString() + '\n' };

    case 'whoami':
      return { output: 'teacher\n' };

    case 'python': {
      // Support: python -c "code" or python filename.py
      if (args[0] === '-c') {
        const code = args.slice(1).join(' ');
        if (!code) return { output: '', error: 'python: -c requires code argument\n' };
        const result = await runPython(code);
        let output = '';
        if (result.stdout) output += result.stdout;
        if (result.stderr) output += result.stderr;
        if (result.error) output += result.error + '\n';
        if (result.result) output += result.result + '\n';
        return { output: output || '(no output)\n' };
      }
      if (args[0]) {
        const content = vfs.readFile(args[0]);
        if (content === null) return { output: '', error: `python: ${args[0]}: No such file\n` };
        const result = await runPython(content);
        let output = '';
        if (result.stdout) output += result.stdout;
        if (result.stderr) output += result.stderr;
        if (result.error) output += result.error + '\n';
        if (result.result) output += result.result + '\n';
        return { output: output || '(no output)\n' };
      }
      return { output: '', error: 'python: missing file or -c argument\n' };
    }

    case 'reset':
      vfs.clear();
      return { output: 'Virtual filesystem reset.\n' };

    default:
      return { output: '', error: `${cmd}: command not found. Type 'help' for available commands.\n` };
  }
}
