import filmweb from '../assets/services/filmweb.png';
import imdb from '../assets/services/imdb.svg';
import letterboxd from '../assets/services/letterboxd.svg';
import tmdb from '../assets/services/tmdb.svg';
import wikipedia from '../assets/services/wikipedia.svg';
import youtube from '../assets/services/youtube.svg';
import type { FilmLink } from '../engine/links';
import { filmDetailText } from '../interfaceText';

const logos = {
  Filmweb: filmweb,
  IMDb: imdb,
  Letterboxd: letterboxd,
  TMDB: tmdb,
  Wikipedia: wikipedia,
  Trailer: youtube,
};

export function FilmExternalLink({
  label,
  href,
  className,
}: {
  label: FilmLink['label'] | typeof filmDetailText.trailer;
  href: string;
  className: string;
}) {
  const name = label === filmDetailText.trailer ? 'Find trailer on YouTube' : label;
  return (
    <a
      className={`${className} film-external-link`}
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={name}
      title={name}
    >
      <img className="service-logo" src={logos[label]} alt="" />
    </a>
  );
}
