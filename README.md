# Become It

Jason's life game, as an installable offline phone app.

- `app/become-it.html` is the app itself. To update the app, replace this file and push to `main`.
- On every push to `main`, GitHub builds it (`scripts/build.mjs`) and publishes it to GitHub Pages.
- The build adds the home-screen icon, the app manifest, bundled fonts and an offline worker (`sw.js`)
  that saves everything on the phone. A new version reaches the phone the next time the app is opened online.
