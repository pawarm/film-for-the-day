# List quality

[All follow-ups](../review-follow-ups.md)

## Audit weak daily picks

Review days where a US release drives a recommendation outside the US, and days where a hand-written thematic reason wins on a loose connection. Start with the review’s example of _Z_ in Poland and check whether the date gives viewers a clear reason to watch that particular film. [Regional release rules](../../src/engine/region.ts) · [Story-date overrides](../../data/overrides/story_dates.json)

Run `npm run report:schedule -- 2027` before and after any change. Compare the picks that change and the number of days with strong reasons for each Home country setting. Track the first reason shown on each card to spot stretches of repetitive birthday or release wording. When filling weak dates, look for a scene, character, or setting that gives the film a specific connection. Use the affected dates to decide whether individual overrides or a scoring change make sense. [Schedule report](../../scripts/schedule-report.ts) · [Card facts](../../src/cardContent.ts)

## Verify release dates for different cuts and screenings

The collection lists 23 May 2004 at Cannes as the world premiere of _Kill Bill: The Whole Bloody Affair_. Check which cut was screened and which cut the collection’s year and runtime describe. Use festival records and contemporary reporting to distinguish that screening from later screenings and wider releases. [Curated film list](../../scripts/collection-films.ts) · [Built collection](../../lists/collection/dates.json)

Extend the audit to films with separate festival premieres, limited runs, or nationwide openings. Look for films with only a festival date or with a listed year earlier than all their recorded release dates. Record the sources and correct the curated metadata or release override if the evidence calls for it. Rebuild the collection and verify that the daily card describes the right event. Use the existing _Network_ override as a model. [Release overrides](../../data/overrides/releases.json) · [Collection build instructions](../collection.md#curating-the-collection)

## Fill verified collection metadata gaps

The 511-film build has five films with no cast entries, six with no writers, 34 with no composers, and one with no genre. Start with cast and genre because they can affect anniversary picks and themed matches. Writer and composer credits mainly add detail to the film sheet. [Built collection](../../lists/collection/dates.json) · [Date eligibility](../../src/engine/judgment.ts) · [Themed matching](../../src/engine/themed.ts)

Verify missing entries against reliable credits during routine collection refreshes. An empty field can be accurate, especially for films that use existing music. Use verified Wikidata updates or document a local override where needed. Rebuild and check the affected film details and any recommendations that changed. [Collection workflow](../collection.md#curating-the-collection)
