// The loading state of a route segment in the new look (spec 22, design.md
// "Look"): the charcoal page with the header and one plain status line.
//
// A server component with no state and no data access. Nothing moves: there
// is no animation or transition to turn off. It loads no scene, ghost or
// crypto code. The segment's loading.tsx passes the screen it stands in for.

import { NOT_FOUND_COPY, ROUTES } from "@/components/not-found/copy";
import { Header } from "@/components/shell/Header";
import { Page, type ScreenName } from "@/components/shell/Page";
import { UI_COPY } from "@/components/ui/copy";

import styles from "./LoadingView.module.css";

export interface LoadingViewProps {
  /** The screen that is loading, so the page root carries its hook. */
  screen: ScreenName;
}

export function LoadingView({ screen }: LoadingViewProps) {
  return (
    <Page
      screen={screen}
      layout="phone"
      header={<Header wordmark={{ label: NOT_FOUND_COPY.wordmark, href: ROUTES.home }} />}
    >
      <p role="status" className={styles.status}>
        {UI_COPY.loading.label}
      </p>
    </Page>
  );
}
