/// <reference types="vite/client" />

/** The collection's picks for each home, worked out at build time (see vite.config.ts). */
declare module 'virtual:collection-picks' {
  const picks: import('./engine/collectionSchedule').CollectionPicks;
  export default picks;
}
