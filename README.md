# Film for the Day

One film a day, picked for its connection to the date: a premiere anniversary, the birthday or death of someone who made it, a date in its story, or a holiday it fits. It works with the built-in Film for the Day collection or with your own IMDb or Letterboxd list.

The app runs entirely in the browser as a static Vite + React + TypeScript app, hosted for free on GitHub Pages. Your list and viewing history stay in your browser.

- **Production:** [Film for the Day](https://pawarm.github.io/film-for-the-day/)
- **Development preview:** [Film for the Day Dev](https://pawarm.github.io/film-for-the-day/development/)

## Quick start

```bash
npm install
npm run dev      # start the local dev server
npm test         # run the unit tests
npm run build    # build the static site into dist/
```

Run `npx playwright install chromium` once, then `npm run test:e2e` for the browser tests. The full list of commands is in [Development](docs/development.md).

## Deploying to GitHub Pages

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repository, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Keep `main` authorized to deploy to the `github-pages` environment. Include the preview build script on `development` to enable that branch's preview.

Production is at [Film for the Day](https://pawarm.github.io/film-for-the-day/). Push to `development` and wait for CI and the Pages deployment, then open [Film for the Day Dev](https://pawarm.github.io/film-for-the-day/development/). Use your browser's install or Add to Home Screen command from that address to install the second app. The development app stores its own film list and preferences.

CI saves the production build on pushes to `main` and the PWA preview on pushes to `development`. After either push passes CI, Pages publishes the latest successful push builds from both branches together. Manual deployments from `main` use the same builds. If an artifact has expired, Pages rebuilds that revision without repeating the tests. The first deployment requires a successful CI push to `main`.

## More

- [Using the app](docs/using.md): the daily ticket, the card, the Library and importing your own list.
- [The collection and its dates](docs/collection.md): where dates come from, how the yearly schedule picks films, and how to curate the collection.
- [Development](docs/development.md): every command, the tests and the directory layout.
