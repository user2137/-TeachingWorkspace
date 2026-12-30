export interface PreviewResult {
  html: string;
  consoleOutput: string[];
  errors: string[];
}

export function buildPreviewHtml(html: string, css: string, js: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>${css}</style>
</head>
<body>
  ${html}
  <script>
    (function() {
      const origLog = console.log;
      const origWarn = console.warn;
      const origError = console.error;
      const origInfo = console.info;

      function send(type, args) {
        try {
          window.parent.postMessage({
            type: 'preview-console',
            level: type,
            message: args.map(function(a) {
              if (a === null) return 'null';
              if (a === undefined) return 'undefined';
              if (typeof a === 'object') {
                try { return JSON.stringify(a); } catch { return String(a); }
              }
              return String(a);
            }).join(' ')
          }, '*');
        } catch(e) {}
      }

      console.log = function() { send('log', Array.from(arguments)); origLog.apply(console, arguments); };
      console.warn = function() { send('warn', Array.from(arguments)); origWarn.apply(console, arguments); };
      console.error = function() { send('error', Array.from(arguments)); origError.apply(console, arguments); };
      console.info = function() { send('info', Array.from(arguments)); origInfo.apply(console, arguments); };

      window.onerror = function(msg, url, line, col, error) {
        send('error', [msg + ' (line ' + line + ':' + col + ')']);
        return false;
      };

      window.onunhandledrejection = function(event) {
        send('error', ['Unhandled Promise rejection: ' + (event.reason ? (event.reason.message || event.reason) : 'Unknown')]);
      };
    })();
  </script>
  <script>
    try {
      ${js}
    } catch(e) {
      console.error(e.message || String(e));
    }
  </script>
</body>
</html>`;
}

export function extractFilesFromProject(
  files: { name: string; content: string; language: string }[]
): { html: string; css: string; js: string } {
  let html = '';
  let css = '';
  let js = '';

  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const lang = file.language.toLowerCase();

    if (ext === 'html' || lang === 'html') {
      html += file.content + '\n';
    } else if (ext === 'css' || lang === 'css') {
      css += file.content + '\n';
    } else if (ext === 'js' || lang === 'javascript') {
      js += file.content + '\n';
    } else if (ext === 'ts' || lang === 'typescript') {
      // TypeScript will be transpiled separately; for now, treat as JS
      js += file.content + '\n';
    }
  }

  // If no HTML file found, wrap everything in a default HTML structure
  if (!html.trim()) {
    html = '<div id="app"></div>';
  }

  return { html, css, js };
}
