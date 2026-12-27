# Firebase setup (once)

1. console.firebase.google.com: create a project, without Google Analytics. Stay on the free Spark plan.
2. Authentication > Sign-in method: switch on Email/Password.
3. Authentication > Settings > Authorized domains: add `erdelyidani.github.io`.
4. Firestore Database: create it in production mode, in a European location (it cannot be changed later).
5. Firestore > Rules: replace everything with `firebase/firestore.rules`, then Publish.
6. Firestore > Data: collection `invites`, one document per person. The document id is the email address in lower case; it needs no fields.
7. Project settings > Your apps > Web: register the app and copy its config into `src/fbconfig.js`. These values are public by design.

The old Supabase data is copied by the app itself: after the first sign-in it asks for the old password.
Do not merge the `firebase` branch into `main` while `src/fbconfig.js` is empty.
