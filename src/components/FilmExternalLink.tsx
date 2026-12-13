import { useEffect, useRef, useState } from 'react';
import filmCharts from '../../data/film-charts.json';
import filmweb from '../assets/services/filmweb.png';
import imdb from '../assets/services/imdb.svg';
import letterboxd from '../assets/services/letterboxd.svg';
import tmdb from '../assets/services/tmdb.svg';
import wikipedia from '../assets/services/wikipedia.svg';
import youtube from '../assets/services/youtube.svg';
import type { FilmCharts, FilmLink } from '../engine/links';
import { filmDetailText } from '../interfaceText';
import { listenForMenuDismiss } from './menuDismiss';

const charts: FilmCharts = filmCharts;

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

/** The logo navigates. Its adjacent rank can be tapped without leaving the film. */
export function FilmReferences({
  filmId,
  links,
  className,
}: {
  filmId: string;
  links: FilmLink[];
  className: string;
}) {
  const [active, setActive] = useState<FilmLink['label'] | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!active || !trigger.current) return;
    const dismiss = listenForMenuDismiss(trigger.current, () => setActive(null));
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Let the first Escape dismiss the explanation without closing the film sheet.
      event.stopPropagation();
      setActive(null);
    };
    document.addEventListener('keydown', onEscape, true);
    return () => {
      dismiss();
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [active]);

  return links.map((link) => {
    const { label } = link;
    const chart = charts[label];
    const rank = chart?.ranks[filmId];
    const logo = <FilmExternalLink key={label} className={className} {...link} />;
    if (!chart || !rank) return logo;

    const explanation = `#${rank} in ${chart.name} · ${chart.date}`;
    const open = active === label;
    return (
      <span
        className="ranked-service"
        key={label}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && open) setActive(null);
        }}
      >
        {logo}
        <button
          type="button"
          className="film-rank"
          ref={open ? trigger : undefined}
          aria-label={explanation}
          aria-expanded={open}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setActive(label);
          }}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) setActive(label);
          }}
          onBlur={() => {
            if (open) setActive(null);
          }}
          onClick={() => setActive(open ? null : label)}
        >
          #{rank}
        </button>
        {open && (
          <span className="rank-explanation" aria-hidden="true">
            {explanation}
          </span>
        )}
      </span>
    );
  });
}
