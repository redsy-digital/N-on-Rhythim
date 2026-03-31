import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, query, orderBy, limit, onSnapshot, updateDoc, arrayUnion, serverTimestamp, where, addDoc, deleteDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const signIn = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    await setDoc(doc(db, 'users', user.uid), {
      uid: user.uid,
      displayName: user.displayName,
      lastPlayed: new Date().toISOString()
    }, { merge: true });
    return user;
  } catch (error) {
    console.error('Sign in error:', error);
    throw error;
  }
};

export const updateHighScore = async (uid: string, score: number, displayName: string) => {
  try {
    const userRef = doc(db, 'users', uid);
    const userDoc = await getDoc(userRef);
    const currentHighScore = userDoc.exists() ? (userDoc.data()?.highScore || 0) : 0;

    if (score > currentHighScore) {
      await updateDoc(userRef, { highScore: score });
      await addDoc(collection(db, 'leaderboard'), {
        uid,
        displayName,
        score,
        timestamp: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
};

export const createMatch = async (uid: string, displayName: string, musicPrompt: string) => {
  try {
    const matchRef = await addDoc(collection(db, 'matches'), {
      status: 'waiting',
      musicPrompt,
      createdAt: serverTimestamp(),
      players: {
        [uid]: {
          displayName,
          score: 0,
          status: 'ready'
        }
      }
    });
    return matchRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'matches');
  }
};

export const joinMatch = async (matchId: string, uid: string, displayName: string) => {
  try {
    const matchRef = doc(db, 'matches', matchId);
    await updateDoc(matchRef, {
      [`players.${uid}`]: {
        displayName,
        score: 0,
        status: 'ready'
      },
      status: 'playing'
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${matchId}`);
  }
};

export const updateMatchScore = async (matchId: string, uid: string, score: number) => {
  try {
    const matchRef = doc(db, 'matches', matchId);
    await updateDoc(matchRef, {
      [`players.${uid}.score`]: score
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${matchId}`);
  }
};

export const getLeaderboard = (callback: (entries: any[]) => void) => {
  const q = query(collection(db, 'leaderboard'), orderBy('score', 'desc'), limit(10));
  return onSnapshot(q, (snapshot) => {
    const entries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    callback(entries);
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'leaderboard');
  });
};
