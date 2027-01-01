// db must be a server-side Firebase Admin Firestore instance.
// Invoke only inside authenticated, rate-limited service handlers.
export function runAtomic(db, operation) {
  return db.runTransaction((transaction) =>
    operation({
      get: async (path) => (await transaction.get(db.doc(path))).data(),
      set: (path, data) => transaction.set(db.doc(path), data),
      create: (path, data) => transaction.create(db.doc(path), data),
      delete: (path) => transaction.delete(db.doc(path)),
    }),
  );
}
