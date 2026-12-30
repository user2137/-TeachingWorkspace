import { getDatabase, ref, set, get, push, onValue, off, remove } from 'firebase/database';
import { firebaseApp } from './firebase';

export function getRtdb() {
  if (!firebaseApp) return null;
  return getDatabase(firebaseApp);
}

export { ref, set, get, push, onValue, off, remove };
