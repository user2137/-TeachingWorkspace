import fs from 'fs/promises';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), '.local-data');

async function readCollection<T>(collectionName: string): Promise<Record<string, T>> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const filePath = path.join(DATA_DIR, `${collectionName}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as Record<string, T>;
  } catch {
    return {};
  }
}

async function writeCollection<T>(
  collectionName: string,
  data: Record<string, T>
): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const filePath = path.join(DATA_DIR, `${collectionName}.json`);
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export async function localList<T>(collectionName: string): Promise<T[]> {
  const map = await readCollection<T>(collectionName);
  return Object.values(map);
}

export async function localGet<T>(
  collectionName: string,
  id: string
): Promise<T | null> {
  const map = await readCollection<T>(collectionName);
  return map[id] ?? null;
}

export async function localSet<T>(
  collectionName: string,
  id: string,
  value: T
): Promise<void> {
  const map = await readCollection<T>(collectionName);
  map[id] = value;
  await writeCollection(collectionName, map);
}

export async function localDelete(
  collectionName: string,
  id: string
): Promise<void> {
  const map = await readCollection<unknown>(collectionName);
  delete map[id];
  await writeCollection(collectionName, map);
}
