export interface VfsNode {
  type: 'file' | 'directory';
  name: string;
  content?: string;
  children?: Map<string, VfsNode>;
  createdAt: number;
  modifiedAt: number;
}

export class VirtualFileSystem {
  private root: VfsNode;
  private cwd: string;

  constructor() {
    this.root = {
      type: 'directory',
      name: '/',
      children: new Map(),
      createdAt: Date.now(),
      modifiedAt: Date.now(),
    };
    this.cwd = '/';
  }

  private resolve(path: string): VfsNode | null {
    const parts = path.split('/').filter(Boolean);
    let current = this.root;

    for (const part of parts) {
      if (part === '..') {
        // Go up one level - simplified, just stay at root for now
        continue;
      }
      if (part === '.') continue;
      if (!current.children) return null;
      const child = current.children.get(part);
      if (!child) return null;
      current = child;
    }
    return current;
  }

  private getParent(path: string): { parent: VfsNode; name: string } | null {
    const parts = path.split('/').filter(Boolean);
    if (parts.length === 0) return null;
    const name = parts[parts.length - 1];
    const parentPath = '/' + parts.slice(0, -1).join('/');
    const parent = this.resolve(parentPath === '/' ? '/' : parentPath);
    if (!parent || parent.type !== 'directory') return null;
    return { parent, name };
  }

  getCwd(): string {
    return this.cwd;
  }

  setCwd(path: string): boolean {
    const node = this.resolve(path.startsWith('/') ? path : this.cwd + '/' + path);
    if (node && node.type === 'directory') {
      this.cwd = path.startsWith('/') ? path : this.cwd + '/' + path;
      // Normalize
      this.cwd = this.cwd.replace(/\/+/g, '/');
      if (this.cwd !== '/') this.cwd = this.cwd.replace(/\/$/, '');
      if (!this.cwd) this.cwd = '/';
      return true;
    }
    return false;
  }

  list(path?: string): string[] {
    const target = path ? this.resolve(path.startsWith('/') ? path : this.cwd + '/' + path) : this.resolve(this.cwd);
    if (!target || target.type !== 'directory' || !target.children) return [];
    return Array.from(target.children.keys());
  }

  listDetailed(path?: string): { name: string; type: 'file' | 'directory' }[] {
    const target = path ? this.resolve(path.startsWith('/') ? path : this.cwd + '/' + path) : this.resolve(this.cwd);
    if (!target || target.type !== 'directory' || !target.children) return [];
    return Array.from(target.children.entries()).map(([name, node]) => ({
      name,
      type: node.type,
    }));
  }

  mkdir(path: string): boolean {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    const result = this.getParent(fullPath);
    if (!result) return false;
    const { parent, name } = result;
    if (parent.children?.has(name)) return false;
    if (!parent.children) parent.children = new Map();
    parent.children.set(name, {
      type: 'directory',
      name,
      children: new Map(),
      createdAt: Date.now(),
      modifiedAt: Date.now(),
    });
    return true;
  }

  touch(path: string): boolean {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    const result = this.getParent(fullPath);
    if (!result) return false;
    const { parent, name } = result;
    if (parent.children?.has(name)) return true; // Already exists
    if (!parent.children) parent.children = new Map();
    parent.children.set(name, {
      type: 'file',
      name,
      content: '',
      createdAt: Date.now(),
      modifiedAt: Date.now(),
    });
    return true;
  }

  writeFile(path: string, content: string): boolean {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    const result = this.getParent(fullPath);
    if (!result) return false;
    const { parent, name } = result;
    const existing = parent.children?.get(name);
    if (existing && existing.type === 'directory') return false;
    if (!parent.children) parent.children = new Map();
    parent.children.set(name, {
      type: 'file',
      name,
      content,
      createdAt: existing?.createdAt || Date.now(),
      modifiedAt: Date.now(),
    });
    return true;
  }

  readFile(path: string): string | null {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    const node = this.resolve(fullPath);
    if (!node || node.type !== 'file') return null;
    return node.content || '';
  }

  delete(path: string): boolean {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    const result = this.getParent(fullPath);
    if (!result) return false;
    const { parent, name } = result;
    if (!parent.children?.has(name)) return false;
    parent.children.delete(name);
    return true;
  }

  exists(path: string): boolean {
    const fullPath = path.startsWith('/') ? path : this.cwd + '/' + path;
    return this.resolve(fullPath) !== null;
  }

  isDirectory(path: string): boolean {
    const node = this.resolve(path.startsWith('/') ? path : this.cwd + '/' + path);
    return node?.type === 'directory';
  }

  isFile(path: string): boolean {
    const node = this.resolve(path.startsWith('/') ? path : this.cwd + '/' + path);
    return node?.type === 'file';
  }

  getAllFiles(): { path: string; content: string }[] {
    const files: { path: string; content: string }[] = [];

    const traverse = (node: VfsNode, prefix: string) => {
      if (node.type === 'file') {
        files.push({ path: prefix, content: node.content || '' });
      } else if (node.children) {
        for (const [name, child] of node.children) {
          traverse(child, prefix === '/' ? '/' + name : prefix + '/' + name);
        }
      }
    };

    traverse(this.root, '');
    return files;
  }

  clear(): void {
    this.root = {
      type: 'directory',
      name: '/',
      children: new Map(),
      createdAt: Date.now(),
      modifiedAt: Date.now(),
    };
    this.cwd = '/';
  }
}

// Singleton instance
let vfsInstance: VirtualFileSystem | null = null;

export function getVfs(): VirtualFileSystem {
  if (!vfsInstance) {
    vfsInstance = new VirtualFileSystem();
  }
  return vfsInstance;
}

export function resetVfs(): void {
  vfsInstance = new VirtualFileSystem();
}
