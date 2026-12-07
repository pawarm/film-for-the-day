import { useEffect, useRef, useState } from 'react';
import { HOME_REGION_OPTIONS, type HomeRegion } from '../engine/region';
import { welcomeText } from '../interfaceText';

interface WelcomePageProps {
  initialHome: HomeRegion;
  focusHeading?: boolean;
  onStart: (home: HomeRegion) => void;
  onImportList: (home: HomeRegion) => void;
}

export function WelcomePage({
  initialHome,
  focusHeading,
  onStart,
  onImportList,
}: WelcomePageProps) {
  const [home, setHome] = useState(initialHome);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <main className="welcome-page" aria-labelledby="welcome-title">
      <h1 id="welcome-title" ref={heading} tabIndex={focusHeading ? -1 : undefined}>
        {welcomeText.title}
      </h1>
      <p className="welcome-introduction">{welcomeText.introduction}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onStart(home);
        }}
      >
        <fieldset className="welcome-countries" aria-describedby="welcome-country-hint">
          <legend>{welcomeText.homeCountry}</legend>
          <p id="welcome-country-hint">{welcomeText.countryHint}</p>
          <div className="welcome-country-options">
            {HOME_REGION_OPTIONS.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="welcome-home"
                  value={id}
                  checked={home === id}
                  onChange={() => setHome(id)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="welcome-actions">
          <button type="submit" className="btn btn-primary">
            {welcomeText.start}
          </button>
          <button type="button" className="text-btn" onClick={() => onImportList(home)}>
            {welcomeText.importList}
          </button>
        </div>
      </form>
    </main>
  );
}
