type DateKind =
  | 'premiere'
  | 'release_pl'
  | 'release_us'
  | 'release_gb'
  | 'release_imdb'
  | 'birth'
  | 'death'
  | 'story'
  | 'event'
  | 'thematic'
  | 'holiday';

/** `voice` is cast heard rather than seen: the voice actors of an animated film. */
export type PersonRole =
  | 'director'
  | 'writer'
  | 'composer'
  | 'cast'
  | 'voice'
  | 'author'
  | 'cinematographer'
  | 'editor'
  | 'producer'
  | null;

/** A film's pages elsewhere, as full URLs. */
interface FilmLinks {
  filmweb?: string;
  tmdb?: string;
  wikipedia_en?: string;
  wikipedia_pl?: string;
}

type ConfidenceLevel = 'high' | 'medium' | 'low';

/**
 * What tied a film to a themed day, strongest first: the calendar lists it,
 * the story is set then (P2408), it's about the day (P921), it shows it
 * (P180, P793), or the day's word is in its genres, titles or plot.
 */
export type ThemedMatchBy =
  'listed' | 'setting' | 'about' | 'features' | 'genre' | 'title' | 'plot';

export interface ThemedMatch {
  by: ThemedMatchBy;
  /** The film's word that matched, as written: the subject's label or the genre. */
  on?: string | null;
}

export interface DateEntry {
  date?: string | null; // "MM-DD"
  year?: number | null;
  kind: DateKind | string;
  description?: string | null;
  person?: string | null;
  role?: PersonRole | string | null;
  /** The character this person plays or voices, when Wikidata names it. */
  character?: string | null;
  confidence?: ConfidenceLevel | string | null;
  source?: string | null;
  holiday_name?: string | null;
  subject_qid?: string | null;
  /** ISO 3166-1 alpha-2 for national premieres (`release_pl` → PL, …). */
  country?: string | null;
  /** A later US date after the premiere: the film opened across the country. */
  release_stage?: 'wide' | null;
  /** Homes this date is for, such as `*` or `PL`. Absent means every home. */
  regions?: string[] | null;
  /** Why a calendar date matched the film; `description` then holds the day's name. */
  match?: ThemedMatch | null;
  /** Set on a user-added date so hide/show can target it after rebuild. */
  id?: string;
}

export interface PersonCredit {
  nconst?: string | null;
  qid?: string | null;
  name?: string | null;
  order?: number | null;
  /** A voice role (Wikidata P725) rather than an on-screen one. */
  voice?: boolean;
  /** The character they play or voice (Wikidata P453), when known. */
  character?: string | null;
  birth?: ParsedIsoDate | null;
  death?: ParsedIsoDate | null;
  birth_precision?: number | null;
  death_precision?: number | null;
}

export interface ParsedIsoDate {
  year: number | null;
  month: number | null;
  day: number | null;
  iso?: string;
}

export interface ImportedTitle {
  position?: number;
  id: string | null;
  title: string;
  original_title?: string | null;
  type?: string | null;
  type_text?: string | null;
  year?: number | null;
  end_year?: number | null;
  imdb_rating?: number | null;
  votes?: number | null;
  imdb_release?: { year: number | null; month: number | null; day: number | null } | null;
  genres?: string[];
  plot?: string | null;
  directors?: PersonCredit[];
  cast?: PersonCredit[];
  writers?: PersonCredit[];
  composers?: PersonCredit[];
  runtime_seconds?: number | null;
  letterboxd_uri?: string | null;
  source?: string;
  resolved_via?: string;
}

export interface TitleRecord {
  title: string;
  plot?: string | null;
  title_pl?: string | null;
  original_title?: string | null;
  year?: number | null;
  runtime_seconds?: number | null;
  id: string;
  type?: string | null;
  imdb_rating?: number | null;
  /** Home countries allowed for this title in the bundled collection. */
  collection_regions?: string[];
  /**
   * Place in the bundled collection's curated order, 1 first: films more rankings
   * agree on come before films added for one date. It breaks ties before rating.
   */
  collection_rank?: number;
  genres?: string[];
  directors?: string[];
  writers?: string[];
  composers?: string[];
  cast?: string[];
  producers?: string[];
  cinematographers?: string[];
  editors?: string[];
  /** Authors of the book, play or story the film is based on. */
  authors?: string[];
  links?: FilmLinks;
  dates: DateEntry[];
}

export interface CoverageStats {
  titles: number;
  with_any_date: number;
  with_release_day: number;
  with_person_day: number;
  with_story_or_event: number;
  people_looked_up?: number;
  people_matched?: number;
}

interface DatasetMeta {
  list: string;
  /** Display name kept on a backup, such as "Filmy na zimę". */
  title?: string;
  title_count: number;
  coverage?: CoverageStats;
  built_at?: string;
  /** LABELS_VERSION of the build; lists built before it may show Polish or tt… titles. */
  labels_version?: number;
  /** TV series, miniseries and episodes left out of the list. */
  skipped_series?: number;
}

export interface DatesDataset {
  meta: DatasetMeta;
  titles: TitleRecord[];
}

export interface ScoredReason {
  score: number;
  delta: number;
  kind: string;
  role?: string | null;
  person?: string | null;
  /** The character this person plays or voices, when known. */
  character?: string | null;
  source?: string | null;
  confidence: string;
  text: string;
  description?: string | null;
  release_stage?: 'wide' | null;
  date?: string | null;
  year?: number | null;
  age?: number | null;
  isStrongRound?: boolean;
  /** Why a themed day fits the film, for calendar dates. */
  match?: ThemedMatch | null;
}

/** A film that matches a day, with why and how strongly. */
export interface PickResult {
  film: TitleRecord;
  score: number;
  reasons: ScoredReason[];
  has_exact: boolean;
  /** Present on picks made by the yearly schedule. */
  kind?: 'exact' | 'nearby' | 'wildcard';
}

export interface ReleaseFact {
  date: ParsedIsoDate;
  precision?: number | null;
  place?: string | null;
  place_qid?: string | null;
  country?: string | null;
  country_qid?: string | null;
  country_code?: string | null;
  kind_hint?: string | null;
  source?: string | null;
}

export interface SubjectFact {
  rel: string;
  qid?: string | null;
  label?: string | null;
  point?: ParsedIsoDate | null;
  start?: ParsedIsoDate | null;
  end?: ParsedIsoDate | null;
  day_in_year_qid?: string | null;
  day_in_year?: string | null;
}

export interface FilmCacheRecord {
  id: string;
  qid?: string | null;
  label_pl?: string | null;
  label_en?: string | null;
  releases: ReleaseFact[];
  directors: PersonCredit[];
  writers: PersonCredit[];
  composers: PersonCredit[];
  cast: PersonCredit[];
  producers?: PersonCredit[];
  cinematographers?: PersonCredit[];
  editors?: PersonCredit[];
  /** Authors of the work the film is based on (P144 → P50). */
  authors?: PersonCredit[];
  subjects: SubjectFact[];
  links?: FilmLinks;
  /** Wikidata genres (P136), IMDb-style: "Horror", "Science fiction". */
  genres?: string[];
  /** The latest IMDb rating Wikidata records (P444 by IMDb), out of 10. */
  imdb_rating?: number | null;
  credits_enriched?: boolean;
  /** LABELS_VERSION when fetched; older records may lack "mul" titles and names. */
  labels_version?: number;
  /** Wikidata says this is a TV series, miniseries or episode; builds leave it out. */
  is_series?: boolean;
}

export interface PersonCacheRecord {
  qid?: string | null;
  nconst?: string | null;
  name?: string | null;
  birth?: ParsedIsoDate | null;
  birth_precision?: number | null;
  death?: ParsedIsoDate | null;
  death_precision?: number | null;
  unmatched?: boolean;
}

export interface ThemedDay {
  id: string;
  name: string;
  name_pl?: string;
  date?: string;
  year?: number;
  holiday_name?: string;
  kind?: string;
  confidence?: string;
  keywords?: string[];
  titles?: string[];
  imdb_ids?: string[];
  subjects?: string[];
  genres_with_keyword?: string[];
  /** For whoever edits the calendar; never shown. The card uses `name`. */
  note?: string;
  /** `*` = every home region. `WORLD` only sees `*`. */
  regions?: string[];
}

export interface BuildProgress {
  phase: 'resolve' | 'films' | 'credits' | 'people' | 'assemble' | 'done' | 'error';
  message: string;
  current: number;
  total: number;
  log?: string;
}
