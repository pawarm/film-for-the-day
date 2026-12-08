export const revealText = {
  admitted: 'Admitted',
  whyToday: 'Why today?',
  whyThisDate: 'Why this date?',
  readClue: 'Read the clue',
  revealFilm: 'Reveal the film',
  skip: 'Just show me',
  nextTicket: 'Next ticket in',
};

/** The first-day line under the sealed ticket's date. */
export const welcomeText = {
  intro: 'One film a day, picked for its connection to this date.',
  home: (country: string) => `Home country: ${country}`,
  changeHome: 'Change',
  changeHomeLabel: 'Change home country',
};

export const filmDetailText = {
  trailer: 'Trailer',
} as const;

export const shareText = {
  appTitle: 'Film for the Day',
  copyTicket: 'Copy ticket link',
  shareTicket: 'Share ticket',
  copyFilm: 'Copy film link',
  shareFilm: 'Share film',
  copyDate: 'Copy link',
  shareDate: 'Share',
  dateLink: 'Date link',
  copied: 'Copied',
  copyFailed: "Couldn't copy",
  ticketLink: 'Ticket link',
  filmLink: 'Film link',
  tonight: (title: string) => `Tonight we’re watching ${title}.`,
  onDate: (date: string, title: string) => `${title} · ${date}`,
  sharedFilm: 'A film shared with you.',
  sharedFilmTitle: 'Shared film',
  goToTonight: 'Go to Tonight',
};
