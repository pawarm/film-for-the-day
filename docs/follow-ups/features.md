# Features

[All follow-ups](../review-follow-ups.md)

## Show where the daily pick came from

Extend the main card’s existing “From” line with labels such as “From your list,” “From IMDb Top 250,” or “From a TMDB top-rated list.” Use chart labels only when the collection records support them. Use the built-in collection label for other curated picks. [Daily card](../../src/components/TitleCard.tsx) · [Ranking sources](../collection.md#local-ranking-snapshots)

## Import a watchlist from a public link

Let someone paste a public watchlist URL in Library and build a personal list from it. Evaluate Radarr’s API or a comparable service for supported links and whether the app can fetch them. Reuse the import flow to match titles and report any omissions. [List import](../../src/components/ListsPanel.tsx)
