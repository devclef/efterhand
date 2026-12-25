// What Your letters looks like in each state (mockups/letters-locked.png and
// letters.png). No state of its own: YourLetters.tsx holds it.

import Link from "next/link";
import type { ReactNode, Ref } from "react";

import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";
import { browserTimeZone } from "@/components/ui/letter-date";
import { Wax } from "@/components/wax/Wax";

import { arrangeLetters, type GridLetter } from "./arrange-letters";
import { LETTERS_COPY } from "./copy";
import { opensOnText, sealedAgoText } from "./letter-words";
import type { YourLetter } from "./load-shelf";
import { OPEN_LETTER_HREF } from "./routes";
import { NOTES, statusText, type ShelfState } from "./shelf-state";
import { WaxInView } from "./WaxInView";
import styles from "./YourLetters.module.css";

const COPY = LETTERS_COPY.list;
const SEAL_HREF = "/seal";

/** Made-up seals for the locked screen. They belong to no letter. */
const SAMPLE_WAXES = [
  {
    wax: "grey",
    size: 113,
    hash: "d65200da585de3bf042c2bf9054728081986d691633efc3be1d80aecc290cafa",
  },
  {
    wax: "red",
    size: 132,
    hash: "d2f93c6fb955d5962b5377ea7c57667e543897fcc6857ee74da0eb4ffa0d4ed5",
  },
  {
    wax: "ochre",
    size: 113,
    hash: "33f64a1133fdc26fdbff4d0f4f11780b6833b0dfff234db1fa0973b35145c99a",
  },
] as const;

const FEATURED_WAX = 172;
const GRID_WAX = 104;

/** The address holds the ID only, never a key. */
const letterHref = (letter: YourLetter) => `/l/${letter.letterId}`;

export interface YourLettersViewProps {
  state: ShelfState;
  /** False when the server has no RP_ID: then there is no passkey button. */
  available: boolean;
  /** False until the crypto code has loaded. The button waits for it. */
  ready: boolean;
  /** The prompt or the request is under way. */
  busy: boolean;
  /** Must start the prompt in the same tick as the click. */
  onShow: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
}

export function YourLettersView(props: YourLettersViewProps) {
  const { state, busy } = props;
  const opened = state.kind === "open";
  return (
    <Page
      screen={opened || state.kind === "empty" ? "letters" : "letters-locked"}
      layout={opened ? "writing" : "phone"}
      header={
        <Header
          wordmark={{ label: LETTERS_COPY.wordmark, href: "/" }}
          navLabel={LETTERS_COPY.navLabel}
          links={[{ label: COPY.writeLink, href: SEAL_HREF }]}
        />
      }
    >
      {/* Stays on the page through every state, so each change is read out. */}
      <p role="status" className={styles.spoken}>
        {statusText(state, busy)}
      </p>
      {body(props)}
    </Page>
  );
}

function body({ state, available, ready, busy, onShow, headingRef }: YourLettersViewProps) {
  // Busy keeps the button focusable, so the focus is not lost under the prompt.
  const passkeyButton = (label: string) => (
    <Button variant="filled" onClick={onShow} disabled={!ready} aria-disabled={busy || undefined}>
      {busy ? COPY.loading : label}
    </Button>
  );

  switch (state.kind) {
    case "locked":
      return (
        <Message
          headingRef={headingRef}
          heading={LETTERS_COPY.yourLetters}
          text={available ? COPY.lockedText : COPY.unavailable}
          above={
            <div className={styles.samples}>
              {SAMPLE_WAXES.map(({ wax, size, hash }) => (
                <Wax key={wax} hash={hash} wax={wax} state="sealed" size={size} alt="" />
              ))}
            </div>
          }
          below={
            state.note !== null && !busy ? (
              <div className={styles.note} data-letters-note={state.note}>
                <p className={styles.noteHeading}>{NOTES[state.note].heading}</p>
                <p className={styles.text}>{NOTES[state.note].text}</p>
              </div>
            ) : null
          }
          actions={
            available ? (
              <>
                {passkeyButton(LETTERS_COPY.showLetters)}
                <TextButton href={OPEN_LETTER_HREF}>{COPY.openOne}</TextButton>
              </>
            ) : (
              <Button variant="filled" href={OPEN_LETTER_HREF}>
                {COPY.openOther}
              </Button>
            )
          }
        />
      );
    case "empty":
      return (
        <Message
          headingRef={headingRef}
          heading={COPY.emptyHeading}
          text={`${COPY.emptyText} ${COPY.emptyBackupOnly}`}
          actions={
            <>
              <Button variant="filled" href={SEAL_HREF}>
                {COPY.write}
              </Button>
              <OpenOther />
            </>
          }
        />
      );
    case "failed":
      return (
        <Message
          headingRef={headingRef}
          heading={COPY.failedHeading}
          text={COPY.failedText}
          actions={
            <>
              {passkeyButton(COPY.tryAgain)}
              <OpenOther />
            </>
          }
        />
      );
    case "open":
      return <OpenList now={state.now} letters={state.letters} headingRef={headingRef} />;
  }
}

function OpenOther() {
  return (
    <Button variant="outlined" href={OPEN_LETTER_HREF} data-secondary="">
      {COPY.openOther}
    </Button>
  );
}

interface MessageProps {
  heading: string;
  text: string;
  above?: ReactNode;
  below?: ReactNode;
  actions: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}

/** A heading and its text, with the way on at the bottom of the window. */
function Message({ heading, text, above, below, actions, headingRef }: MessageProps) {
  return (
    <>
      <div className={styles.message}>
        {above}
        <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>
          {heading}
        </h1>
        <p className={styles.text}>{text}</p>
        {below}
      </div>
      <div className={styles.actions}>{actions}</div>
    </>
  );
}

function OpenList({
  now,
  letters,
  headingRef,
}: {
  now: string;
  letters: YourLetter[];
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const zone = browserTimeZone();
  const { featured, grid } = arrangeLetters(now, letters);
  return (
    <>
      {featured !== null ? (
        <section className={styles.featured}>
          <WaxInView hash={featured.envelopeHash} wax={featured.wax} size={FEATURED_WAX} />
          <h1
            ref={headingRef}
            tabIndex={-1}
            className={`${styles.heading} ${styles.twoLines}`}
          >
            {featured.name}
          </h1>
          <p className={styles.text}>{sealedAgoText(featured, now, zone)}</p>
          <Button variant="filled" href={letterHref(featured)} prefetch={false}>
            {COPY.openFeatured}
          </Button>
        </section>
      ) : (
        <h1 ref={headingRef} tabIndex={-1} className={`${styles.heading} ${styles.listHeading}`}>
          {LETTERS_COPY.yourLetters}
        </h1>
      )}
      {grid.length > 0 ? (
        <ul className={styles.grid}>
          {grid.map((item) => (
            <GridItem key={item.letter.letterId} item={item} zone={zone} />
          ))}
        </ul>
      ) : null}
    </>
  );
}

function GridItem({ item: { letter, ready }, zone }: { item: GridLetter<YourLetter>; zone: string }) {
  return (
    <li className={styles.item}>
      {/* No prefetch: the list must not ask the server for every letter. */}
      <Link href={letterHref(letter)} prefetch={false} className={styles.tile}>
        <WaxInView hash={letter.envelopeHash} wax={letter.wax} size={GRID_WAX} />
        <span className={`${styles.name} ${styles.twoLines}`}>{letter.name}</span>
        <time dateTime={letter.opensAt} className={styles.date}>
          {opensOnText(letter, zone)}
        </time>
        {ready ? <span className={styles.ready}>{COPY.ready}</span> : null}
      </Link>
    </li>
  );
}
