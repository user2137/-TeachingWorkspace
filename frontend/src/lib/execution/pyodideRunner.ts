// Pyodide runner — executes Python in the browser via WebAssembly
// Lazy-loaded on first use to avoid loading ~10MB on page load

let pyodideInstance: any = null;
let loadingPromise: Promise<any> | null = null;

export interface PyodideResult {
  stdout: string;
  stderr: string;
  result: string | null;
  error: string | null;
  executionTimeMs: number;
}

export async function loadPyodideRuntime(): Promise<any> {
  if (pyodideInstance) return pyodideInstance;

  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    // Load Pyodide from CDN
    if (!(window as any).loadPyodide) {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
      script.async = true;
      document.head.appendChild(script);

      await new Promise<void>((resolve, reject) => {
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Pyodide script'));
      });
    }

    const loadPyodide = (window as any).loadPyodide;
    if (!loadPyodide) {
      throw new Error('Pyodide loader not available');
    }

    const pyodide = await loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
    });

    // Preload common packages
    try {
      await pyodide.loadPackage(['numpy', 'pandas', 'matplotlib', 'sympy', 'scipy']);
    } catch (e) {
      console.warn('Some Pyodide packages failed to load:', e);
      // Try loading individually
      for (const pkg of ['numpy', 'pandas', 'matplotlib', 'sympy', 'scipy']) {
        try {
          await pyodide.loadPackage(pkg);
        } catch {
          console.warn(`Package ${pkg} not available`);
        }
      }
    }

    pyodideInstance = pyodide;
    return pyodide;
  })();

  try {
    const instance = await loadingPromise;
    return instance;
  } catch (err) {
    loadingPromise = null;
    throw err;
  }
}

export async function runPython(code: string): Promise<PyodideResult> {
  const start = Date.now();

  try {
    const pyodide = await loadPyodideRuntime();

    // Capture stdout/stderr
    let stdout = '';
    let stderr = '';

    pyodide.setStdout({
      batched: (text: string) => {
        stdout += text;
      },
    });

    pyodide.setStderr({
      batched: (text: string) => {
        stderr += text;
      },
    });

    let result: any = null;
    let error: string | null = null;

    try {
      result = await pyodide.runPythonAsync(code);
    } catch (e: any) {
      error = e.message || String(e);
      // Extract Python traceback if available
      if (e.toString) {
        const errStr = e.toString();
        if (errStr.includes('Traceback')) {
          error = errStr;
        }
      }
    }

    // Ensure stdout ends with newline if it has content
    if (stdout && !stdout.endsWith('\n')) {
      stdout += '\n';
    }
    if (stderr && !stderr.endsWith('\n')) {
      stderr += '\n';
    }

    return {
      stdout,
      stderr,
      result: result !== null && result !== undefined ? String(result) : null,
      error,
      executionTimeMs: Date.now() - start,
    };
  } catch (err: any) {
    return {
      stdout: '',
      stderr: '',
      result: null,
      error: err.message || 'Failed to load Python runtime',
      executionTimeMs: Date.now() - start,
    };
  }
}

export function isPyodideLoaded(): boolean {
  return pyodideInstance !== null;
}

export function resetPyodideRuntime(): void {
  pyodideInstance = null;
  loadingPromise = null;
}
