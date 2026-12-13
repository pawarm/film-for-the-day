# Using the app

[Back to the README](../README.md)

The app starts with the Film for the Day collection. It includes feature films released at least a year ago, chosen from IMDb, Letterboxd, and Filmweb rankings and for their fit with particular dates. Films sourced only from Filmweb appear for Polish homes. Your own list takes priority. On days without a match from it, the collection supplies a recommendation. Turn off **Include the Film for the Day collection** under **Your list → Recommendations** to get recommendations only from your list. Your list stays in your browser's IndexedDB.

## The daily film

The app suggests a home country from your browser language and time zone. You can change it in **Settings**. Until you choose one, the sealed ticket on your first day says what the app does and names the suggested country, with a **Change** link to Settings. Open **Library → Add yours** to use your own film list.

On the first visit each local day, **Read the clue** shows why the film was picked, with its year and director, but not its title. A reason that would name the film is replaced by a general one. Select **Reveal the film** to open it, or use **Just show me** from the sealed ticket. The browser keeps the revealed film for the rest of the local day. Later visits, archive dates and links to specific films open the full card directly. Each card shows one film and its reason. Use the arrow keys, the arrows, or a swipe to change the day. Away from today, a strip of nearby days appears at the top. A dot marks days that have a film. Click the date to jump to today or browse up to a year back, starting no earlier than January 1, 2026.

The card shows one film, up to three reasons for the pick, and a short premise when available. **Watched** records the film in **Library → Watched**. On today’s card it also closes the day, and Undo reopens it. **Hide** saves the film in **Library → Hidden** and shows another pick if one is available. You can unhide a film from that list. Watched and hidden films are excluded from later recommendations in this browser.

With a personal list active, the card says **From your list** or **From the Film for the Day collection**. The card links to IMDb, Letterboxd and, when available, TMDB and Filmweb (for a Polish home). A number next to a service logo shows the film’s position in that service’s chart, wherever the recommendation came from. When ranking data is available, hover over, focus, or tap the number to see the chart and snapshot date. The logo opens the film page.

The card shows service links and a sharing action, with Copy film link on browsers without native sharing. When a personal list has no match and fallback is off, the card can take you to an earlier pick without revealing its title.

Sort the films by list order or A–Z. Searches show a result count and matching credits. Film rows keep recommendation dates private. Select the film title on a revealed card to open the same credits and links. The films list opens a film's credits and links to IMDb, Letterboxd, TMDB, Filmweb (for a Polish home) and Wikipedia.

**Copy film link** shares a revealed film and its original date, even after that date leaves the archive. **Copy ticket link** shares a sealed ticket that can be opened while the date is in the archive.

**Settings** holds your home country and appearance choices. **Reset title reveal** seals today’s ticket again while keeping your watch history. The countdown to the next ticket sits between the day arrows.

**Settings → About** explains how AI was used and where film data comes from.

## Your list

A browser holds one list. Open **Library** and choose **Add yours**. If you already have a list, open **Your list → Replace list…**. You can drop a file or paste text in any of these formats.

1. **IMDb CSV export** (`watchlist`, `list`, or `ratings` — columns include `Const`, `Title`, `Year`, `Title Type`, `Release Date`).
2. **Letterboxd CSV export** (`watchlist.csv` or `films.csv` — columns `Name`, `Year`). Missing IMDb `tt…` IDs are resolved automatically via Wikidata SPARQL.
3. **Plain text list of `tt…` IDs or IMDb URLs**.
4. **A Film for the Day backup** (instant restore with zero network calls). Download one file with your personal list, watched films, watched days, and hidden films from **Your list**. For the built-in collection, download from **Watched** whenever you have viewing history or hidden films. You can also download from **Hidden** when it contains films. Restoring adds viewing history and hidden films, keeps existing saved feedback for a film, and keeps newer screenings. Older `dates.json` backups still restore the list.

Building a new list replaces the one you have. TV series are left out, and anything that couldn't be read or matched is named after the build. **Rebuild** fetches every fact again from Wikidata; **Remove** deletes it from the browser and brings the collection back.

The collection's premises are in `data/overrides/film_premises.json`, keyed by IMDb ID. A personal CSV can include a `Plot` or `Synopsis` column for films outside the collection.
