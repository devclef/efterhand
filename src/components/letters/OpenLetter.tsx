"use client";

// Open a letter (spec 22, design.md "Open a letter"): paste a letter link, or
// its ID, and go to the letter. The page opens no camera and sends nothing; it
// only moves to `/l/<id>`, with any backup key kept after `#`.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/shell/Button";
import { Field } from "@/components/shell/Field";
import { Header, type HeaderLinks } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";

import { LETTERS_COPY } from "./copy";
import { submitLetterInput } from "./open-letter-control";
import styles from "./OpenLetter.module.css";
import { LETTERS_HREF, LETTERS_PAGE_BUILT } from "./routes";

export interface OpenLetterProps {
  /** Whether `/letters` exists. Only tests pass it. */
  lettersPage?: boolean;
}

export function OpenLetter({ lettersPage = LETTERS_PAGE_BUILT }: OpenLetterProps) {
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState(false);
  // Until React has hydrated, the button stays disabled, so a native submit
  // can never send the pasted link (or its `#k=` backup key) anywhere.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const links: HeaderLinks | undefined = lettersPage
    ? [{ label: LETTERS_COPY.yourLetters, href: LETTERS_HREF }]
    : undefined;
  const wordmark = { label: LETTERS_COPY.wordmark, href: "/" };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated) return;
    submitLetterInput(value, window.location.origin, {
      navigate: (href) => window.location.assign(href),
      onProblem: () => {
        // flushSync: the words must be on the page when focus lands.
        flushSync(() => setProblem(true));
        field.current?.focus();
      },
    });
  }

  return (
    <Page
      screen="open"
      layout="phone"
      header={
        links ? (
          <Header wordmark={wordmark} links={links} navLabel={LETTERS_COPY.navLabel} />
        ) : (
          <Header wordmark={wordmark} />
        )
      }
    >
      <h1 className={styles.heading}>{LETTERS_COPY.openHeading}</h1>
      <p className={styles.intro}>{LETTERS_COPY.openIntro}</p>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field
          ref={field}
          label={LETTERS_COPY.openLabel}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (problem) setProblem(false);
          }}
          error={problem ? LETTERS_COPY.notALink : undefined}
        />
        <div className={styles.wide}>
          <Button variant="filled" type="submit" disabled={!hydrated}>
            {LETTERS_COPY.openButton}
          </Button>
        </div>
      </form>
      {lettersPage ? (
        <section className={styles.noCard}>
          <p className={styles.intro}>{LETTERS_COPY.noCard}</p>
          <div className={styles.wide}>
            <Button variant="outlined" href={LETTERS_HREF}>
              {LETTERS_COPY.showLetters}
            </Button>
          </div>
        </section>
      ) : null}
    </Page>
  );
}
