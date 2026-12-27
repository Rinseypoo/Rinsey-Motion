# Rinse Motion: Stage 1

A mobile video editor built with React Native (Expo SDK 58) and TypeScript.

## Get an APK without a computer

1. Put these files in a GitHub repository (keep the folder structure, including `.github`).
2. Open the repository's **Actions** tab. The "Android APK" run starts on each push.
3. When the APK steps finish, open **Releases** on your phone and download `rinse-motion.apk`.
4. Allow your browser to install apps when Android asks.

The test build is signed with the template's debug key. It is not for the Play Store.

## With a computer

    npm run setup
    npm test
    npm run typecheck
    npm run android     # needs Android Studio
    npm run ios         # needs a Mac with Xcode

## Stage 1 device checklist

- [ ] Create a project, import a video and an image
- [ ] Split, trim (handles and buttons), duplicate, move, delete, undo, redo
- [ ] Play across several clips
- [ ] Force-close the app, reopen: clips, playhead and zoom are unchanged
- [ ] Rename, duplicate and delete a project
- [ ] Import a large video (1 GB or more)

See `docs/ARCHITECTURE.md` for what is not built yet.
