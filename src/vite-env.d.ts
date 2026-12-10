/// <reference types="vite/client" />

/** The collection's picks for each home, worked out at build time (see vite.config.ts). */
declare module 'virtual:collection-picks' {
  const picks: import('./engine/collectionSchedule').CollectionPicks;
  export default picks;
}

/** A hash of the schedule engine's code and data in this build (see vite.config.ts). */
declare module 'virtual:schedule-version' {
  const version: string;
  export default version;
}
