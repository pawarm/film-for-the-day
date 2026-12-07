export function FilmExternalLink({
  label,
  href,
  className,
}: {
  label: string;
  href: string;
  className: string;
}) {
  return (
    <a className={`${className} film-external-link`} href={href} target="_blank" rel="noreferrer">
      <span className="service-label" data-service={label}>
        {label}
      </span>{' '}
      <svg className="external-link-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path
          d="M4 12L12 4m-6 0h6v6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </a>
  );
}
