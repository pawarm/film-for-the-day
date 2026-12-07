export const welcomeText = {
  title: 'Film for the Day',
  introduction:
    'One film for tonight, picked for something that happened on this date. The film stays a secret until you open it.',
  homeCountry: 'Home country',
  countryHint:
    'Your home country helps decide which premiere dates count. You can change it later.',
  start: 'Start',
  importList: 'Use your own list instead',
};

export const revealText = {
  admitOne: 'Admit one',
  admitted: 'Admitted',
  whyToday: 'Why today?',
  whyThisDate: 'Why this date?',
  tearStub: 'Tear the stub',
  turnOver: 'Turn it over',
  skip: 'Just show me',
  nextTicket: 'Next ticket in',
};

export const filmDetailText = {
  trailer: 'Trailer',
};

export const shareText = {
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
  setup: 'Set up Film for the Day',
  goToTonight: 'Go to Tonight',
};
