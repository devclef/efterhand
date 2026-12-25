// Which letters pages are built, so no screen links to one that is not.
//
// routes.test.ts checks this against src/app/letters/page.tsx.

/** True once `/letters` (Your letters) exists. */
export const LETTERS_PAGE_BUILT = true;

export const LETTERS_HREF = "/letters";

/** Open a letter. Built, so Home's header links here. */
export const OPEN_LETTER_HREF = "/open";
