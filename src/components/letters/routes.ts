// Which letters pages are built, so no screen links to one that is not.
//
// routes.test.ts checks this against src/app/letters/page.tsx, so the test
// fails, and this flips, when Your letters lands.

/** True once `/letters` (Your letters) exists. */
export const LETTERS_PAGE_BUILT = false;

export const LETTERS_HREF = "/letters";
