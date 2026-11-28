/**
 * The films in the bundled sample list, in list order. build-sample.ts builds
 * lists/sample from them, refresh-sample-cache.ts fetches their facts, and
 * suggest-sample.ts proposes more. Add a film here, then run
 * npm run refresh:sample and npm run build:sample.
 */
export const SAMPLE: Array<{
  id: string;
  title: string;
  year: number;
  type?: string;
  letterboxd?: string;
}> = [
  { id: 'tt0133093', title: 'The Matrix', year: 1999, letterboxd: 'the-matrix' },
  { id: 'tt0034583', title: 'Casablanca', year: 1942, letterboxd: 'casablanca' },
  { id: 'tt6751668', title: 'Parasite', year: 2019, letterboxd: 'parasite-2019' },
  { id: 'tt0211915', title: 'Amélie', year: 2001, letterboxd: 'amelie' },
  { id: 'tt0245429', title: 'Spirited Away', year: 2001, letterboxd: 'spirited-away' },
  { id: 'tt0038650', title: "It's a Wonderful Life", year: 1946, letterboxd: 'its-a-wonderful-life' },
  { id: 'tt0319343', title: 'Elf', year: 2003, letterboxd: 'elf' },
  { id: 'tt0170016', title: 'How the Grinch Stole Christmas', year: 2000, letterboxd: 'how-the-grinch-stole-christmas' },
  { id: 'tt1877830', title: 'The Batman', year: 2022, letterboxd: 'the-batman' },
  { id: 'tt0073629', title: 'The Rocky Horror Picture Show', year: 1975, letterboxd: 'the-rocky-horror-picture-show' },
  { id: 'tt1142977', title: 'Frankenweenie', year: 2012, letterboxd: 'frankenweenie' },
  { id: 'tt0074958', title: 'Network', year: 1976, letterboxd: 'network' },
  { id: 'tt0075148', title: 'Rocky', year: 1976, letterboxd: 'rocky' },
  { id: 'tt1392214', title: 'Prisoners', year: 2013, letterboxd: 'prisoners-2013' },
  { id: 'tt8772262', title: 'Midsommar', year: 2019, letterboxd: 'midsommar' },
  { id: 'tt0138704', title: 'Pi', year: 1998, letterboxd: 'pi' },
  { id: 'tt18412256', title: 'Alien: Romulus', year: 2024, letterboxd: 'alien-romulus' },
  { id: 'tt23289160', title: 'Godzilla Minus One', year: 2023, letterboxd: 'godzilla-minus-one' },
  { id: 'tt0120338', title: 'Titanic', year: 1997, letterboxd: 'titanic-1997' },
  { id: 'tt0120815', title: 'Saving Private Ryan', year: 1998, letterboxd: 'saving-private-ryan' },
  { id: 'tt5013056', title: 'Dunkirk', year: 2017, letterboxd: 'dunkirk-2017' },
  { id: 'tt0112471', title: 'Before Sunrise', year: 1995, letterboxd: 'before-sunrise' },
  { id: 'tt8579674', title: '1917', year: 2019, letterboxd: '1917' },
  { id: 'tt0081505', title: 'The Shining', year: 1980, letterboxd: 'the-shining' },
  { id: 'tt0071562', title: 'The Godfather Part II', year: 1974, letterboxd: 'the-godfather-part-ii' },
  { id: 'tt4686844', title: 'The Death of Stalin', year: 2017, letterboxd: 'the-death-of-stalin' },
  // Added from npm run suggest:sample: themed days first, then the most empty days filled.
  { id: 'tt1598822', title: "New Year's Eve", year: 2011, letterboxd: 'new-years-eve' },
  { id: 'tt0107048', title: "Groundhog Day", year: 1993, letterboxd: 'groundhog-day' },
  { id: 'tt0817230', title: "Valentine's Day", year: 2010, letterboxd: 'valentines-day' },
  { id: 'tt0076759', title: "Star Wars: Episode IV – A New Hope", year: 1977, letterboxd: 'star-wars' },
  { id: 'tt0180073', title: "Quills", year: 2000, letterboxd: 'quills' },
  { id: 'tt0080761', title: "Friday the 13th", year: 1980, letterboxd: 'friday-the-13th' },
  { id: 'tt0088763', title: "Back to the Future", year: 1985, letterboxd: 'back-to-the-future' },
  { id: 'tt0070016', title: "Charlotte's Web", year: 1973, letterboxd: 'charlottes-web' },
  { id: 'tt0053291', title: "Some Like It Hot", year: 1959, letterboxd: 'some-like-it-hot' },
  { id: 'tt0032910', title: "Pinocchio", year: 1940, letterboxd: 'pinocchio' },
  { id: 'tt0120762', title: "Mulan", year: 1998, letterboxd: 'mulan' },
  { id: 'tt0042332', title: "Cinderella", year: 1950, letterboxd: 'cinderella' },
  { id: 'tt0061852', title: "The Jungle Book", year: 1967, letterboxd: 'the-jungle-book' },
  { id: 'tt0120363', title: "Toy Story 2", year: 1999, letterboxd: 'toy-story-2' },
  { id: 'tt0033467', title: "Citizen Kane", year: 1941, letterboxd: 'citizen-kane' },
  { id: 'tt0317705', title: "The Incredibles", year: 2004, letterboxd: 'the-incredibles' },
  { id: 'tt0043274', title: "Alice in Wonderland", year: 1951, letterboxd: 'alice-in-wonderland-1951' },
  { id: 'tt0050212', title: "The Bridge on the River Kwai", year: 1957, letterboxd: 'the-bridge-on-the-river-kwai' },
  // Added for themed days with no film of their own, each with a line in data/overrides/story_dates.json.
  { id: 'tt0117991', title: 'Twelfth Night', year: 1996 },
  { id: 'tt1837562', title: 'A Royal Night Out', year: 2015 },
  { id: 'tt0062414', title: 'Ulysses', year: 1967 },
  { id: 'tt1783244', title: 'Battle of Warsaw 1920', year: 2011 },
  { id: 'tt2380307', title: 'Coco', year: 2017 },
  { id: 'tt0094737', title: 'Big', year: 1988 },
  { id: 'tt0112573', title: 'Braveheart', year: 1995 },
  { id: 'tt0040308', title: 'Easter Parade', year: 1948 },
];
